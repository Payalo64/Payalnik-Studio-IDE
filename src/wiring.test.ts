import {describe,it,expect} from 'vitest';
import {pinName,wiringModel,wiringSvg,jpegPdf,WIRE_COLORS} from './wiring';
import {examples} from './examples';
import type {Kind,Project,Block} from './core';

const label=(k:Kind)=>k.toUpperCase();
const ex=(id:string)=>examples.find(e=>e.id===id)!;
const block=(kind:Kind,id:string,extra:Partial<Block>={}):Block=>({id,kind,pin:0,x:0,y:0,value:false,...extra});

describe('wiring diagram',()=>{
 it('names pins the way the board silkscreen does',()=>{
  expect([pinName('uno',2),pinName('uno',14),pinName('megaatmega2560',54),pinName('attiny85',3)]).toEqual(['D2','A0','A0','PB3']);
  expect([pinName('d1_mini',5),pinName('nodemcuv2',17),pinName('d1_mini',9)]).toEqual(['D1 (GPIO5)','A0','GPIO9']);
  expect([pinName('esp32dev',23),pinName('rpipico',26),pinName('rpipico',2)]).toEqual(['GPIO23','GP26 / A0','GP2']);
 });
 it('builds a card per module with its pins and supply',()=>{
  const m=wiringModel(ex('alarm').project,'uno',label);
  expect(m.board).toBe('Arduino Uno R3');
  expect(m.pins).toEqual([2,3,4,8,9]);
  const pir=m.cards.find(c=>c.id==='pir')!;
  expect(pir.lines).toEqual([{label:'OUT',pin:2,kind:'in'}]);
  expect(m.cards.find(c=>c.id==='btn'||c.id==='key')!.power).toContain('стягувальний');
 });
 it('merges DHT temperature and humidity on one pin into one sensor',()=>{
  const m=wiringModel(ex('greenhouse').project,'uno',label);
  const dht=m.cards.filter(c=>c.lines.some(l=>l.label==='DATA'));
  expect(dht).toHaveLength(1);expect(dht[0].title).toBe('DHT22TEMP + DHT22HUMIDITY');
 });
 it('adds bus cards for I²C and SPI and warns about 3.3 V RFID',()=>{
  const p:Project={version:1,blocks:[block('rfid','r',{pins:{cs:10,rst:9},interval:1000})],wires:[],i2c:{bus:{sda:18,scl:19,frequency:100000},devices:[{id:'d',model:'BH1750',address:0x23}]}};
  const m=wiringModel(p,'uno',label);
  expect(m.cards.map(c=>c.title)).toEqual(['RFID MFRC522','Шина I²C','Шина SPI']);
  expect(m.cards[0].power).toContain('3,3 В (не 5 В!)');
  expect(m.cards[1].note).toBe('Модулі паралельно на шині: BH1750 0x23.');
  expect(m.cards[2].lines.map(l=>l.pin)).toEqual([13,11,12]);
 });
 it('renders an escaped standalone SVG with a wire per pin line',()=>{
  const p=ex('dry-run').project,m=wiringModel(p,'uno',label);
  const svg=wiringSvg(m,'uno','Насос <тест> & "лапки"');
  expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
  expect(svg).toContain('Насос &lt;тест&gt; &amp; &quot;лапки&quot;');
  expect(svg.match(/<path /g)!.length).toBe(m.cards.reduce((n,c)=>n+c.lines.length,0));
  expect(svg).toContain(WIRE_COLORS.analog);
  expect(wiringSvg(wiringModel({version:1,blocks:[],wires:[]},'uno',label),'uno')).toContain('немає блоків');
 });
 it('writes a valid single-image PDF with a correct cross-reference table',()=>{
  const jpeg=new Uint8Array([0xff,0xd8,1,2,3,0xff,0xd9]);
  const pdf=jpegPdf(jpeg,1200,800,600,400),text=new TextDecoder('latin1').decode(pdf);
  expect(text.startsWith('%PDF-1.4')).toBe(true);expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  expect(text).toContain('/Width 1200 /Height 800');expect(text).toContain('/Filter /DCTDecode /Length 7');
  const xref=Number(/startxref\n(\d+)/.exec(text)![1]);expect(text.slice(xref,xref+4)).toBe('xref');
  const offsets=[...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map(m=>Number(m[1]));
  expect(offsets).toHaveLength(5);
  offsets.forEach((o,i)=>expect(text.slice(o,o+7)).toBe((i+1)+' 0 obj'));
 });
 it('lays a wide scheme on landscape A4',()=>{
  const jpeg=new Uint8Array([0xff,0xd8,0xff,0xd9]),dec=(u:Uint8Array)=>new TextDecoder('latin1').decode(u);
  expect(dec(jpegPdf(jpeg,2000,600,1000,300,true))).toContain('/MediaBox [0 0 841.89 595.28]');
  expect(dec(jpegPdf(jpeg,600,800,300,400))).toContain('/MediaBox [0 0 595.28 841.89]');
 });
});
