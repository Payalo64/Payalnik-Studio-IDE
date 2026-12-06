import {describe,it,expect} from 'vitest';
import {blockHelp,helpKinds} from './blockHelp';
import {isKind} from './kinds';
import {peripherals} from './peripherals';
import {sensors} from './sensors';
import {extraBlocks} from './extraBlocks';
import {statefulBlocks} from './statefulBlocks';
import {signalBlocks} from './signalBlocks';
import {varKinds} from './variables';
import {examples} from './examples';
import {LINK_KINDS} from './link';
import {MODBUS_KINDS} from './modbus';
import {MACRO_KINDS} from './macros';
import {MODULE_KINDS} from './customModules';
import {FAST_KINDS} from './fastBlocks';
import type {Kind} from './core';

const base=['input','output','constant','not','and','or','xor','adc','number','add','subtract','multiply','greater','pwm','timer','counter','uiBool','uiNumber','pid','counterUD','i2cRead','i2cPort','i2cText','sensorOk'];
const all=[...base,...Object.keys(sensors),...Object.keys(signalBlocks),...Object.keys(statefulBlocks),...Object.keys(extraBlocks),...Object.keys(varKinds),...Object.keys(peripherals),...LINK_KINDS,...MODBUS_KINDS,...MACRO_KINDS,...MODULE_KINDS,...FAST_KINDS] as Kind[];

describe('block help',()=>{
 it('covers every block kind and nothing else',()=>{
  expect(new Set(helpKinds())).toEqual(new Set(all));
  for(const k of helpKinds())expect(isKind(k),k).toBe(true);
 });
 it('has Ukrainian and English text for every block, without Russian letters',()=>{
  for(const k of all)for(const lang of ['uk','en'] as const){
   const h=blockHelp(k,lang);
   expect(h.what.length,k+' '+lang).toBeGreaterThan(8);
   const text=[h.what,h.inputs,h.output,h.wiring,h.pitfalls].join(' ');
   expect(/[ыэъё]/i.test(text),k+' '+lang).toBe(false);
   if(lang==='en')expect(/[а-яіїєґ]/i.test(text.replace(/«[^»]*»/g,'')),k+' en has Cyrillic').toBe(false);
  }
 });
 it('links examples that really use the block',()=>{
  let linked=0;
  for(const k of all){const e=blockHelp(k).example;if(!e)continue;linked++;expect(e.project.blocks.some(b=>b.kind===k),k+' → '+e.id).toBe(true);}
  expect(linked).toBeGreaterThanOrEqual(30);
  expect(examples.every(e=>e.project.blocks.length>0)).toBe(true);
 });
 it('adds the module wiring note in Ukrainian',()=>{
  expect(blockHelp('dfplayer').note).toBe(peripherals.dfplayer.note);
  expect(blockHelp('dfplayer','en').note).toBeUndefined();
  expect(blockHelp('ds18b20Temp').note).toContain('-55…125');
 });
});
