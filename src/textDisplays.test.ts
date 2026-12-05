import {describe,it,expect} from 'vitest';
import {generate,ports,inputType,outputType,type Block,type Project} from './core';
import {validateBoard} from './boards';
import {Simulator} from './simulator';
import {standParts} from './stand';
import {displayText,isAsciiText,type ScreenText} from './displayText';
import {glyphArt,FONT5X7} from './font5x7';
import {i2cDrivers} from './i2cDrivers';
import {localize} from './messages';
import type {I2cConfig} from './i2cBus';

const cfg:I2cConfig={bus:{sda:21,scl:22,frequency:400000},devices:[{id:'lcd',model:'LCD2004',address:0x27},{id:'oled',model:'SSD1306',address:0x3c}]};
const text=(id:string,device:string,screen:Partial<ScreenText>={}):Block=>({id,kind:'i2cText',pin:0,value:false,device,interval:200,screen:{row:0,col:0,width:10,text:'',decimals:1,...screen},x:0,y:0});
const scheme=(blocks:Block[]):Project=>({version:1,blocks:[{id:'v',kind:'number',pin:0,value:false,number:21.47,x:0,y:0},...blocks],wires:blocks.map(b=>({source:'v',target:b.id,port:'a'})),i2c:cfg});

describe('display text formatting',()=>{
 it.each<[Partial<ScreenText>,number,string]>([
  [{text:'T=',decimals:1,width:8},21.47,'T=21.5  '],
  [{text:'',decimals:0,width:3},-7.6,'-8 '],
  [{text:'Long label ',decimals:2,width:6},1,'Long l'],
  [{text:'',decimals:1,width:5},NaN,'nan  '],
  [{text:'P',decimals:0,width:6},2e9,'POVF  '],
  [{text:'',decimals:0,width:5},-1e12,'-OVF '],
 ])('%j with %s',(t,v,out)=>expect(displayText({row:0,col:0,width:8,text:'',decimals:1,...t},v)).toBe(out));
 it('accepts printable ASCII only',()=>{expect(isAsciiText('T=1 ~!')).toBe(true);expect(isAsciiText('Темп')).toBe(false);expect(isAsciiText('a\tb')).toBe(false);});
 it('ships a complete 5×7 font',()=>{
  expect(FONT5X7).toHaveLength(95*5);
  expect(glyphArt('1')).toEqual(['..#..','.##..','..#..','..#..','..#..','..#..','.###.']);
  expect(glyphArt('Я')).toEqual(glyphArt('?'));
 });
});

describe('text display blocks',()=>{
 it('take a number and drive LCD and OLED without libraries',()=>{
  expect(ports('i2cText')).toEqual(['a']);expect(inputType('i2cText')).toBe('number');expect(outputType('i2cText')).toBeNull();
  const c=generate(scheme([text('t1','lcd',{row:1,col:2,width:12,text:'T=',decimals:2}),text('t2','oled',{row:7,col:0,width:21})]));
  expect(c).toContain('struct StudioLCD');expect(c).toContain('struct StudioOLED');expect(c).toContain('STUDIO_FONT[] PROGMEM');
  expect(c).not.toMatch(/#include <(LiquidCrystal|Adafruit_SSD1306|U8g2)/);
  expect(c).toContain('strcpy(t, "T="); strncat(t, v, sizeof t - strlen(t) - 1);');
  expect(c).toContain('snprintf(line, sizeof line, "%-12.12s", t);');
  expect(c).toContain('studio_i2c_0.print(2, 1, line);');expect(c).toContain('studio_i2c_1.print(0, 7, line);');
  expect(c).toContain('static char txt_last_t1[13] = "";');
 });
 it('escapes the label for C++',()=>{
  expect(generate(scheme([text('t','lcd',{text:'a"b\\c',width:10})]))).toContain('strcpy(t, "a\\"b\\\\c");');
 });
 it.each<[string,Block[]]>([
  ['row outside the display',[text('t','lcd',{row:4})]],
  ['field past the right edge',[text('t','lcd',{col:15,width:6})]],
  ['label longer than the field',[text('t','lcd',{width:3,text:'Temp'})]],
  ['Cyrillic label',[text('t','lcd',{text:'Т='})]],
  ['too many decimals',[text('t','lcd',{decimals:5})]],
  ['overlapping fields',[text('a','lcd',{col:0,width:10}),text('b','lcd',{col:9,width:5})]],
  ['a non-display device',[{...text('t','lcd'),device:'nope'}]],
 ])('reject %s',(_,blocks)=>expect(()=>generate(scheme(blocks))).toThrow());
 it('allow fields side by side and on other rows or displays',()=>{
  expect(()=>generate(scheme([text('a','lcd',{col:0,width:10}),text('b','lcd',{col:10,width:10}),text('c','lcd',{row:1}),text('d','oled')]))).not.toThrow();
 });
 it('explain errors in Ukrainian',()=>{
  expect(localize('Text fields overlap: b')).toContain('накладається');expect(localize('Invalid text field: t')).toContain('межі дисплея');
 });
 it('start the displays on the bus',()=>{
  const r=i2cDrivers(cfg.devices);
  expect(r.setup).toEqual(['  studio_i2c_0_ready = studio_i2c_0.begin(0x27);','  studio_i2c_1_ready = studio_i2c_1.begin(0x3c);']);
  expect(r.includes).toEqual([]);
  expect(()=>validateBoard(scheme([text('t','lcd')]),'esp32dev')).not.toThrow();
 });
 it('show the same text on the stand as the firmware prints',()=>{
  const p=scheme([text('t1','lcd',{row:1,col:2,width:12,text:'T=',decimals:2}),text('t2','oled',{width:6})]);
  const sim=new Simulator(p);const f=sim.step({},100);
  expect(f.values.t1).toBe(21.47);
  const screens=standParts(p).outputs.filter(o=>o.kind==='screen');
  expect(screens.map(s=>s.kind==='screen'?[s.model,s.geometry.cols,s.geometry.rows,s.fields.length]:[])).toEqual([['LCD2004',20,4,1],['SSD1306',21,8,1]]);
  expect(displayText(p.blocks[1].screen!,21.47)).toBe('T=21.47     ');
 });
});
