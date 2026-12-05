import type {Block,Project} from './core';
import {uartCpp,UART_FORMATS,type UartFormat} from './uart';

/**
 * Modbus RTU over UART/RS-485 and Modbus TCP over Wi-Fi (ESP32/ESP8266, port 502 by default),
 * implemented in the generated code (no library).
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
 * and discrete inputs. An RTU frame ends after 3.5 characters of silence (1750 µs above 19200 baud);
 * a TCP frame carries an MBAP header (transaction, protocol 0, length, unit id) instead of the CRC.
 * TCP uses the web panel's Wi-Fi connection; the server answers unit ids = address, 0 and 255 and
 * takes two clients. Modbus has no authentication: `readOnly` makes a slave refuse every write.
 */
export type ModbusTable='holding'|'input'|'coil'|'discrete';
export type ModbusType='u16'|'s16'|'f32';
export type ModbusPoint={id:string;table:ModbusTable;address:number;slave?:number;type?:ModbusType;scale?:number};
export type ModbusTransport='rtu'|'tcp';
export type ModbusConfig={mode:'slave'|'master';transport?:ModbusTransport;uart?:{tx:number;rx:number;baud:number;format:UartFormat};de?:number;tcp?:{port:number;host?:string};address?:number;readOnly?:boolean;period?:number;timeout?:number;points:ModbusPoint[]};
export const MODBUS_TCP_PORT=502, MODBUS_TCP_CLIENTS=2;
export const isIPv4=(s:unknown)=>typeof s==='string'&&/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(s)&&s.split('.').every(x=>Number(x)<=255&&String(Number(x))===x);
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
 if(typeof raw!=='object'||raw===null||Array.isArray(raw)||Object.keys(raw).some(k=>!['mode','transport','uart','de','tcp','address','readOnly','period','timeout','points'].includes(k)))throw bad();
 if(c.mode!=='slave'&&c.mode!=='master')throw bad();
 if(c.transport!==undefined&&c.transport!=='rtu'&&c.transport!=='tcp')throw bad();
 if(c.transport==='tcp'){
  const t=c.tcp;
  if(c.uart!==undefined||c.de!==undefined||!t||typeof t!=='object'||Object.keys(t).some(k=>k!=='port'&&k!=='host')||!int(t.port,1,65535))throw bad();
  if(c.mode==='master'?!isIPv4(t.host):t.host!==undefined)throw bad();
 }else{
  const u=c.uart;
  if(c.tcp!==undefined||!u||typeof u!=='object'||!int(u.tx,0,69)||!int(u.rx,0,69)||u.tx===u.rx||!MODBUS_BAUDS.includes(u.baud)||!UART_FORMATS.includes(u.format))throw bad();
  if(c.de!==undefined&&(!int(c.de,0,69)||c.de===u.tx||c.de===u.rx))throw bad();
 }
 if(c.readOnly!==undefined&&(typeof c.readOnly!=='boolean'||c.mode!=='slave'))throw bad();
 if(c.mode==='slave'&&!int(c.address,1,247))throw bad();
 if(c.period!==undefined&&!int(c.period,20,60000))throw bad();
 if(c.timeout!==undefined&&!int(c.timeout,20,5000))throw bad();
 if(!Array.isArray(c.points)||c.points.length>MODBUS_MAX_POINTS)throw bad();
 const ids=new Set<string>();
 for(const pt of c.points){
  if(!pt||typeof pt!=='object'||typeof pt.id!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,15}$/.test(pt.id)||ids.has(pt.id))throw bad();
  ids.add(pt.id);
  if(!['holding','input','coil','discrete'].includes(pt.table)||!int(pt.address,0,65535))throw bad();
  if(c.mode==='master'?!int(pt.slave,c.transport==='tcp'?0:1,c.transport==='tcp'?255:247):pt.slave!==undefined)throw bad();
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

export const modbusPins=(p:Project):{pin:number;role:'tx'|'rx'|'de'}[]=>p.modbus?.uart&&p.modbus.transport!=='tcp'?[{pin:p.modbus.uart.tx,role:'tx' as const},{pin:p.modbus.uart.rx,role:'rx' as const},...(p.modbus.de===undefined?[]:[{pin:p.modbus.de,role:'de' as const}])]:[];


