import {describe,it,expect} from 'vitest';
import {localize,errorMessage} from './messages';
import {freeSpot,BLOCK_W,type Box} from './arrange';
import {i2cSuggestPins,validateI2c} from './i2cBus';
import {pinUses,wiringCsv} from './pinMap';
import {paletteGroup,PALETTE_GROUPS} from './paletteGroups';
import {checkProject} from './check';
import {boards,type BoardId} from './boards';
import type {Block,Kind,Project} from './core';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,x:0,y:0,...extra});
const proj=(blocks:Block[],extra:Partial<Project>={}):Project=>({version:1,blocks,wires:[],...extra});

describe('Ukrainian messages',()=>{
 it.each<[string,string]>([
  ['Missing input: n2a77fb182f904c.a','Блок n2a77fb…: вхід «a» не під\'єднано'],
  ['I2C GPIO conflict 0','GPIO 0 шини I²C уже зайнятий іншим блоком'],
  ['GPIO 23 is taken by the SPI bus (MOSI/MISO/SCK)','GPIO 23 зайнятий шиною SPI (MOSI/MISO/SCK)'],
  ['Fixed hardware I2C pins required: SDA 18, SCL 19','На цій платі I²C лише на SDA 18, SCL 19'],
  ['GPIO 8: boot, USB, serial or onboard peripheral conflict possible','GPIO 8: можливий конфлікт із завантаженням, USB, UART або периферією плати — перевірте плату'],
  ['Too many servo blocks (max 4)','Забагато блоків servo: максимум 4'],
  ['Invalid project: not JSON','Файл не є проєктом Payalnik (не JSON)'],
  ['Something new','Something new'],
 ])('%s',(en,uk)=>expect(localize(en)).toBe(uk));
 it('strips the Error: prefix of String(e)',()=>{
  expect(localize(String(Error('Cycle detected')))).toMatch(/^У схемі є замкнене коло/);
  expect(errorMessage(Error('Signal type mismatch'))).toBe('Несумісні типи сигналів');
 });
 it('makes the check panel Ukrainian and keeps the block link',()=>{
  const issues=checkProject(proj([block('input','i',{pin:0})],{i2c:{bus:{sda:0,scl:1,frequency:100000},devices:[]}}),'esp32-c3-devkitm-1');
  expect(issues.some(i=>i.message==='GPIO 0 шини I²C уже зайнятий іншим блоком'&&i.level==='error')).toBe(true);
 });
});

describe('new block placement',()=>{
 it('uses the requested spot when it is free and snaps it',()=>expect(freeSpot([],{x:101,y:59})).toEqual({x:100,y:60}));
 it('keeps a second new block inside the visible part of the canvas',()=>{
  const view={x:0,y:0,w:800,h:260};
  const first=freeSpot([],{x:325,y:80},BLOCK_W,70,view);
  const second=freeSpot([{id:'a',...first,w:BLOCK_W,h:70}],{x:325,y:80},BLOCK_W,70,view);
  expect(second.y+70<=260&&second.x+BLOCK_W<=800).toBe(true);
  expect(second.x+BLOCK_W+20<=first.x||second.x>=first.x+BLOCK_W+20||second.y>=first.y+70+20||second.y+70+20<=first.y).toBe(true);
  const full=freeSpot([{id:'b',x:0,y:0,w:800,h:260}],{x:325,y:80},BLOCK_W,70,view);
  expect(full.y>=260+20||full.x>=800+20).toBe(true);
 });
 it('steps past existing blocks without overlap',()=>{
  const boxes:Box[]=[{id:'a',x:100,y:60,w:BLOCK_W,h:70}];
  const s=freeSpot(boxes,{x:100,y:60});
  expect(s.x).toBe(100);expect(s.y>=60+70+20).toBe(true);
  const many:Box[]=Array.from({length:30},(_,i)=>({id:'b'+i,x:100,y:60+i*40,w:BLOCK_W,h:70}));
  const t=freeSpot(many,{x:100,y:60});
  expect(many.some(b=>t.x<b.x+b.w&&t.x+BLOCK_W>b.x&&t.y<b.y+b.h&&t.y+70>b.y)).toBe(false);
 });
});

