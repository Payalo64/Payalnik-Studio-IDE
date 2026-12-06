import {describe,expect,it} from 'vitest';
import {describeGuess,fitsBoard,guessedBoards,mismatchWarning,newPorts,portLabel,type BoardGuess} from './boardDetect';

const s3:BoardGuess={chip:'ESP32-S3',boards:['esp32-s3-devkitc-1'],method:'bootloader',detail:'ROM chip id 9'};
const avr:BoardGuess={chip:'ATmega328P',boards:['uno','nanoatmega328new','no-such-board'],method:'bootloader',detail:''};
const s2:BoardGuess={chip:'ESP32-S2',boards:[],method:'bootloader',detail:'magic 0x000007C6'};

describe('board detection',()=>{
 it('keeps only studio boards',()=>expect(guessedBoards(avr)).toEqual(['uno','nanoatmega328new']));
 it('flags a board that does not fit the detected chip',()=>{
  expect(fitsBoard(s3,'esp32-s3-devkitc-1')).toBe(true);
  expect(fitsBoard(s3,'uno')).toBe(false);
  expect(fitsBoard(avr,'nanoatmega328new')).toBe(true);
  expect(fitsBoard(null,'uno')).toBe(true);
  expect(fitsBoard(s2,'uno')).toBe(true);
 });
 it('warns before flashing a mismatched board',()=>{
  expect(mismatchWarning('COM5',s3,'esp32-s3-devkitc-1')).toBeNull();
  const w=mismatchWarning('COM5',s3,'uno')!;
  expect(w).toContain('COM5');expect(w).toContain('ESP32-S3');expect(w).toContain('Arduino Uno R3');
 });
 it('describes what was found',()=>{
  expect(describeGuess('COM5',s3)).toBe('COM5: ESP32-S3 — ESP32-S3 DevKitC-1 (conservative) (ROM chip id 9)');
  expect(describeGuess('/dev/ttyUSB0',s2)).toContain('ESP32-S2 — ');
 });
 it('names two boards and counts the rest for a bare ESP32',()=>{
  const esp:BoardGuess={chip:'ESP32',boards:['esp32dev','lcdwiki-e32r28t','lcdwiki-e32r35t','lcdwiki-e32r40t','lcdwiki-e32r24p'],method:'bootloader',detail:''};
  const d=describeGuess('COM22',esp);
  expect(d).toContain('ESP32 Dev Module');expect(d).toContain('3');expect(d).not.toContain('E32R40T');
  expect(describeGuess('COM5',avr)).toContain('Arduino Uno R3');
 });
 it('labels ports with what is on them',()=>{
  expect(portLabel('COM22',{name:'COM22',vid:'1a86',pid:'7523',product:null,guess:null})).toBe('COM22 · CH340/CH9102');
  expect(portLabel('COM13',{name:'COM13',vid:'303A',pid:'1001',product:null,guess:null},s3)).toBe('COM13 · ESP32-S3');
  expect(portLabel('COM7',{name:'COM7',vid:'1234',pid:'0001',product:'  My adapter ',guess:null})).toBe('COM7 · My adapter');
  expect(portLabel('COM22',{name:'COM22',vid:'1A86',pid:'7523',product:'USB-SERIAL CH340 (COM22)',guess:null})).toBe('COM22 · USB-SERIAL CH340');
  expect(portLabel('COM13',{name:'COM13',vid:'303A',pid:'1001',product:'USB Serial Device',guess:null})).toBe('COM13 · ESP32 USB');
  expect(portLabel('COM3',{name:'COM3',vid:null,pid:null,product:null,guess:null})).toBe('COM3');
  expect(portLabel('OTA')).toBe('OTA');
 });
 it('notices new ports',()=>{
  expect(newPorts(['COM3'],['COM3','COM7'])).toEqual(['COM7']);
  expect(newPorts(['COM3','COM7'],['COM3'])).toEqual([]);
 });
});
