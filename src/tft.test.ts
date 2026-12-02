import {describe,it,expect} from 'vitest';
import {generate,type Block,type Project} from './core';
import {validateBoard} from './boards';
import {standParts} from './stand';
import {pinUses} from './pinMap';
import {spiReserved} from './spiBus';
import {tftGeometry,tftSize,rgb565,validateTftDisplays,type TftDisplay} from './tftDisplays';
import {tftSuggestPins} from './pinMap';
import {parseProject,serializeProject,emptyDoc} from './projectFile';

const ili:TftDisplay={id:'ili',model:'ILI9341',rotation:1,pins:{cs:5,dc:16,rst:17}};
const gc:TftDisplay={id:'gc',model:'GC9A01',rotation:0,pins:{cs:25,dc:26,rst:27}};
const text=(id:string,device:string,screen:Record<string,unknown>={}):Block=>({id,kind:'i2cText',pin:0,value:false,device,interval:250,screen:{row:0,col:0,width:10,text:'',decimals:1,...screen},x:0,y:0});
const scheme=(blocks:Block[],displays:TftDisplay[]=[ili,gc]):Project=>({version:1,blocks:[{id:'v',kind:'number',pin:0,value:false,number:3.14159,x:0,y:0},...blocks],wires:blocks.map(b=>({source:'v',target:b.id,port:'a'})),displays});

describe('colour display geometry',()=>{
 it('uses a 12×16 cell grid at text size 2',()=>{
  expect(tftSize(ili)).toEqual({w:320,h:240});expect(tftGeometry(ili)).toEqual({kind:'tft',cols:26,rows:15});
  expect(tftGeometry({...ili,rotation:0})).toEqual({kind:'tft',cols:20,rows:20});
  expect(tftGeometry(gc)).toEqual({kind:'tft',cols:20,rows:15});
 });
 it('does not let GPIO 0 pick the SPIClass* constructor',()=>{
  expect(generate({version:1,blocks:[],wires:[],displays:[{...ili,pins:{cs:0,dc:1,rst:2}}]})).toContain('studio_tft_0((int16_t)0, (int16_t)1, (int16_t)2);');
 });
 it('converts colours to RGB565',()=>{expect(rgb565('#ffffff')).toBe(0xffff);expect(rgb565('#ff0000')).toBe(0xf800);expect(rgb565('#00ff00')).toBe(0x07e0);expect(rgb565('#0000ff')).toBe(0x001f);});
 it('validates the display list',()=>{
  expect(validateTftDisplays(undefined)).toEqual([]);
  expect(()=>validateTftDisplays([ili,{...gc,id:'ili'}])).toThrow();
  expect(()=>validateTftDisplays([ili,{...gc,pins:{cs:5,dc:26,rst:27}}])).toThrow('duplicate GPIO');
  expect(()=>validateTftDisplays([ili,gc,{...gc,id:'x',pins:{cs:1,dc:2,rst:3}}])).toThrow();
  expect(()=>validateTftDisplays([{...ili,rotation:4}])).toThrow();
 });
});

describe('colour display text',()=>{
 it('prints through Adafruit GFX with the field colour',()=>{
  const c=generate(scheme([text('a','ili',{row:2,col:3,width:8,text:'Pi=',decimals:3,color:'#ff8000'}),text('b','gc')]));
  expect(c).toContain('#include <Adafruit_GFX.h>');expect(c).toContain('#include <Adafruit_ILI9341.h>');expect(c).toContain('#include <Adafruit_GC9A01A.h>');
  expect(c).toContain('static Adafruit_ILI9341 studio_tft_0((int16_t)5, (int16_t)16, (int16_t)17);');expect(c).toContain('static Adafruit_GC9A01A studio_tft_1((int16_t)25, (int16_t)26, (int16_t)27);');
  expect(c).toContain('studio_tft_0.setRotation(1);');expect(c).toContain('studio_tft_0.setTextSize(2);');
  expect(c).toContain('studio_tft_text(studio_tft_0, 3, 2, line, 0xFC00);');expect(c).toContain('studio_tft_text(studio_tft_1, 0, 0, line, 0xFFFF);');
 });
 it('keeps fields on the screen and colours only on colour displays',()=>{
  expect(()=>generate(scheme([text('a','ili',{row:15})]))).toThrow('Invalid text field');
  expect(()=>generate(scheme([text('a','ili',{col:20,width:7})]))).toThrow('Invalid text field');
  expect(()=>generate(scheme([text('a','ili',{color:'orange'})]))).toThrow('Invalid text field');
  const withLcd={...scheme([text('a','lcd',{color:'#ffffff'})]),i2c:{bus:{sda:21,scl:22,frequency:100000 as const},devices:[{id:'lcd',model:'LCD1602' as const,address:0x27}]}};
  expect(()=>generate(withLcd)).toThrow('Invalid text field');
 });
});

describe('colour displays on the board',()=>{
 it('take the SPI bus and their CS/DC/RST pins',()=>{
  const p=scheme([text('a','ili')]);
  expect(spiReserved('esp32dev',p)).toEqual([23,19,18]);
  const uses=pinUses(p,'esp32dev',k=>k).map(u=>u.pin+':'+u.use);
  expect(uses).toContain('5:ILI9341 · CS');expect(uses).toContain('27:GC9A01 · RST');expect(uses).toContain('18:SPI SCK');
  expect(()=>validateBoard(p,'esp32dev')).not.toThrow();
 });
 it('reject pin clashes, missing SPI and the ATmega168',()=>{
  expect(()=>validateBoard(scheme([],[{...ili,pins:{cs:23,dc:16,rst:17}}]),'esp32dev')).toThrow();
  expect(()=>validateBoard({...scheme([],[ili]),blocks:[{id:'o',kind:'output',pin:16,value:false,x:0,y:0}],wires:[]},'esp32dev')).toThrow('duplicate GPIO');
  expect(()=>validateBoard(scheme([],[{...ili,pins:{cs:34,dc:16,rst:17}}]),'esp32dev')).toThrow('input-only');
  expect(()=>validateBoard(scheme([],[{...ili,pins:{cs:0,dc:2,rst:3}}]),'esp01_1m')).toThrow('no SPI');
  expect(()=>validateBoard(scheme([],[{...ili,pins:{cs:4,dc:5,rst:6}}]),'nanoatmega168')).toThrow('ATmega168');
  expect(()=>validateBoard(scheme([],[{...ili,pins:{cs:4,dc:5,rst:6}}]),'uno')).not.toThrow();
 });
 it('suggest free pins for a new display',()=>{
  const p=scheme([],[ili]);const s=tftSuggestPins('esp32dev',p)!;
  const used=new Set([5,16,17,23,19,18]);
  for(const pin of [s.cs,s.dc,s.rst])expect(used.has(pin)).toBe(false);
  expect(new Set([s.cs,s.dc,s.rst]).size).toBe(3);
 });
 it('appear on the stand and survive save and load',()=>{
  const p=scheme([text('a','gc',{color:'#00ff00'})]);
  const screens=standParts(p).outputs.filter(o=>o.kind==='screen');
  expect(screens).toHaveLength(2);
  expect(screens[1]).toMatchObject({model:'GC9A01',round:true,size:{w:240,h:240}});
  const back=parseProject(serializeProject({...emptyDoc(),logic:p},'esp32dev','0.10.0'));
  expect(back.doc.logic.displays).toEqual([ili,gc]);
  expect(()=>parseProject(serializeProject({...emptyDoc(),logic:{...p,displays:[{...ili,model:'ST7735' as never}]}},'esp32dev','0.10.0'))).toThrow();
 });
});
