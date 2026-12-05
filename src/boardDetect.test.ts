import {describe,expect,it} from 'vitest';
import {describeGuess,fitsBoard,guessedBoards,mismatchWarning,newPorts,type BoardGuess} from './boardDetect';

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
 it('notices new ports',()=>{
  expect(newPorts(['COM3'],['COM3','COM7'])).toEqual(['COM7']);
  expect(newPorts(['COM3','COM7'],['COM3'])).toEqual([]);
 });
});
