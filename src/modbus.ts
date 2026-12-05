import type {Block,Project} from './core';
import {uartCpp,UART_FORMATS,type UartFormat} from './uart';

/**
 * Modbus RTU over UART/RS-485, implemented in the generated code (no library).
 *
 * Slave (the board is a Modbus device): a SCADA, HMI or PLC reads the points the scheme writes
 * («MODBUS ◂») and writes the holding registers and coils the scheme reads («MODBUS ▸»).
 * Functions 01, 02, 03, 04, 05, 06, 15, 16 with exceptions 01 (function), 02 (address) and 03 (value);
 * address 0 is a broadcast write without a reply.
 *
 * Master (the board polls other devices: meters, drives, I/O modules): every point is a request to one
 * slave, sent one at a time; a cycle runs every `period` ms, each request waits up to `timeout` ms.
 * Written points (holding, coil) are sent when their value changes or the last write failed.
 *
 * Point types: u16/s16 (raw = value × scale), f32 (two registers, high word first), and a bit for coils
 * and discrete inputs. A frame ends after 3.5 characters of silence (1750 µs above 19200 baud).
 */
export type ModbusTable='holding'|'input'|'coil'|'discrete';
export type ModbusType='u16'|'s16'|'f32';
export type ModbusPoint={id:string;table:ModbusTable;address:number;slave?:number;type?:ModbusType;scale?:number};
export type ModbusConfig={mode:'slave'|'master';uart:{tx:number;rx:number;baud:number;format:UartFormat};de?:number;address?:number;period?:number;timeout?:number;points:ModbusPoint[]};
export const MODBUS_KINDS=['mbRead','mbWrite','mbOk'] as const;
export type ModbusKind=typeof MODBUS_KINDS[number];
export const isModbusKind=(k:string):k is ModbusKind=>(MODBUS_KINDS as readonly string[]).includes(k);
export const MODBUS_BAUDS=[1200,2400,4800,9600,19200,38400,57600,115200];
export const MODBUS_SCALES=[1,10,100,1000];
export const MODBUS_MAX_POINTS=32;
export const MODBUS_DEFAULT={period:500,timeout:300,silence:5000};
const isBit=(t:ModbusTable)=>t==='coil'||t==='discrete';
export const pointWords=(pt:ModbusPoint)=>isBit(pt.table)?1:pt.type==='f32'?2:1;
/** Tables the scheme may write: in a slave the master reads them; in a master they are sent to the slave. */
export const writableBy=(mode:'slave'|'master',t:ModbusTable)=>mode==='slave'?true:t==='holding'||t==='coil';

export const defaultModbus=(tx:number,rx:number):ModbusConfig=>({mode:'slave',uart:{tx,rx,baud:9600,format:'8N1'},address:1,points:[{id:'r0',table:'holding',address:0,type:'s16',scale:10}]});

/** Modbus RTU CRC-16 (poly 0xA001, init 0xFFFF), sent low byte first. */
export function modbusCrc(d:ArrayLike<number>,n=d.length):number{
 let c=0xFFFF;
 for(let i=0;i<n;i++){c^=d[i]&255;for(let k=0;k<8;k++)c=c&1?(c>>>1)^0xA001:c>>>1;}
 return c;
}
/** 3.5 characters of 11 bits in µs, 1750 µs above 19200 baud (Modbus over serial line, 2.5.1.1). */
export const modbusSilence=(baud:number)=>baud>19200?1750:Math.ceil(3.5*11*1e6/baud);