describe('I2C bus pins for a new bus',()=>{
 it('skip pins already used by blocks',()=>{
  const p=proj([block('input','i',{pin:0}),block('output','o',{pin:1})]);
  const [sda,scl]=i2cSuggestPins('esp32-c3-devkitm-1',p);
  expect([sda,scl]).not.toContain(0);expect([sda,scl]).not.toContain(1);
  expect(validateI2c('esp32-c3-devkitm-1',{sda,scl,frequency:100000},[],p)).toEqual([]);
 });
 it('keep the default when it is free and the fixed AVR pins always',()=>{
  expect(i2cSuggestPins('esp32dev',proj([]))).toEqual([21,22]);
  expect(i2cSuggestPins('uno',proj([block('output','o',{pin:18})]))).toEqual([18,19]);
 });
 it('pick a free I2C0 pair on Pico boards',()=>{
  const [sda,scl]=i2cSuggestPins('rpipico',proj([block('output','o',{pin:4})]));
  expect(()=>validateI2c('rpipico',{sda,scl,frequency:100000},[],proj([block('output','o',{pin:4})]))).not.toThrow();
 });
 it('avoid the SPI bus',()=>{
  const p=proj([block('number','n'),block('sdlog','sd',{pins:{cs:10},interval:1000})]);
  const [sda,scl]=i2cSuggestPins('esp32-c3-devkitm-1',{...p,blocks:[...p.blocks,block('input','i',{pin:0}),block('input','j',{pin:1})]});
  expect([4,5,6]).not.toContain(sda);expect([4,5,6]).not.toContain(scl);
 });
});

describe('hardware pin table',()=>{
 it('lists GPIO blocks, peripheral roles, I2C and SPI pins',()=>{
  const p=proj([block('input','in1',{pin:2}),block('servo','sv',{pins:{sig:3}}),block('rfid','rf',{pins:{cs:7,rst:10}})],{i2c:{bus:{sda:0,scl:1,frequency:100000},devices:[]}});
  const uses=pinUses(p,'esp32-c3-devkitm-1',k=>k.toUpperCase());
  const at=(pin:number)=>uses.filter(u=>u.pin===pin).map(u=>u.use);
  expect(at(2)).toEqual(['INPUT (in1)']);
  expect(at(3)[0]).toContain('SIG');expect(at(10)[0]).toContain('RST');
  expect(at(0)).toEqual(['I²C SDA']);expect(at(1)).toEqual(['I²C SCL']);
  expect(at(6)).toEqual(['SPI MOSI']);expect(at(5)).toEqual(['SPI MISO']);expect(at(4)).toEqual(['SPI SCK']);
  const csv=wiringCsv(uses).split('\n');
  expect(csv[0]).toBe('gpio,use,block,kind');expect(csv[1]).toBe('0,"I²C SDA",,i2c.sda');
 });
 it('leaves SPI pins free without an SPI module',()=>{
  expect(pinUses(proj([block('servo','sv',{pins:{sig:3}})]),'esp32dev',k=>k).map(u=>u.pin)).toEqual([3]);
 });
});

describe('palette groups',()=>{
 it('put every block kind into a known group',()=>{
  const kinds=['input','output','adc','pwm','constant','and','number','add','timer','pid','uiBool','dht22Temp','servo','hysteresis','nand','i2cRead'] as Kind[];
  for(const k of kinds)expect(PALETTE_GROUPS).toContain(paletteGroup(k));
  expect(paletteGroup('servo')).toBe('Модулі');expect(paletteGroup('nand')).toBe('Логіка');expect(paletteGroup('input')).toBe('Входи й виходи');
  expect(paletteGroup('hysteresis')).toBe('Обробка сигналів');
 });
 it('keep every board pickable',()=>{for(const id of Object.keys(boards) as BoardId[])expect(boards[id].name.length).toBeGreaterThan(0);});
});
