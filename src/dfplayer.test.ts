import {describe,it,expect} from 'vitest';
import {generate,ports,inputType,outputType,type Block,type Project} from './core';
import {validateBoard} from './boards';
import {Simulator} from './simulator';
import {dfFrame,DF_PLAY,DF_STOP,DF_VOLUME,peripherals} from './peripherals';
import {standParts} from './stand';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,x:0,y:0,...extra});
const scheme=(track=3,volume=20):Project=>({version:1,blocks:[block('number','t',{number:track}),block('dfplayer','mp3',{pins:{tx:17,busy:16},number:volume})],wires:[{source:'t',target:'mp3',port:'a'}]});

describe('DFPlayer Mini',()=>{
 it('takes a track number and reports playback',()=>{
  expect(ports('dfplayer')).toEqual(['a']);expect(inputType('dfplayer')).toBe('number');expect(outputType('dfplayer')).toBe('bool');
  expect(peripherals.dfplayer.note).toMatch(/трек/);
 });
 it('builds frames with the DFPlayer checksum',()=>{
  // Reference frames from the DFPlayer Mini manual.
  expect(dfFrame(DF_PLAY,1)).toEqual([0x7e,0xff,0x06,0x03,0x00,0x00,0x01,0xfe,0xf7,0xef]);
  expect(dfFrame(DF_VOLUME,30)).toEqual([0x7e,0xff,0x06,0x06,0x00,0x00,0x1e,0xfe,0xd7,0xef]);
  expect(dfFrame(DF_STOP,0)).toEqual([0x7e,0xff,0x06,0x16,0x00,0x00,0x00,0xfe,0xe5,0xef]);
  for(const [c,a] of [[3,2999],[6,0],[3,256]]){const f=dfFrame(c,a);expect((f.slice(1,9).reduce((s,b,i)=>i<6?s+b:s,0)+(f[7]<<8|f[8]))&0xffff).toBe(0);}
 });
 it('generates a library-free bit-banged sender that waits for the player to boot',()=>{
  const c=generate(scheme(3,25));
  expect(c).toContain('struct StudioDFPlayer');expect(c).not.toMatch(/SoftwareSerial|DFRobot/);
  expect(c).toContain('df_mp3.begin(17);');expect(c).toContain('pinMode(16, INPUT);');
  expect(c).toContain('studio_now >= 1500UL) { df_ready_mp3 = true; df_mp3.cmd(0x06, 25); }');
  expect(c).toContain('if (want > 0) df_mp3.cmd(0x03, (uint16_t)want); else df_mp3.cmd(0x16, 0);');
  expect(c).toContain('bool v_mp3 = digitalRead(16) == LOW;');
 });
 it('validates volume, count and pins',()=>{
  expect(()=>generate(scheme(3,31))).toThrow();
  const two={...scheme(),blocks:[...scheme().blocks,block('dfplayer','b',{pins:{tx:18,busy:19},number:5})],wires:[...scheme().wires,{source:'t',target:'b',port:'a'}]};
  expect(()=>generate(two)).toThrow('Too many dfplayer');
  expect(()=>validateBoard(scheme(),'esp32dev')).not.toThrow();
  expect(()=>validateBoard({...scheme(),blocks:[block('number','t'),block('dfplayer','mp3',{pins:{tx:34,busy:35},number:5})]},'esp32dev')).toThrow('input-only');
 });
 it('simulates the boot delay and playback',()=>{
  const sim=new Simulator(scheme(4));
  expect(sim.step({},1000).values.mp3).toBe(false);
  expect(sim.step({},600).values.mp3).toBe(true);
  const stopped=new Simulator(scheme(0));
  stopped.step({},2000);expect(stopped.step({},100).values.mp3).toBe(false);
 });
 it('shows the player on the stand with its track source',()=>{
  expect(standParts(scheme()).outputs[0]).toMatchObject({kind:'player',volume:20,trackFrom:'t'});
 });
});
