import {describe,expect,it} from 'vitest';
import {appendLive,LIVE_LINES} from './buildLog';

describe('live build log',()=>{
 it('keeps the heading and the last lines',()=>{
  let t='pio: running…';
  for(let i=0;i<LIVE_LINES+10;i++)t=appendLive(t,'pio: running…','line '+i);
  const lines=t.split('\n');
  expect(lines[0]).toBe('pio: running…');
  expect(lines.length).toBe(LIVE_LINES+1);
  expect(lines.at(-1)).toBe('line '+(LIVE_LINES+9));
  expect(t).not.toContain('line 9\n');
 });
 it('skips blank lines',()=>expect(appendLive('h','h','  ')).toBe('h\n'));
});
