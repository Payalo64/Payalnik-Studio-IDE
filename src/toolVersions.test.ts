import {describe,expect,it} from 'vitest';
import {installedCores,shortVersion} from './toolVersions';

describe('tools panel',()=>{
 it('reads installed cores from arduino-cli core list',()=>{
  const list='ID          Installed Latest Name\nesp32:esp32 3.2.1     3.3.4  esp32\narduino:avr 1.8.6     1.8.6  Arduino AVR Boards\n\n';
  expect(installedCores(list)).toEqual({'esp32:esp32':'3.2.1','arduino:avr':'1.8.6'});
  expect(installedCores('No platforms installed.')).toEqual({});
 });
 it('shortens tool versions',()=>{
  expect(shortVersion('arduino-cli  Version: 1.5.1 Commit: 01f3d4f2b Date: 2026-06-05T10:22:12Z')).toBe('1.5.1');
  expect(shortVersion('PlatformIO Core, version 6.1.19')).toBe('6.1.19');
 });
});
