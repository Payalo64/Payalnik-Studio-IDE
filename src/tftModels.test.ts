import {describe,it,expect} from 'vitest';
import depsText from '../src-tauri/firmware/sensor_deps.txt?raw';
import {generate,type Project} from './core';
import {validateBoard} from './boards';
import {tftModels,tftGeometry,type TftDisplay} from './tftDisplays';
import {wokwiLibraries} from './wokwi';

const project=(displays:TftDisplay[]):Project=>({version:1,wires:[],displays,blocks:[{id:'n',kind:'number',pin:0,value:false,number:1,x:0,y:0},...displays.map((d,i)=>({id:'t'+i,kind:'i2cText' as const,pin:0,value:false,device:d.id,interval:250,screen:{row:0,col:0,width:8,text:'',decimals:1},x:0,y:0}))],
 });
describe('ST7789 and ST7796S displays',()=>{
 it('start the panel with its size and resolve the shared Adafruit library',()=>{
  const displays:TftDisplay[]=[{id:'a',model:'ST7789',rotation:1,pins:{cs:5,dc:16,rst:17}},{id:'b',model:'ST7796S',rotation:0,pins:{cs:25,dc:26,rst:27}}];
  const p=project(displays);
  p.wires=displays.map((_,i)=>({source:'n',target:'t'+i,port:'a'}));
  validateBoard(p,'esp32dev');
  const code=generate(p);
  expect(code).toContain('#include <Adafruit_ST7789.h>');expect(code).toContain('#include <Adafruit_ST7796S.h>');
  expect(code).toContain('static Adafruit_ST7789 studio_tft_0((int16_t)5, (int16_t)16, (int16_t)17);');
  expect(code).toContain('  studio_tft_0.init(240, 320);');expect(code).toContain('  studio_tft_1.init(320, 480);');
  expect(wokwiLibraries(code,'esp32dev',depsText)).toContain('Adafruit ST7735 and ST7789 Library@1.11.0');
  expect(tftGeometry(displays[0])).toEqual({kind:'tft',cols:26,rows:15});
  expect(tftGeometry(displays[1])).toEqual({kind:'tft',cols:26,rows:30});
  for(const m of Object.values(tftModels))expect(m.init).toMatch(/^(begin\(\)|init\(\d+, \d+\))$/);
 });
});