const int=(v:unknown,lo:number,hi:number)=>Number.isInteger(v)&&(v as number)>=lo&&(v as number)<=hi;
/** Board-independent checks of the Modbus settings in a project file. */
export function validateModbusConfig(raw:unknown):ModbusConfig|undefined{
 if(raw===undefined)return undefined;
 const c=raw as ModbusConfig,bad=()=>Error('Invalid Modbus settings');
 if(typeof raw!=='object'||raw===null||Array.isArray(raw)||Object.keys(raw).some(k=>!['mode','uart','de','address','period','timeout','points'].includes(k)))throw bad();
 if(c.mode!=='slave'&&c.mode!=='master')throw bad();
 const u=c.uart;
 if(!u||typeof u!=='object'||!int(u.tx,0,69)||!int(u.rx,0,69)||u.tx===u.rx||!MODBUS_BAUDS.includes(u.baud)||!UART_FORMATS.includes(u.format))throw bad();
 if(c.de!==undefined&&(!int(c.de,0,69)||c.de===u.tx||c.de===u.rx))throw bad();
 if(c.mode==='slave'&&!int(c.address,1,247))throw bad();
 if(c.period!==undefined&&!int(c.period,20,60000))throw bad();
 if(c.timeout!==undefined&&!int(c.timeout,20,5000))throw bad();
 if(!Array.isArray(c.points)||c.points.length>MODBUS_MAX_POINTS)throw bad();
 const ids=new Set<string>();
 for(const pt of c.points){
  if(!pt||typeof pt!=='object'||typeof pt.id!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,15}$/.test(pt.id)||ids.has(pt.id))throw bad();
  ids.add(pt.id);
  if(!['holding','input','coil','discrete'].includes(pt.table)||!int(pt.address,0,65535))throw bad();
  if(c.mode==='master'?!int(pt.slave,1,247):pt.slave!==undefined)throw bad();
  if(isBit(pt.table)?pt.type!==undefined||pt.scale!==undefined:!['u16','s16','f32'].includes(pt.type!)||(pt.type==='f32'?pt.scale!==undefined:!MODBUS_SCALES.includes(pt.scale!)))throw bad();
  if(pointWords(pt)===2&&pt.address===65535)throw bad();
 }
 if(c.mode==='slave'){
  // Points of one table must not overlap: each register or bit belongs to one point.
  for(const a of c.points)for(const b of c.points)if(a!==b&&(isBit(a.table)?isBit(b.table)&&a.table===b.table:a.table===b.table)&&a.address<b.address+pointWords(b)&&b.address<a.address+pointWords(a))throw Error('Modbus points overlap: '+a.id+', '+b.id);
 }
 return c;
}

/** Checks Modbus blocks against the settings. */
export function validateModbusBlocks(p:Project):ModbusConfig|undefined{
 const cfg=validateModbusConfig(p.modbus);
 const blocks=p.blocks.filter(b=>isModbusKind(b.kind));
 if(!blocks.length)return cfg;
 if(!cfg)throw Error('Modbus blocks need Modbus settings');
 const readers=new Set<string>(),writers=new Set<string>();
 for(const b of blocks){
  if(b.kind==='mbOk'&&cfg.mode==='slave'){
   if(!Number.isInteger(b.interval)||b.interval!<100||b.interval!>600000)throw Error('Invalid Modbus timeout: '+b.id);
   continue;
  }
  const pt=cfg.points.find(x=>x.id===b.device);
  if(!pt)throw Error('Missing Modbus point: '+b.id);
  if(b.kind==='mbWrite'){
   if(!writableBy(cfg.mode,pt.table))throw Error('Modbus point is read-only: '+b.id);
   if(writers.has(pt.id))throw Error('Modbus point has more than one writer: '+b.id);
   writers.add(pt.id);
  }
  if(b.kind==='mbRead'){
   if(cfg.mode==='slave'&&(pt.table==='input'||pt.table==='discrete'))throw Error('Modbus point is written by this board: '+b.id);
   readers.add(pt.id);
  }
 }
 for(const id of writers)if(readers.has(id))throw Error('Modbus point is both read and written: '+id);
 return cfg;
}

export const modbusPins=(p:Project):{pin:number;role:'tx'|'rx'|'de'}[]=>p.modbus?[{pin:p.modbus.uart.tx,role:'tx' as const},{pin:p.modbus.uart.rx,role:'rx' as const},...(p.modbus.de===undefined?[]:[{pin:p.modbus.de,role:'de' as const}])]:[];

