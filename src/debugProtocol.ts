import {outputType,ports,type Block,type Kind,type Project} from './core';

/**
 * Live debugging over USB: the firmware built «з відладкою» streams snapshots of every block's
 * value and accepts forced values, in small binary frames with a CRC-8:
 *
 *   0xA5 · type · length · payload[length] · crc8(type, length, payload)   (CRC-8, poly 0x07)
 *
 * host → board: 0x01 HELLO · 0x02 STREAM {period u16} (0 stops) · 0x03 FORCE {index u16, f32}
 *               · 0x04 RELEASE {index u16} (0xFFFF releases all)
 * board → host: 0x81 INFO {signature u32, count u16, version u8} · 0x82 SNAPSHOT {millis u32,
 *               start u16, n u8, f32[n]} (a snapshot is split into chunks of DEBUG_CHUNK values that
 *               share the millis stamp) · 0x83 ACK {index u16, forced u8}
 * All numbers little-endian; values are IEEE float32 (booleans 0/1).
 */
export const DEBUG_SYNC=0xA5, DEBUG_VERSION=1, DEBUG_CHUNK=12, DEBUG_BAUD=115200, DEBUG_MAX_PAYLOAD=60;
export const MSG={hello:0x01,stream:0x02,force:0x03,release:0x04,info:0x81,snapshot:0x82,ack:0x83} as const;

export function crc8(bytes:ArrayLike<number>,start=0,end=bytes.length,crc=0){
 for(let i=start;i<end;i++){crc^=bytes[i];for(let k=0;k<8;k++)crc=crc&0x80?((crc<<1)^0x07)&0xFF:(crc<<1)&0xFF;}
 return crc;
}
export function encodeFrame(type:number,payload:ArrayLike<number>=[]):Uint8Array{
 if(payload.length>255)throw Error('Debug frame too long');
 const f=new Uint8Array(payload.length+4);f[0]=DEBUG_SYNC;f[1]=type;f[2]=payload.length;f.set(Array.from(payload),3);f[f.length-1]=crc8(f,1,f.length-1);
 return f;
}
const u16=(n:number)=>[n&255,n>>8&255];
const f32=(v:number)=>Array.from(new Uint8Array(new Float32Array([v]).buffer));
export const helloFrame=()=>encodeFrame(MSG.hello);
export const streamFrame=(periodMs:number)=>encodeFrame(MSG.stream,u16(Math.max(0,Math.min(65535,Math.round(periodMs)))));
export const forceFrame=(index:number,value:number|boolean)=>encodeFrame(MSG.force,[...u16(index),...f32(Number(value))]);
export const releaseFrame=(index:number|'all')=>encodeFrame(MSG.release,u16(index==='all'?0xFFFF:index));

export type DebugMessage=
 |{type:'info';signature:number;count:number;version:number}
 |{type:'snapshot';millis:number;start:number;values:number[]}
 |{type:'ack';index:number;forced:boolean};
/** Streaming frame parser: feed it bytes as they arrive; it resynchronises on noise and bad CRCs. */
export class FrameParser{
 private buf:number[]=[];
 crcErrors=0;
 push(bytes:ArrayLike<number>):DebugMessage[]{
  const out:DebugMessage[]=[];
  for(let i=0;i<bytes.length;i++)this.buf.push(bytes[i]);
  for(;;){
   const at=this.buf.indexOf(DEBUG_SYNC);
   if(at<0){this.buf=[];break;}
   if(at>0)this.buf.splice(0,at);
   if(this.buf.length<3)break;
   const n=this.buf[2];
   if(n>DEBUG_MAX_PAYLOAD){this.buf.shift();continue;}
   if(this.buf.length<n+4)break;
   const frame=this.buf.splice(0,n+4);
   if(crc8(frame,1,n+3)!==frame[n+3]){this.crcErrors++;this.buf.unshift(...frame.slice(1));continue;}
   const m=decode(frame[1],new Uint8Array(frame.slice(3,3+n)));
   if(m)out.push(m);
  }
  return out;
 }
}
function decode(type:number,p:Uint8Array):DebugMessage|null{
 const v=new DataView(p.buffer,p.byteOffset,p.byteLength);
 if(type===MSG.info&&p.length>=7)return {type:'info',signature:v.getUint32(0,true),count:v.getUint16(4,true),version:p[6]};
 if(type===MSG.snapshot&&p.length>=7){const n=p[6];if(p.length<7+4*n)return null;return {type:'snapshot',millis:v.getUint32(0,true),start:v.getUint16(4,true),values:Array.from({length:n},(_,i)=>v.getFloat32(7+4*i,true))};}
 if(type===MSG.ack&&p.length>=3)return {type:'ack',index:v.getUint16(0,true),forced:p[2]!==0};
 return null;
}
/** Collects snapshot chunks into whole snapshots (all chunks of one millis stamp). */
export class SnapshotAssembler{
 private stamp=-1;private values:(number|undefined)[]=[];private filled=0;
 constructor(readonly count:number){}
 add(m:DebugMessage&{type:'snapshot'}):{millis:number;values:number[]}|null{
  // A new stamp starts a new snapshot; chunks of an unfinished older one are dropped.
  if(m.millis!==this.stamp){this.stamp=m.millis;this.values=Array.from({length:this.count},()=>undefined);this.filled=0;}
  m.values.forEach((x,i)=>{const k=m.start+i;if(k<this.count&&this.values[k]===undefined){this.values[k]=x;this.filled++;}});
  if(this.filled<this.count)return null;
  const r={millis:this.stamp,values:this.values as number[]};
  this.stamp=-1;this.values=[];this.filled=0;
  return r;
 }
}
export type DebugEntry={id:string;kind:Kind;type:'bool'|'number'};
/** Pin outputs have no FBD output but are worth watching and forcing. */
const watched=(k:Kind)=>outputType(k)!==null||k==='output'||k==='pwm';
/** Blocks in firmware evaluation order (inputs first), the same order generate() uses. */
export function evaluationOrder(p:Project):Block[]{
 const map=new Map(p.blocks.map(b=>[b.id,b])),incoming=new Map(p.wires.map(w=>[w.target+':'+w.port,w.source]));
 const order:Block[]=[],done=new Set<string>();
 const visit=(b:Block)=>{if(done.has(b.id))return;done.add(b.id);for(const port of ports(b.kind)){const s=map.get(incoming.get(b.id+':'+port)??'');if(s)visit(s);}order.push(b);};
 p.blocks.forEach(visit);
 return order;
}
/** Index of each watched block in the snapshot, as compiled into the debug firmware. */
export const debugLayout=(p:Project):DebugEntry[]=>evaluationOrder(p).filter(b=>watched(b.kind)).map(b=>({id:b.id,kind:b.kind,type:b.kind==='output'||outputType(b.kind)==='bool'?'bool':'number'}));
export {projectSignature} from './debugFirmware';