const TYPE={u16:0,s16:1,f32:2,bit:3};
const ipBytes=(ip:string)=>ip.split('.').join(', ');
/** Firmware: includes, globals, setup, the poll at the start of loop() and block bodies. */
export function modbusFirmware(cfg:ModbusConfig,blocks:Block[],arg:(b:Block,port:string)=>string){
 const tcp=cfg.transport==='tcp';
 const pts=cfg.points,typeOf=(pt:ModbusPoint)=>isBit(pt.table)?TYPE.bit:TYPE[pt.type!];
 const scale=(pt:ModbusPoint)=>(pt.scale??1)+'.0';
 const idx=(id:string|undefined)=>pts.findIndex(x=>x.id===id);
 const values=[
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
  'static uint8_t studio_mb_buf[264];',
  'static uint16_t studio_mb_len = 0;',
  'static bool studio_mb_over = false;',
  'static void studio_mb_drop() { studio_mb_len = 0; studio_mb_over = false; }',
 ];
 let includes:string[],transport:string[],setup:string[];
 if(tcp){
  const {port,host}=cfg.tcp!;
  includes=['#if defined(ESP32)','#include <WiFi.h>','#else','#include <ESP8266WiFi.h>','#endif'];
  transport=['// Modbus TCP '+cfg.mode+(host?' → '+host+':'+port:' on port '+port)+' over the web panel\'s Wi-Fi.'];
  setup=cfg.mode==='slave'?['  studio_mbt_server.begin();']:[];
 }else{
  const {tx,rx,baud,format}=cfg.uart!,de=cfg.de,t35=modbusSilence(baud);
  const port=uartCpp('STUDIO_MB','studio_mb_uart',tx,rx,baud,format);
  includes=port.includes;
  transport=[
   '// Modbus RTU '+cfg.mode+': TX GPIO '+tx+', RX GPIO '+rx+(de===undefined?'':', RS-485 DE GPIO '+de)+', '+baud+' baud '+format+'.',
   ...port.globals,
   'static uint16_t studio_mb_crc(const uint8_t *d, uint16_t n) { uint16_t c = 0xFFFF; while (n--) { c ^= *d++; for (uint8_t i = 0; i < 8; i++) c = (c & 1) ? (uint16_t)((c >> 1) ^ 0xA001) : (uint16_t)(c >> 1); } return c; }',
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
   '// A received frame with a valid CRC, without the CRC: true and the length in *n.',
   'static bool studio_mb_rtu_ok(uint16_t *n) {',
   '  const uint16_t len = studio_mb_len;',
   '  if (studio_mb_over || len < 4 || studio_mb_crc(studio_mb_buf, len - 2) != (uint16_t)(studio_mb_buf[len - 2] | (studio_mb_buf[len - 1] << 8))) return false;',
   '  *n = len - 2; return true;',
   '}',
   'static void studio_mb_send(uint8_t *f, uint16_t n) {',
   '  const uint16_t c = studio_mb_crc(f, n); f[n] = (uint8_t)(c & 0xFF); f[n + 1] = (uint8_t)(c >> 8);',
   ...(de===undefined?[]:['  digitalWrite('+de+', HIGH);']),
   '  STUDIO_MB_UART.write(f, n + 2);',
   '  STUDIO_MB_UART.flush();',
   ...(de===undefined?[]:['  digitalWrite('+de+', LOW);']),
   '}'];
  setup=['  STUDIO_MB_BEGIN();',...(de===undefined?[]:['  pinMode('+de+', OUTPUT);','  digitalWrite('+de+', LOW);'])];
 }
 let globals:string[],body:(b:Block)=>string;
 if(cfg.mode==='slave'){
  // Registers (holding and input) and bits (coils and discrete inputs) in two arrays; each point owns
  // one or two registers or one bit.
  let nReg=0,nBit=0;
  const map=pts.map(pt=>isBit(pt.table)?{pt,at:nBit++}:{pt,at:(nReg+=pointWords(pt))-pointWords(pt)});
  const cell=(table:ModbusTable)=>map.filter(m=>m.pt.table===table).flatMap(m=>Array.from({length:pointWords(m.pt)},(_,k)=>'    case '+(m.pt.address+k)+': return '+(m.at+k)+';'));
  const finder=(name:string,tables:ModbusTable[])=>['static int16_t '+name+'(uint8_t table, uint16_t a) {','  switch (table) {',
   ...tables.flatMap((t,i)=>['  case '+i+':','   switch (a) {',...cell(t).map(l=>'  '+l),'    default: return -1;','   }']),'  default: return -1;','  }','}'];
  const writes=cfg.readOnly?'false':'true';
  const server=tcp?[
   '#if defined(ESP32)',
   'static WiFiServer studio_mbt_server('+cfg.tcp!.port+', '+MODBUS_TCP_CLIENTS+');',
   '#else',
   'static WiFiServer studio_mbt_server('+cfg.tcp!.port+');',
   '#endif',
   'static WiFiClient studio_mbt_c['+MODBUS_TCP_CLIENTS+'];',
   'static uint8_t studio_mbt_b['+MODBUS_TCP_CLIENTS+'][264];',
   'static uint16_t studio_mbt_n['+MODBUS_TCP_CLIENTS+'];',
   'static void studio_mb_poll(uint32_t now) {',
   '#if defined(ESP32) && (!defined(ESP_ARDUINO_VERSION_MAJOR) || ESP_ARDUINO_VERSION_MAJOR < 3)',
   '  WiFiClient fresh = studio_mbt_server.available();',
   '#else',
   '  WiFiClient fresh = studio_mbt_server.accept();',
   '#endif',
   '  if (fresh) {',
   '    // A new client takes a free slot, or the first one when both are busy.',
   '    uint8_t slot = 0;',
   '    for (uint8_t i = 0; i < '+MODBUS_TCP_CLIENTS+'; i++) if (!studio_mbt_c[i].connected()) { slot = i; break; }',
   '    studio_mbt_c[slot].stop(); studio_mbt_c[slot] = fresh; studio_mbt_c[slot].setNoDelay(true); studio_mbt_n[slot] = 0;',
   '  }',
   '  for (uint8_t i = 0; i < '+MODBUS_TCP_CLIENTS+'; i++) {',
   '    WiFiClient &c = studio_mbt_c[i]; uint8_t *b = studio_mbt_b[i]; uint16_t &n = studio_mbt_n[i];',
   '    if (!c.connected()) { n = 0; continue; }',
   '    while (n < sizeof studio_mbt_b[0] && c.available() > 0) { const int v = c.read(); if (v < 0) break; b[n++] = (uint8_t)v; }',
   '    if (n < 7) continue;',
   '    const uint16_t len = (uint16_t)((b[4] << 8) | b[5]);',
   '    // MBAP: transaction (2), protocol 0 (2), length (2) of unit id + PDU.',
   '    if (b[2] || b[3] || len < 2 || len > 254) { c.stop(); n = 0; continue; }',
   '    if (n < 6 + len) continue;',
   '    const uint8_t unit = b[6];',
   '    if (unit == '+cfg.address+' || unit == 0 || unit == 255) {',
   '      static uint8_t r[264];',
   '      const uint16_t o = studio_mb_process(b + 6, len, r + 6, now);',
   '      if (o) { r[0] = b[0]; r[1] = b[1]; r[2] = 0; r[3] = 0; r[4] = (uint8_t)(o >> 8); r[5] = (uint8_t)o; c.write(r, 6 + o); }',
   '    }',
   '    n -= 6 + len; if (n) memmove(b, b + 6 + len, n);',
   '  }',
   '}']:[
   'static void studio_mb_poll(uint32_t now) {',
   '  if (!studio_mb_frame()) return;',
   '  uint16_t n = 0; const bool ok = studio_mb_rtu_ok(&n);',
   '  if (ok && (studio_mb_buf[0] == '+cfg.address+' || studio_mb_buf[0] == 0)) {',
   '    static uint8_t r[264];',
   '    const uint16_t o = studio_mb_process(studio_mb_buf, n, r, now);',
   '    if (studio_mb_buf[0] != 0 && o) studio_mb_send(r, o);  // broadcast: no reply',
   '  }',
   '  studio_mb_drop();',
   '}'];
  globals=[...values,...transport,
   'static uint16_t studio_mb_reg['+Math.max(nReg,1)+'];',
   'static uint8_t studio_mb_bit['+Math.max(nBit,1)+'];',
   'static uint32_t studio_mb_seen = 0;',
   'static bool studio_mb_heard = false;',
   '// table 0 = holding, 1 = input register.',
   ...finder('studio_mb_reg_at',['holding','input']),
   '// table 0 = coil, 1 = discrete input.',
   ...finder('studio_mb_bit_at',['coil','discrete']),
   '// q: unit id, function, data (n bytes, no CRC/MBAP). Writes the reply into r (unit id first) and',
   '// returns its length; 0 means no reply.',
   'static uint16_t studio_mb_process(const uint8_t *q, uint16_t n, uint8_t *r, uint32_t now) {',
   '  if (n < 2) return 0;',
   '  const uint8_t fc = q[1]; uint16_t o = 0; uint8_t ex = 0;',
   '  studio_mb_seen = now; studio_mb_heard = true;',
   '  const uint16_t a = n >= 4 ? (uint16_t)((q[2] << 8) | q[3]) : 0, cnt = n >= 6 ? (uint16_t)((q[4] << 8) | q[5]) : 0;',
   '  const bool writes = '+writes+';'+(cfg.readOnly?'  // read-only: every write is refused':''),
   '  r[0] = q[0]; r[1] = fc;',
   '  switch (fc) {',
   '    case 1: case 2: {',
   '      if (n != 6 || cnt < 1 || cnt > 2000) { ex = 3; break; }',
   '      const uint8_t bytes = (uint8_t)((cnt + 7) / 8); r[2] = bytes; memset(r + 3, 0, bytes);',
   '      for (uint16_t i = 0; i < cnt && !ex; i++) { const int16_t k = studio_mb_bit_at(fc == 1 ? 0 : 1, (uint16_t)(a + i)); if (k < 0) ex = 2; else if (studio_mb_bit[k]) r[3 + i / 8] |= (uint8_t)(1 << (i % 8)); }',
   '      o = 3 + bytes; break;',
   '    }',
   '    case 3: case 4: {',
   '      if (n != 6 || cnt < 1 || cnt > 125) { ex = 3; break; }',
   '      r[2] = (uint8_t)(cnt * 2);',
   '      for (uint16_t i = 0; i < cnt && !ex; i++) { const int16_t k = studio_mb_reg_at(fc == 3 ? 0 : 1, (uint16_t)(a + i)); if (k < 0) ex = 2; else { r[3 + 2 * i] = (uint8_t)(studio_mb_reg[k] >> 8); r[4 + 2 * i] = (uint8_t)studio_mb_reg[k]; } }',
   '      o = 3 + 2 * cnt; break;',
   '    }',
   '    case 5: {',
   '      if (!writes) { ex = 1; break; }',
   '      if (n != 6 || (cnt != 0xFF00 && cnt != 0x0000)) { ex = 3; break; }',
   '      const int16_t k = studio_mb_bit_at(0, a); if (k < 0) { ex = 2; break; }',
   '      studio_mb_bit[k] = cnt == 0xFF00; memcpy(r, q, 6); o = 6; break;',
   '    }',
   '    case 6: {',
   '      if (!writes) { ex = 1; break; }',
   '      if (n != 6) { ex = 3; break; }',
   '      const int16_t k = studio_mb_reg_at(0, a); if (k < 0) { ex = 2; break; }',
   '      studio_mb_reg[k] = cnt; memcpy(r, q, 6); o = 6; break;',
   '    }',
   '    case 15: {',
   '      if (!writes) { ex = 1; break; }',
   '      if (n < 8 || cnt < 1 || cnt > 1968 || q[6] != (cnt + 7) / 8 || n != 7 + q[6]) { ex = 3; break; }',
   '      for (uint16_t i = 0; i < cnt; i++) if (studio_mb_bit_at(0, (uint16_t)(a + i)) < 0) { ex = 2; break; }',
   '      if (ex) break;',
   '      for (uint16_t i = 0; i < cnt; i++) studio_mb_bit[studio_mb_bit_at(0, (uint16_t)(a + i))] = (q[7 + i / 8] >> (i % 8)) & 1;',
   '      memcpy(r, q, 6); o = 6; break;',
   '    }',
   '    case 16: {',
   '      if (!writes) { ex = 1; break; }',
   '      if (n < 9 || cnt < 1 || cnt > 123 || q[6] != cnt * 2 || n != 7 + q[6]) { ex = 3; break; }',
   '      for (uint16_t i = 0; i < cnt; i++) if (studio_mb_reg_at(0, (uint16_t)(a + i)) < 0) { ex = 2; break; }',
   '      if (ex) break;',
   '      for (uint16_t i = 0; i < cnt; i++) studio_mb_reg[studio_mb_reg_at(0, (uint16_t)(a + i))] = (uint16_t)((q[7 + 2 * i] << 8) | q[8 + 2 * i]);',
   '      memcpy(r, q, 6); o = 6; break;',
   '    }',
   '    default: ex = 1;',
   '  }',
   '  if (ex) { r[1] = (uint8_t)(fc | 0x80); r[2] = ex; o = 3; }',
   '  return o;',
   '}',
   ...server];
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
  const link=tcp?[
   'static WiFiClient studio_mbt;',
   'static uint16_t studio_mbt_tid = 0;',
   'static uint32_t studio_mbt_try = 0;',
   'static bool studio_mbt_tried = false;',
   '// Connects at most once a second; a failed connection fails the request.',
   'static bool studio_mbt_link(uint32_t now) {',
   '  if (studio_mbt.connected()) return true;',
   '  if (studio_mbt_tried && (uint32_t)(now - studio_mbt_try) < 1000UL) return false;',
   '  studio_mbt_tried = true; studio_mbt_try = now; studio_mbt.stop();',
   '  const IPAddress host('+ipBytes(cfg.tcp!.host!)+');',
   '#if defined(ESP32)',
   '  if (!studio_mbt.connect(host, '+cfg.tcp!.port+', '+timeout+')) return false;',
   '#else',
   '  studio_mbt.setTimeout('+timeout+');',
   '  if (!studio_mbt.connect(host, '+cfg.tcp!.port+')) return false;',
   '#endif',
   '  studio_mbt.setNoDelay(true);',
   '  return true;',
   '}',
   'static void studio_mb_tx(uint8_t *f, uint16_t n) {',
   '  uint8_t h[7 + 16]; studio_mbt_tid++;',
   '  h[0] = (uint8_t)(studio_mbt_tid >> 8); h[1] = (uint8_t)studio_mbt_tid; h[2] = 0; h[3] = 0; h[4] = (uint8_t)(n >> 8); h[5] = (uint8_t)n;',
   '  memcpy(h + 6, f, n); studio_mbt.write(h, 6 + n);',
   '}',
   '// A complete answer with this transaction id: true, the reply (unit id first) at studio_mb_buf + 6.',
   'static bool studio_mb_rx(uint16_t *n) {',
   '  while (studio_mb_len < sizeof studio_mb_buf && studio_mbt.available() > 0) { const int v = studio_mbt.read(); if (v < 0) break; studio_mb_buf[studio_mb_len++] = (uint8_t)v; }',
   '  if (studio_mb_len < 7) return false;',
   '  const uint16_t len = (uint16_t)((studio_mb_buf[4] << 8) | studio_mb_buf[5]);',
   '  if (studio_mb_len < 6 + len && len <= 254) return false;',
   '  const bool ok = len >= 2 && len <= 254 && studio_mb_buf[2] == 0 && studio_mb_buf[3] == 0 && (uint16_t)((studio_mb_buf[0] << 8) | studio_mb_buf[1]) == studio_mbt_tid;',
   '  *n = ok ? len : 0;',
   '  return true;',
   '}',
   'static const uint8_t studio_mb_at = 6;',
   'static void studio_mb_flush() { while (studio_mbt.available() > 0) studio_mbt.read(); }',
  ]:[
   'static bool studio_mbt_link(uint32_t) { return true; }',
   'static void studio_mb_tx(uint8_t *f, uint16_t n) { studio_mb_send(f, n); }',
   'static bool studio_mb_rx(uint16_t *n) { if (!studio_mb_frame()) return false; if (!studio_mb_rtu_ok(n)) *n = 0; return true; }',
   'static const uint8_t studio_mb_at = 0;',
   '// Stale bytes from a late answer would corrupt the next reply.',
   'static void studio_mb_flush() { while (STUDIO_MB_UART.available() > 0) STUDIO_MB_UART.read(); }',
  ];
  globals=[...values,...transport,...link,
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
   '// q: the reply without CRC/MBAP (unit id, function, data), n bytes; n = 0 for a broken frame.',
   'static void studio_mb_reply(uint8_t i, const uint8_t *q, uint16_t n) {',
   '  const StudioMbPoint &p = studio_mb_pt[i];',
   '  if (n < 3 || q[0] != p.slave || q[1] != p.fc) { studio_mb_failed(i); return; }',
   '  if (p.fc == 1 || p.fc == 2) { if (n != 4 || q[2] != 1) { studio_mb_failed(i); return; } studio_mb_val[i] = (q[3] & 1) ? 1.0 : 0.0; }',
   '  else if (p.fc == 3 || p.fc == 4) {',
   '    if (q[2] != p.words * 2 || n != 3 + q[2]) { studio_mb_failed(i); return; }',
   '    studio_mb_val[i] = studio_mb_decode(p.type, p.scale, (uint16_t)((q[3] << 8) | q[4]), p.words == 2 ? (uint16_t)((q[5] << 8) | q[6]) : 0);',
   '  } else if (n != 6) { studio_mb_failed(i); return; }',
   '  studio_mb_fail[i] = 0; studio_mb_good[i] = true;',
   '}',
   'static void studio_mb_poll(uint32_t now) {',
   '  if (studio_mb_wait) {',
   '    uint16_t n = 0;',
   '    if (studio_mb_rx(&n)) {',
   '      // The slave answered: exceptions (function | 0x80) and broken frames count as failures.',
   '      studio_mb_reply(studio_mb_i, studio_mb_buf + studio_mb_at, n); studio_mb_drop(); studio_mb_wait = 0; studio_mb_i++;',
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
   '  if (!studio_mbt_link(now)) { studio_mb_failed(i); studio_mb_i++; return; }',
   '  uint8_t f[16]; uint16_t n = 6;',
   '  f[0] = p.slave; f[1] = p.fc; f[2] = (uint8_t)(p.addr >> 8); f[3] = (uint8_t)p.addr;',
   '  if (p.fc == 5 || p.fc == 6 || p.fc == 16) {',
   '    uint16_t hi, lo; studio_mb_encode(p.type, p.scale, studio_mb_val[i], &hi, &lo);',
   '    if (p.fc == 5) { f[4] = hi ? 0xFF : 0x00; f[5] = 0; }',
   '    else if (p.fc == 6) { f[4] = (uint8_t)(hi >> 8); f[5] = (uint8_t)hi; }',
   '    else { f[4] = 0; f[5] = 2; f[6] = 4; f[7] = (uint8_t)(hi >> 8); f[8] = (uint8_t)hi; f[9] = (uint8_t)(lo >> 8); f[10] = (uint8_t)lo; n = 11; }',
   '    studio_mb_dirty[i] = false;',
   '  } else { f[4] = 0; f[5] = p.words; }',
   '  studio_mb_flush();',
   '  studio_mb_drop();',
   '  studio_mb_tx(f, n);',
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
 return {includes,globals,setup,loop:['  studio_mb_poll(studio_now);'],body};
}
