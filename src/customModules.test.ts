import {describe,it,expect} from 'vitest';
import {exampleModule,fill,LIB_MARK,moduleProblems,stripCode,templateProblems,validateModules,type CustomModule} from './customModules';
import {generate,type Block,type Kind,type Project} from './core';
import {Simulator} from './simulator';
import {validateBoard} from './boards';
import {pinUses} from './pinMap';
import {parseProject,serializeProject,emptyDoc} from './projectFile';
import {localize} from './messages';
import {settable} from './scenarios';

const b=(id:string,kind:Kind,extra:Partial<Block>={}):Block=>({id,kind,pin:0,value:false,interval:1000,x:0,y:0,...extra});
const sonar=exampleModule('sonar');
const motor:CustomModule={id:'drv',name:'Драйвер',pins:[{role:'pwm',label:'PWM',mode:'out',gpio:25}],params:[],values:[{name:'ok',sim:1}],commands:[{name:'speed'}],
 includes:['driver/ledc.h'],libs:['adafruit/Adafruit BusIO@1.17.4'],code:{globals:'',setup:'',loop:'analogWrite({{pin.pwm}}, (int)constrain({{command.speed}}, 0.0, 255.0));\n{{value.ok}} = 1.0;'}};
const project=():Project=>({version:1,modules:[sonar,motor],
 blocks:[b('d','modRead',{device:'sonar',measurement:'distance'}),b('far','number',{number:30}),b('gt','greater'),b('led','output',{pin:2}),b('sp','modWrite',{device:'drv',measurement:'speed'})],
 wires:[{source:'d',target:'gt',port:'a'},{source:'far',target:'gt',port:'b'},{source:'gt',target:'led',port:'a'},{source:'d',target:'sp',port:'a'}]});