const TYPE={u16:0,s16:1,f32:2,bit:3};
/** Firmware: includes, globals, setup, the poll at the start of loop() and block bodies. */
export function modbusFirmware(cfg:ModbusConfig,blocks:Block[],arg:(b:Block,port:string)=>string){
 const {tx,rx,baud,format}=cfg.uart;
 const port=uartCpp('STUDIO_MB','studio_mb_uart',tx,rx,baud,format);
 const t35=modbusSilence(baud),de=cfg.de;
 const pts=cfg.points,typeOf=(pt:ModbusPoint)=>isBit(pt.table)?TYPE.bit:TYPE[pt.type!];
 const scale=(pt:ModbusPoint)=>(pt.scale??1)+'.0';
 const common=[
  '// Modbus RTU '+cfg.mode+': TX GPIO '+tx+', RX GPIO '+rx+(de===undefined?'':', RS-485 DE GPIO '+de)+', '+baud+' baud '+format+'.',
  ...port.globals,
  'static uint16_t studio_mb_crc(const uint8_t *d, uint16_t n) { uint16_t c = 0xFFFF; while (n--) { c ^= *d++; for (uint8_t i = 0; i < 8; i++) c = (c & 1) ? (uint16_t)((c >> 1) ^ 0xA001) : (uint16_t)(c >> 1); } return c; }',
  'static uint8_t studio_mb_buf[256];',
  'static uint16_t studio_mb_len = 0;',
  'static bool studio_mb_over = false;',
  'static uint32_t studio_mb_last = 0;',
  '// A frame ends after '+t35+' µs of silence on the line.',
  'static bool studio_mb_frame() {',
  '  while (STUDIO_MB_UART.available() > 0) {',
  '    const int c = STUDIO_MB_UART.read();',
  '    if (c < 0) break;',
  '    if (studio_mb_len < sizeof studio_mb_buf) studio_mb_buf[studio_mb_len++] = (uint8_t)c; else studio_mb_over = true;',
  '    studio_mb_last = micros();',
  '  }',
  '  return studio_mb_len > 0 && (uint32_t)(micros() - studio_mb_last) >= '+t35+'UL;',
  '}',
  'static void studio_mb_drop() { studio_mb_len = 0; studio_mb_over = false; }',
  'static void studio_mb_send(uint8_t *f, uint16_t n) {',
  '  const uint16_t c = studio_mb_crc(f, n); f[n] = (uint8_t)(c & 0xFF); f[n + 1] = (uint8_t)(c >> 8);',
  ...(de===undefined?[]:['  digitalWrite('+de+', HIGH);']),
  '  STUDIO_MB_UART.write(f, n + 2);',
  '  STUDIO_MB_UART.flush();',
  ...(de===undefined?[]:['  digitalWrite('+de+', LOW);']),
  '}',
  '// Point value <-> registers: 0 u16, 1 s16, 2 f32 (high word first), 3 bit.',
  'static double studio_mb_decode(uint8_t type, double scale, uint16_t hi, uint16_t lo) {',
  '  if (type == 0) return hi / scale;',
  '  if (type == 1) return (int16_t)hi / scale;',
  '  if (type == 2) { const uint32_t b = ((uint32_t)hi << 16) | lo; float f; memcpy(&f, &b, 4); return isfinite(f) ? f : 0.0; }',
  '  return hi ? 1.0 : 0.0;',
  '}',
  'static void studio_mb_encode(uint8_t type, double scale, double v, uint16_t *hi, uint16_t *lo) {',
  '  v = studio_finite(v);',
  '  if (type == 0) { const double r = round(v * scale); *hi = (uint16_t)(r < 0 ? 0 : r > 65535 ? 65535 : r); *lo = 0; }',
  '  else if (type == 1) { const double r = round(v * scale); *hi = (uint16_t)(int16_t)(r < -32768 ? -32768 : r > 32767 ? 32767 : r); *lo = 0; }',
  '  else if (type == 2) { const float f = (float)v; uint32_t b; memcpy(&b, &f, 4); *hi = (uint16_t)(b >> 16); *lo = (uint16_t)b; }',
  '  else { *hi = v != 0 ? 1 : 0; *lo = 0; }',
  '}',
 ];
 const setup=['  STUDIO_MB_BEGIN();',...(de===undefined?[]:['  pinMode('+de+', OUTPUT);','  digitalWrite('+de+', LOW);'])];
 const idx=(id:string|undefined)=>pts.findIndex(x=>x.id===id);
 let globals:string[],body:(b:Block)=>string;
 if(cfg.mode==='slave'){
  // Registers (holding and input) and bits (coils and discrete inputs) in two arrays; each point owns
  // one or two registers or one bit.
  let nReg=0,nBit=0;
  const map=pts.map(pt=>isBit(pt.table)?{pt,at:nBit++}:{pt,at:(nReg+=pointWords(pt))-pointWords(pt)});
  const cell=(table:ModbusTable)=>map.filter(m=>m.pt.table===table).flatMap(m=>Array.from({length:pointWords(m.pt)},(_,k)=>'    case '+(m.pt.address+k)+': return '+(m.at+k)+';'));
  const finder=(name:string,tables:ModbusTable[])=>['static int16_t '+name+'(uint8_t table, uint16_t a) {','  switch (table) {',
   ...tables.flatMap((t,i)=>['  case '+i+':','   switch (a) {',...cell(t).map(l=>'  '+l),'    default: return -1;','   }']),'  default: return -1;','  }','}'];
  globals=[...common,
   'static uint16_t studio_mb_reg['+Math.max(nReg,1)+'];',
   'static uint8_t studio_mb_bit['+Math.max(nBit,1)+'];',
   'static uint32_t studio_mb_seen = 0;',
   'static bool studio_mb_heard = false;',
   '// table 0 = holding, 1 = input register.',
   ...finder('studio_mb_reg_at',['holding','input']),
   '// table 0 = coil, 1 = discrete input.',
   ...finder('studio_mb_bit_at',['coil','discrete']),
   'static void studio_mb_poll(uint32_t now) {',
   '  if (!studio_mb_frame()) return;',
   '  uint8_t *q = studio_mb_buf; const uint16_t n = studio_mb_len; const bool over = studio_mb_over; studio_mb_drop();',
   '  if (over || n < 4 || studio_mb_crc(q, n - 2) != (uint16_t)(q[n - 2] | (q[n - 1] << 8))) return;',
   '  const uint8_t id = q[0], fc = q[1];',
   '  if (id != '+cfg.address+' && id != 0) return;',
   '  studio_mb_seen = now; studio_mb_heard = true;',
   '  static uint8_t r[256]; uint16_t o = 0; uint8_t ex = 0;',
   '  const uint16_t a = n >= 6 ? (uint16_t)((q[2] << 8) | q[3]) : 0, cnt = n >= 8 ? (uint16_t)((q[4] << 8) | q[5]) : 0;',
   '  r[0] = id; r[1] = fc;',
   '  switch (fc) {',
   '    case 1: case 2: {',
   '      if (n != 8 || cnt < 1 || cnt > 2000) { ex = 3; break; }',
   '      const uint8_t bytes = (uint8_t)((cnt + 7) / 8); r[2] = bytes; memset(r + 3, 0, bytes);',
   '      for (uint16_t i = 0; i < cnt && !ex; i++) { const int16_t k = studio_mb_bit_at(fc == 1 ? 0 : 1, (uint16_t)(a + i)); if (k < 0) ex = 2; else if (studio_mb_bit[k]) r[3 + i / 8] |= (uint8_t)(1 << (i % 8)); }',
   '      o = 3 + bytes; break;',
   '    }',
   '    case 3: case 4: {',
   '      if (n != 8 || cnt < 1 || cnt > 125) { ex = 3; break; }',
   '      r[2] = (uint8_t)(cnt * 2);',
   '      for (uint16_t i = 0; i < cnt && !ex; i++) { const int16_t k = studio_mb_reg_at(fc == 3 ? 0 : 1, (uint16_t)(a + i)); if (k < 0) ex = 2; else { r[3 + 2 * i] = (uint8_t)(studio_mb_reg[k] >> 8); r[4 + 2 * i] = (uint8_t)studio_mb_reg[k]; } }',
   '      o = 3 + 2 * cnt; break;',
   '    }',
   '    case 5: {',
   '      if (n != 8 || (cnt != 0xFF00 && cnt != 0x0000)) { ex = 3; break; }',
   '      const int16_t k = studio_mb_bit_at(0, a); if (k < 0) { ex = 2; break; }',
   '      studio_mb_bit[k] = cnt == 0xFF00; memcpy(r, q, 6); o = 6; break;',
   '    }',
   '    case 6: {',
   '      if (n != 8) { ex = 3; break; }',
   '      const int16_t k = studio_mb_reg_at(0, a); if (k < 0) { ex = 2; break; }',
   '      studio_mb_reg[k] = cnt; memcpy(r, q, 6); o = 6; break;',
   '    }',
   '    case 15: {',
   '      if (n < 10 || cnt < 1 || cnt > 1968 || q[6] != (cnt + 7) / 8 || n != 9 + q[6]) { ex = 3; break; }',
   '      for (uint16_t i = 0; i < cnt; i++) if (studio_mb_bit_at(0, (uint16_t)(a + i)) < 0) { ex = 2; break; }',
   '      if (ex) break;',
   '      for (uint16_t i = 0; i < cnt; i++) studio_mb_bit[studio_mb_bit_at(0, (uint16_t)(a + i))] = (q[7 + i / 8] >> (i % 8)) & 1;',
   '      memcpy(r, q, 6); o = 6; break;',
   '    }',
   '    case 16: {',
   '      if (n < 11 || cnt < 1 || cnt > 123 || q[6] != cnt * 2 || n != 9 + q[6]) { ex = 3; break; }',
   '      for (uint16_t i = 0; i < cnt; i++) if (studio_mb_reg_at(0, (uint16_t)(a + i)) < 0) { ex = 2; break; }',
   '      if (ex) break;',
   '      for (uint16_t i = 0; i < cnt; i++) studio_mb_reg[studio_mb_reg_at(0, (uint16_t)(a + i))] = (uint16_t)((q[7 + 2 * i] << 8) | q[8 + 2 * i]);',
   '      memcpy(r, q, 6); o = 6; break;',
   '    }',
   '    default: ex = 1;',
   '  }',
   '  if (id == 0) return;  // broadcast: no reply',
   '  if (ex) { r[1] = (uint8_t)(fc | 0x80); r[2] = ex; o = 3; }',
   '  studio_mb_send(r, o);',
   '}'];
  const at=(id:string|undefined)=>map[idx(id)];
  body=b=>{
   if(b.kind==='mbOk')return '  bool v_'+b.id+' = studio_mb_heard && (uint32_t)(studio_now - studio_mb_seen) < '+b.interval+'UL;';
   const m=at(b.device),t=typeOf(m.pt);
   const hi=t===TYPE.bit?'studio_mb_bit['+m.at+']':'studio_mb_reg['+m.at+']',lo=t===TYPE.f32?'studio_mb_reg['+(m.at+1)+']':'0';
   if(b.kind==='mbRead')return '  double v_'+b.id+' = studio_mb_decode('+t+', '+scale(m.pt)+', '+hi+', '+lo+');';
   return ['  {','    uint16_t hi, lo;','    studio_mb_encode('+t+', '+scale(m.pt)+', '+arg(b,'a')+', &hi, &lo);',
    '    '+hi+' = '+(t===TYPE.bit?'(uint8_t)hi':'hi')+';',...(t===TYPE.f32?['    '+lo+' = lo;']:[]),'  }'].join('\n');
  };
 }else{
  const written=new Set(blocks.filter(b=>b.kind==='mbWrite').map(b=>b.device));
  const fcRead={holding:3,input:4,coil:1,discrete:2},period=cfg.period??MODBUS_DEFAULT.period,timeout=cfg.timeout??MODBUS_DEFAULT.timeout;
  const rows=pts.map(pt=>{
   const w=written.has(pt.id),t=typeOf(pt);
   const fc=w?(pt.table==='coil'?5:t===TYPE.f32?16:6):fcRead[pt.table];
   return '  {'+pt.slave+', '+fc+', '+pt.address+', '+pointWords(pt)+', '+t+', '+scale(pt)+'},  // '+pt.id+(w?' (write)':'');
  });
  globals=[...common,
   'struct StudioMbPoint { uint8_t slave, fc; uint16_t addr; uint8_t words, type; double scale; };',
   'static const StudioMbPoint studio_mb_pt['+Math.max(pts.length,1)+'] = {',...(pts.length?rows:['  {1, 3, 0, 1, 0, 1.0}']),'};',
   'static const uint8_t studio_mb_n = '+pts.length+';',
   'static double studio_mb_val['+Math.max(pts.length,1)+'];',
   'static uint8_t studio_mb_fail['+Math.max(pts.length,1)+'];',
   'static bool studio_mb_good['+Math.max(pts.length,1)+'];',
   'static bool studio_mb_dirty['+Math.max(pts.length,1)+'];',
   'static uint8_t studio_mb_i = 0, studio_mb_wait = 0;',
   'static uint32_t studio_mb_t = 0, studio_mb_cycle = 0;',
   'static bool studio_mb_started = false;',
   'static void studio_mb_failed(uint8_t i) { if (studio_mb_fail[i] < 255) studio_mb_fail[i]++; if (studio_mb_pt[i].fc == 5 || studio_mb_pt[i].fc == 6 || studio_mb_pt[i].fc == 16) studio_mb_dirty[i] = true; }',
   'static void studio_mb_reply(uint8_t i) {',
   '  const StudioMbPoint &p = studio_mb_pt[i]; const uint8_t *q = studio_mb_buf; const uint16_t n = studio_mb_len;',
   '  const bool ok = !studio_mb_over && n >= 5 && studio_mb_crc(q, n - 2) == (uint16_t)(q[n - 2] | (q[n - 1] << 8)) && q[0] == p.slave && q[1] == p.fc;',
   '  if (!ok) { studio_mb_failed(i); return; }',
   '  if (p.fc == 1 || p.fc == 2) { if (n != 6 || q[2] != 1) { studio_mb_failed(i); return; } studio_mb_val[i] = (q[3] & 1) ? 1.0 : 0.0; }',
   '  else if (p.fc == 3 || p.fc == 4) {',
   '    if (q[2] != p.words * 2 || n != 5 + q[2]) { studio_mb_failed(i); return; }',
   '    studio_mb_val[i] = studio_mb_decode(p.type, p.scale, (uint16_t)((q[3] << 8) | q[4]), p.words == 2 ? (uint16_t)((q[5] << 8) | q[6]) : 0);',
   '  } else if (n != 8) { studio_mb_failed(i); return; }',
   '  studio_mb_fail[i] = 0; studio_mb_good[i] = true;',
   '}',
   'static void studio_mb_poll(uint32_t now) {',
   '  if (studio_mb_wait) {',
   '    if (studio_mb_frame()) {',
   '      // The slave answered: exceptions (function | 0x80) and broken frames count as failures.',
   '      studio_mb_reply(studio_mb_i); studio_mb_drop(); studio_mb_wait = 0; studio_mb_i++;',
   '    } else if ((uint32_t)(now - studio_mb_t) >= '+timeout+'UL) {',
   '      studio_mb_failed(studio_mb_i); studio_mb_drop(); studio_mb_wait = 0; studio_mb_i++;',
   '    }',
   '    return;',
   '  }',
   '  if (studio_mb_i >= studio_mb_n) {',
   '    if (studio_mb_started && (uint32_t)(now - studio_mb_cycle) < '+period+'UL) return;',
   '    studio_mb_started = true; studio_mb_cycle = now; studio_mb_i = 0;',
   '  }',
   '  // Writes go out only when the value changed or the last write failed.',
   '  while (studio_mb_i < studio_mb_n) {',
   '    const uint8_t fc = studio_mb_pt[studio_mb_i].fc;',
   '    if ((fc != 5 && fc != 6 && fc != 16) || studio_mb_dirty[studio_mb_i]) break;',
   '    studio_mb_i++;',
   '  }',
   '  if (studio_mb_i >= studio_mb_n) return;',
   '  const uint8_t i = studio_mb_i; const StudioMbPoint &p = studio_mb_pt[i];',
   '  uint8_t f[16]; uint16_t n = 6;',
   '  f[0] = p.slave; f[1] = p.fc; f[2] = (uint8_t)(p.addr >> 8); f[3] = (uint8_t)p.addr;',
   '  if (p.fc == 5 || p.fc == 6 || p.fc == 16) {',
   '    uint16_t hi, lo; studio_mb_encode(p.type, p.scale, studio_mb_val[i], &hi, &lo);',
   '    if (p.fc == 5) { f[4] = hi ? 0xFF : 0x00; f[5] = 0; }',
   '    else if (p.fc == 6) { f[4] = (uint8_t)(hi >> 8); f[5] = (uint8_t)hi; }',
   '    else { f[4] = 0; f[5] = 2; f[6] = 4; f[7] = (uint8_t)(hi >> 8); f[8] = (uint8_t)hi; f[9] = (uint8_t)(lo >> 8); f[10] = (uint8_t)lo; n = 11; }',
   '    studio_mb_dirty[i] = false;',
   '  } else { f[4] = 0; f[5] = p.words; }',
   '  // Stale bytes from a late answer would corrupt the next reply.',
   '  while (STUDIO_MB_UART.available() > 0) STUDIO_MB_UART.read();',
   '  studio_mb_drop();',
   '  studio_mb_send(f, n);',
   '  studio_mb_t = now; studio_mb_wait = 1;',
   '}'];
  body=b=>{
   const i=idx(b.device);
   if(b.kind==='mbOk')return '  bool v_'+b.id+' = studio_mb_good['+i+'] && studio_mb_fail['+i+'] < 3;';
   if(b.kind==='mbRead')return '  double v_'+b.id+' = studio_mb_val['+i+'];';
   return ['  {','    const double v = studio_finite('+arg(b,'a')+');',
    '    if (v != studio_mb_val['+i+'] || !studio_mb_good['+i+'] && !studio_mb_dirty['+i+'] && studio_mb_fail['+i+'] == 0) { studio_mb_val['+i+'] = v; studio_mb_dirty['+i+'] = true; }','  }'].join('\n');
  };
 }
 return {includes:port.includes,globals,setup,loop:['  studio_mb_poll(studio_now);'],body};
}
