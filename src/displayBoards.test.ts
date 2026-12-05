import {describe,it,expect} from 'vitest';
import displayTxt from '../src-tauri/firmware/display_boards.txt?raw';
import driver from '../src-tauri/firmware/lcdwiki_display.cpp?raw';
import {parseDisplayBoards,landscape} from './displayBoards';
import {boards,isLcdwiki,validateBoard,type BoardId} from './boards';
import {boardFamily} from './boardArt';
import {generateCombined} from './combined';
import {newUI,validateUI,type UIProject} from './uiCore';
import {spiPins} from './spiBus';
import type {Project} from './core';

const list=parseDisplayBoards(displayTxt);
const flags=(id:string)=>displayTxt.split('\n').find(l=>l.startsWith(id+'|'))!.split('|')[4].trim().split(/\s+/);
const logic:Project={version:1,blocks:[],wires:[]};

describe('LCDWiki display boards',()=>{
 it('covers every LCDWiki board profile exactly once',()=>{
  expect(list.map(d=>d.id).sort()).toEqual((Object.keys(boards) as BoardId[]).filter(isLcdwiki).sort());
  for(const d of list){expect(boardFamily(d.id)).toBe('Плати з екраном');expect(boards[d.id].target).toBe('esp32dev');}
 });
 it('keeps the panel, touch, audio and battery pins out of the block pins',()=>{
  const reserved=[2,4,12,13,14,15,26,33,34,36];
  for(const d of list){
   const f=flags(d.id),own=!f.includes('STUDIO_TOUCH_SHARED=1');
   const taken=[...reserved,Number(f.find(x=>x.startsWith('STUDIO_BL='))!.split('=')[1]),...(own?[25,32,39]:[])];
   for(const pin of taken)expect(boards[d.id].gpio,d.id+' GPIO '+pin).not.toContain(pin);
   expect(f).toContain('TFT_WIDTH='+d.width);expect(f).toContain('TFT_HEIGHT='+d.height);
   expect(f.includes('TOUCH_CS=33')).toBe(!own);
   expect(spiPins[d.id]).toEqual({mosi:23,miso:19,sck:18});
   expect(validateBoard(logic,d.id).join()).toContain('LCDWiki board');
  }
  // lcdwiki.com: 2.4–2.8″ boards drive touch on IO25/32/39 and the backlight on IO21; 3.2–4.0″ on the panel bus and IO27.
  for(const f of ['ILI9341_2_DRIVER','STUDIO_BL=21','STUDIO_TOUCH_SCK=25','STUDIO_TOUCH_MOSI=32','STUDIO_TOUCH_MISO=39'])expect(flags('lcdwiki-e32r28t')).toContain(f);
  for(const f of ['ST7789_DRIVER','STUDIO_BL=27','STUDIO_TOUCH_SHARED=1'])expect(flags('lcdwiki-e32r32p')).toContain(f);
  for(const f of ['ST7796_DRIVER','TFT_WIDTH=320','TFT_HEIGHT=480'])expect(flags('lcdwiki-e32r40t')).toContain(f);
 });
 it('sizes the LVGL screen in landscape',()=>{
  expect(landscape(list.find(d=>d.id==='lcdwiki-e32r24p')!)).toEqual({width:320,height:240});
  expect(landscape(list.find(d=>d.id==='lcdwiki-e32r35t')!)).toEqual({width:480,height:320});
  expect(()=>parseDisplayBoards('x|1|2|t|F')).toThrow('Invalid display_boards.txt');
 });
 it('passes the panel colour options to the driver',()=>{
  const ui=newUI();
  expect(generateCombined(logic,ui)).toContain('extern const int studio_display_invert = -1;');
  const set:UIProject={...ui,panel:{invert:true,bgr:true}};
  validateUI(set);
  const code=generateCombined(logic,set);
  expect(code).toContain('extern const int studio_display_invert = 1;');expect(code).toContain('extern const bool studio_display_bgr = true;');
  expect(generateCombined(logic,{...ui,panel:{invert:false}})).toContain('studio_display_invert = 0;');
  for(const bad of [{invert:'yes'},{bgr:1},{other:true},[],null])expect(()=>validateUI({...ui,panel:bad} as unknown as UIProject)).toThrow('Invalid UI project');
  for(const name of ['studio_display_invert','studio_display_bgr','STUDIO_BL','STUDIO_TOUCH_CS','board_display_init'])expect(driver).toContain(name);
 });
});