describe('custom modules',()=>{
 it('generate globals, setup, loop and blocks from the templates',()=>{
  const c=generate(project());
  for(const s of ['static double mod_sonar_distance = 0.0;','static double mod_drv_cmd_speed = 0.0;','static uint32_t sonar_last = 0;','pinMode(5, OUTPUT);','pinMode(18, INPUT);',
   'digitalWrite(5, LOW);','if ((uint32_t)(millis() - sonar_last) >= (100)) {','const unsigned long us = pulseIn(18, HIGH, 30000UL);','mod_sonar_distance = us ? us / 58.0 : -1.0;',
   'double v_d = studio_finite(mod_sonar_distance);','mod_drv_cmd_speed = studio_finite(v_d);','analogWrite(25, (int)constrain(mod_drv_cmd_speed, 0.0, 255.0));',
   '#include <driver/ledc.h>',LIB_MARK+'adafruit/Adafruit BusIO@1.17.4'])expect(c).toContain(s);
  // Module code runs at the start of loop(), before the scheme reads its values.
  expect(c.indexOf('mod_sonar_distance = us')).toBeLessThan(c.indexOf('double v_d ='));
  expect(c.indexOf('void loop()')).toBeLessThan(c.indexOf('mod_sonar_distance = us'));
 });
 it('leave unused modules out',()=>{
  const p=project();
  const c=generate({...p,blocks:p.blocks.filter(x=>x.device!=='drv'),wires:p.wires.filter(w=>w.target!=='sp')});
  expect(c).not.toContain('mod_drv');
 });
 it('simulate values from the description or the stand',()=>{
  const s=new Simulator(project());
  expect(s.step({}).values).toMatchObject({d:50,gt:true,sp:50});
  expect(s.step({d:10}).values).toMatchObject({d:10,gt:false});
  expect(settable('modRead')).toBe(true);
 });
 it('check templates',()=>{
  const bad=(code:string)=>templateProblems(code,sonar);
  expect(bad('#include "/etc/passwd"')).toContain('Module code may not contain # lines; use the include list');
  expect(bad('  #define X 1')).toHaveLength(1);
  expect(bad('if (x) {')).toContain('Module code has unbalanced brackets');
  expect(bad('{{pin.nope}} {{value.distance}}')).toEqual(['Unknown placeholder {{pin.nope}}']);
  expect(bad('studio_pwm(1, 2);')).toHaveLength(1);
  expect(bad('pv_x = 1;')).toHaveLength(1);
  expect(bad('const char *s = "}#{"; // } #\n/* { */ x = \'}\';')).toEqual([]);
  expect(stripCode('a("}")//x\nb')).toBe('a("")   \nb');
  expect(bad('x'.repeat(9000))).toContain('Module code too long');
  expect(moduleProblems(sonar)).toEqual([]);
  expect(moduleProblems({...sonar,values:[]})).toEqual(['Module needs at least one value or command']);
  expect(localize('Module code has unbalanced brackets')).toContain('дужки');
 });
 it('accept only registry libraries and plain headers',()=>{
  for(const libs of [['https://github.com/x/y.git'],['../x@1.0.0'],['x@latest'],['a/b/c@1.0.0'],['x@1.0.0; rm -rf ~']])expect(moduleProblems({...sonar,libs})).toEqual(['Invalid module']);
  for(const includes of [['../secret.h'],['/etc/passwd'],['a.c'],['x.h"']])expect(moduleProblems({...sonar,includes})).toEqual(['Invalid module']);
  expect(moduleProblems({...sonar,libs:['OneWire@^2.3.8','adafruit/DHT sensor library@1.4.6'],includes:['DHT.h','driver/ledc.h']})).toEqual([]);
 });
 it('fill placeholders',()=>{
  expect(fill('{{id}}:{{pin.trig}}:{{param.period}}:{{value.distance}}',sonar)).toBe('sonar:5:(100):mod_sonar_distance');
  expect(fill('{{ command.speed }}',motor)).toBe('mod_drv_cmd_speed');
 });
 it('check blocks, pins and boards',()=>{
  const p=project();
  expect(()=>generate({...p,blocks:[...p.blocks,b('sp2','modWrite',{device:'drv',measurement:'speed'})],wires:[...p.wires,{source:'d',target:'sp2',port:'a'}]})).toThrow('Module command has more than one writer: sp2');
  expect(()=>generate({...p,blocks:[b('x','modRead',{device:'nope',measurement:'a'})],wires:[]})).toThrow('Unknown custom module: x');
  expect(()=>generate({...p,blocks:[b('x','modRead',{device:'sonar',measurement:'speed'})],wires:[]})).toThrow('Unknown module signal: x');
  expect(pinUses(p,'esp32dev',k=>k).filter(u=>u.kind.startsWith('module.')).map(u=>u.pin).sort()).toEqual([18,25,5]);
  expect(validateBoard(p,'esp32dev')).toContain('Custom modules add PlatformIO libraries: adafruit/Adafruit BusIO@1.17.4');
  expect(()=>validateBoard({...p,blocks:[...p.blocks.filter(x=>x.id!=='led'),b('led','output',{pin:18})]},'esp32dev')).toThrow('Invalid or duplicate GPIO: 18');
  expect(()=>validateBoard({...p,modules:[{...motor,pins:[{role:'pwm',label:'PWM',mode:'out',gpio:34}]},sonar]},'esp32dev')).toThrow('GPIO 34 is input-only');
  expect(()=>validateBoard(p,'attiny85')).toThrow('only blocks without libraries');
 });
 it('are saved in the project file and refused when broken',()=>{
  const text=serializeProject({...emptyDoc(),logic:project()},'esp32dev','test');
  expect(parseProject(text).doc.logic.modules).toEqual([sonar,motor]);
  expect(validateModules(undefined)).toBeUndefined();
  expect(()=>validateModules([sonar,sonar])).toThrow('Invalid custom modules');
  expect(()=>validateModules([{...sonar,code:{...sonar.code,loop:'#include <x>'}}])).toThrow('Invalid custom modules');
 });
});
