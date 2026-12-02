import {describe,it,expect} from 'vitest';
import {boardArt,boardFeatures,boardFamily,BOARD_FAMILIES} from './boardArt';
import {boards,type BoardId} from './boards';
import {resolveTheme,nextTheme} from './theme';

const ids=Object.keys(boards) as BoardId[];
describe('board picker',()=>{
 it('draws every board as a small text-free SVG',()=>{
  for(const id of ids){const svg=boardArt(id);expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 72"'),id).toBe(true);expect(svg).not.toContain('<text');expect(svg.length,id).toBeGreaterThan(200);}
 });
 it('puts every board in a family and lists radio and limits',()=>{
  for(const id of ids)expect(BOARD_FAMILIES).toContain(boardFamily(id));
  expect(boardFamily('uno')).toBe('Arduino AVR');expect(boardFamily('attiny85')).toBe('Інші');expect(boardFamily('rpipico2w')).toBe('Raspberry Pi Pico');
  expect(boardFeatures('esp32dev')[0]).toBe('Wi-Fi · BLE');expect(boardFeatures('esp32-c6-devkitc-1')[0]).toContain('Zigbee');
  expect(boardFeatures('uno')).toEqual(['5 В','GPIO: 20','АЦП: 6 × 10 біт']);
  expect(boardFeatures('attiny85')).toContain('8 КБ флеш — лише базові блоки');expect(boardFeatures('lgt8f328p')).toContain('лише Arduino CLI');
 });
});
describe('theme',()=>{
 it('cycles dark → light → system and follows the system when asked',()=>{
  expect([nextTheme('dark'),nextTheme('light'),nextTheme('system')]).toEqual(['light','system','dark']);
  expect([resolveTheme('system',true),resolveTheme('system',false),resolveTheme('light',true)]).toEqual(['dark','light','light']);
 });
});
