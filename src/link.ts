import type {Block,Project} from './core';
import {crc8} from './debugProtocol';

/**
 * Link between microcontrollers: numbered channels (0–31) that carry a number from a «ЗВ'ЯЗОК ◂»
 * block on one board to «▸ ЗВ'ЯЗОК» blocks on the others, over ESP-NOW (ESP32/ESP8266, broadcast,
 * no router) or UART (any board but ATtiny85/LGT8F328P; TX of one board to RX of the other).
 *
 * Frame (9 bytes, both transports): A5 5A · network · channel · value (float32 LE) · CRC-8 (poly 0x07,
 * over network…value). Boards with a different network number ignore each other's frames.
 * A sender transmits when the value changes (at most every LINK_MIN_GAP ms) and repeats it every
 * period, so a receiver that starts late or misses a frame catches up. Frames are not encrypted.
 */
export type LinkTransport='espnow'|'uart';
export const LINK_BAUDS=[9600,19200,38400,57600,115200] as const;
export type LinkBaud=typeof LINK_BAUDS[number];
export type LinkConfig={transport:LinkTransport;network:number;wifiChannel?:number;uart?:{tx:number;rx:number;baud:LinkBaud}};
export const LINK_KINDS=['linkSend','linkRecv','linkAlive'] as const;
export type LinkKind=typeof LINK_KINDS[number];
export const isLinkKind=(k:string):k is LinkKind=>(LINK_KINDS as readonly string[]).includes(k);
export const LINK_CHANNELS=32, LINK_MIN_GAP=50, LINK_FRAME=9;
export const LINK_DEFAULT={send:1000,alive:3000};
export const linkLabels:Record<LinkKind,string>={linkSend:'ЗВ\'ЯЗОК ◂ NUM',linkRecv:'ЗВ\'ЯЗОК ▸ NUM',linkAlive:'ЗВ\'ЯЗОК ▸ Є'};

export const defaultLink=():LinkConfig=>({transport:'espnow',network:1,wifiChannel:1});

/** Board-independent checks of the link settings in a project file. */
export function validateLinkConfig(raw:unknown):LinkConfig|undefined{
 if(raw===undefined)return undefined;
 const c=raw as LinkConfig;
 const int=(v:unknown,lo:number,hi:number)=>Number.isInteger(v)&&(v as number)>=lo&&(v as number)<=hi;
 if(typeof raw!=='object'||raw===null||Array.isArray(raw)||!['espnow','uart'].includes(c.transport)||!int(c.network,0,255)||Object.keys(raw).some(k=>!['transport','network','wifiChannel','uart'].includes(k)))throw Error('Invalid link settings');
 if(c.transport==='espnow'&&!int(c.wifiChannel,1,13))throw Error('Invalid link settings');
 if(c.transport==='uart'){
  const u=c.uart;
  if(!u||typeof u!=='object'||!int(u.tx,0,69)||!int(u.rx,0,69)||u.tx===u.rx||!(LINK_BAUDS as readonly number[]).includes(u.baud))throw Error('Invalid link settings');
 }
 return c;
}

/** Checks link blocks against the settings: channels, one sender per channel, periods. */
export function validateLinkBlocks(p:Project):LinkConfig|undefined{
 const cfg=validateLinkConfig(p.link);
 const blocks=p.blocks.filter(b=>isLinkKind(b.kind));
 if(!blocks.length)return cfg;
 if(!cfg)throw Error('Link blocks need link settings');
 const senders=new Set<number>();
 for(const b of blocks){
  if(!Number.isInteger(b.number)||b.number!<0||b.number!>=LINK_CHANNELS)throw Error('Invalid link channel: '+b.id);
  if(b.kind==='linkSend'){
   if(senders.has(b.number!))throw Error('Link channel has more than one sender: '+b.id);
   senders.add(b.number!);
   if(!Number.isInteger(b.interval)||b.interval!<100||b.interval!>60000)throw Error('Invalid link period: '+b.id);
  }
  if(b.kind==='linkAlive'&&(!Number.isInteger(b.interval)||b.interval!<100||b.interval!>600000))throw Error('Invalid link timeout: '+b.id);
 }
 return cfg;
}

/** Pins the link occupies (UART only). */
export const linkPins=(p:Project):{pin:number;role:'tx'|'rx'}[]=>p.link?.transport==='uart'&&p.link.uart?[{pin:p.link.uart.tx,role:'tx'},{pin:p.link.uart.rx,role:'rx'}]:[];

/** Hardware UART a pin pair maps to on the RP2040/RP2350 (Serial1 = UART0, Serial2 = UART1). */
export function rpUart(tx:number,rx:number):1|2|null{
 if([0,12,16,28].includes(tx)&&[1,13,17,29].includes(rx))return 1;
 if([4,8,20,24].includes(tx)&&[5,9,21,25].includes(rx))return 2;
 return null;
}
/** ATmega2560 hardware serial port for a pin pair (TX, RX). */
export function megaUart(tx:number,rx:number):1|2|3|null{
 return tx===18&&rx===19?1:tx===16&&rx===17?2:tx===14&&rx===15?3:null;
}

/** One frame as sent on the wire. */
export function linkFrame(network:number,channel:number,value:number):Uint8Array{
 const f=new Uint8Array(LINK_FRAME);
 f[0]=0xA5;f[1]=0x5A;f[2]=network&255;f[3]=channel&255;
 new DataView(f.buffer).setFloat32(4,value,true);
 f[8]=crc8(f,2,8);
 return f;
}
/** Reference receiver (same rules as the firmware): returns the valid frames in a byte stream. */
export function parseLinkStream(bytes:ArrayLike<number>,network:number):{channel:number;value:number}[]{
 const out:{channel:number;value:number}[]=[],buf:number[]=[];
 for(let i=0;i<bytes.length;i++){
  const c=bytes[i]&255;
  if(buf.length===0&&c!==0xA5)continue;
  if(buf.length===1&&c!==0x5A){buf.length=0;if(c===0xA5)buf.push(c);continue;}
  buf.push(c);
  if(buf.length===LINK_FRAME){
   const f=Uint8Array.from(buf);buf.length=0;
   const v=new DataView(f.buffer).getFloat32(4,true);
   if(f[2]===network&&crc8(f,2,8)===f[8]&&Number.isFinite(v))out.push({channel:f[3],value:v});
  }
 }
 return out;
}

/** Firmware for the link: includes, globals, setup, the poll at the start of loop() and block bodies. */
export function linkFirmware(cfg:LinkConfig,blocks:Block[],arg:(b:Block,port:string)=>string){
 const net=cfg.network;
 const rx=[...new Set(blocks.filter(b=>b.kind==='linkRecv'||b.kind==='linkAlive').map(b=>b.number!))].sort((a,b)=>a-b);
 const frame=[
  'static uint8_t studio_link_crc(const uint8_t *d, uint8_t n) { uint8_t c = 0; while (n--) { c ^= *d++; for (uint8_t i = 0; i < 8; i++) c = (c & 0x80) ? (uint8_t)((c << 1) ^ 0x07) : (uint8_t)(c << 1); } return c; }',
  ...rx.map(ch=>'static float lrv_'+ch+' = 0; static uint32_t lrt_'+ch+' = 0; static bool lrs_'+ch+' = false;'),
  '// f: network, channel, float32 value.',
  'static void studio_link_frame(const uint8_t *f, uint32_t now) {',
  '  float v; memcpy(&v, f + 2, 4);',
  '  if (!isfinite(v)) return;',
  '  switch (f[1]) {',
  ...rx.map(ch=>'    case '+ch+': lrv_'+ch+' = v; lrt_'+ch+' = now; lrs_'+ch+' = true; break;'),
  '    default: (void)now; break;',
  '  }',
  '}',
  'static void studio_link_fill(uint8_t *f, uint8_t ch, float v) { f[0] = 0xA5; f[1] = 0x5A; f[2] = '+net+'; f[3] = ch; memcpy(f + 4, &v, 4); f[8] = studio_link_crc(f + 2, 6); }',
 ];
 let includes:string[]=[],globals:string[],setup:string[];
 if(cfg.transport==='espnow'){
  const ch=cfg.wifiChannel!;
  includes=['#if defined(ARDUINO_ARCH_ESP32)','#include <WiFi.h>','#include <esp_now.h>','#include <esp_wifi.h>','#elif defined(ESP8266)','#include <ESP8266WiFi.h>','#include <espnow.h>','extern "C" {','#include <user_interface.h>','}','#else','#error "ESP-NOW link needs an ESP32 or ESP8266 board"','#endif'];
  globals=[...frame,
   'static const uint8_t studio_link_bcast[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};',
   'static bool studio_link_ready = false;',
   '// Frames arrive in the Wi-Fi task; a small queue hands them to loop().',
   'static uint8_t studio_link_q[8][6];',
   'static volatile uint8_t studio_link_qh = 0, studio_link_qt = 0;',
   '#if defined(ARDUINO_ARCH_ESP32)',
   'static portMUX_TYPE studio_link_mux = portMUX_INITIALIZER_UNLOCKED;',
   '#define STUDIO_LINK_LOCK() portENTER_CRITICAL(&studio_link_mux)',
   '#define STUDIO_LINK_UNLOCK() portEXIT_CRITICAL(&studio_link_mux)',
   '#else',
   '#define STUDIO_LINK_LOCK() do {} while (0)',
   '#define STUDIO_LINK_UNLOCK() do {} while (0)',
   '#endif',
   'static void studio_link_push(const uint8_t *d, int len) {',
   '  if (len != 9 || d[0] != 0xA5 || d[1] != 0x5A || d[2] != '+net+' || studio_link_crc(d + 2, 6) != d[8]) return;',
   '  STUDIO_LINK_LOCK();',
   '  const uint8_t next = (uint8_t)((studio_link_qh + 1) & 7);',
   '  if (next != studio_link_qt) { memcpy(studio_link_q[studio_link_qh], d + 2, 6); studio_link_qh = next; }',
   '  STUDIO_LINK_UNLOCK();',
   '}',
   '#if defined(ARDUINO_ARCH_ESP32) && defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3',
   'static void studio_link_rx(const esp_now_recv_info_t *, const uint8_t *d, int len) { studio_link_push(d, len); }',
   '#elif defined(ARDUINO_ARCH_ESP32)',
   'static void studio_link_rx(const uint8_t *, const uint8_t *d, int len) { studio_link_push(d, len); }',
   '#else',
   'static void studio_link_rx(uint8_t *, uint8_t *d, uint8_t len) { studio_link_push(d, len); }',
   '#endif',
   'static void studio_link_poll(uint32_t now) {',
   '  for (;;) {',
   '    uint8_t f[6];',
   '    STUDIO_LINK_LOCK();',
   '    if (studio_link_qt == studio_link_qh) { STUDIO_LINK_UNLOCK(); return; }',
   '    memcpy(f, studio_link_q[studio_link_qt], 6); studio_link_qt = (uint8_t)((studio_link_qt + 1) & 7);',
   '    STUDIO_LINK_UNLOCK();',
   '    studio_link_frame(f, now);',
   '  }',
   '}',
   'static void studio_link_send(uint8_t ch, float v) {',
   '  if (!studio_link_ready) return;',
   '  uint8_t f[9]; studio_link_fill(f, ch, v);',
   '#if defined(ARDUINO_ARCH_ESP32)',
   '  esp_now_send(studio_link_bcast, f, sizeof f);',
   '#else',
   '  esp_now_send((uint8_t *)studio_link_bcast, f, sizeof f);',
   '#endif',
   '}'];
  setup=['  // ESP-NOW: station mode without a router, fixed Wi-Fi channel '+ch+', broadcast peer.',
   '  WiFi.mode(WIFI_STA);','  WiFi.disconnect();',
   '#if defined(ARDUINO_ARCH_ESP32)',
   '  esp_wifi_set_channel('+ch+', WIFI_SECOND_CHAN_NONE);',
   '  if (esp_now_init() == ESP_OK) {',
   '    esp_now_register_recv_cb(studio_link_rx);',
   '    esp_now_peer_info_t peer = {};',
   '    memcpy(peer.peer_addr, studio_link_bcast, 6);',
   '    peer.channel = 0; peer.encrypt = false;',
   '    studio_link_ready = esp_now_add_peer(&peer) == ESP_OK;',
   '  }',
   '#else',
   '  wifi_set_channel('+ch+');',
   '  if (esp_now_init() == 0) {',
   '    esp_now_set_self_role(ESP_NOW_ROLE_COMBO);',
   '    esp_now_register_recv_cb(studio_link_rx);',
   '    studio_link_ready = esp_now_add_peer((uint8_t *)studio_link_bcast, ESP_NOW_ROLE_COMBO, '+ch+', NULL, 0) == 0;',
   '  }',
   '#endif'];
 }else{
  const {tx,rx:rxPin,baud}=cfg.uart!;
  const rp=rpUart(tx,rxPin)??1,mega=megaUart(tx,rxPin)??1;
  includes=['#if !defined(ARDUINO_ARCH_ESP32) && !defined(ARDUINO_ARCH_RP2040) && !defined(__AVR_ATmega2560__)','#include <SoftwareSerial.h>','#endif'];
  globals=[
   '// UART link: TX GPIO '+tx+', RX GPIO '+rxPin+', '+baud+' baud.',
   '#if defined(ARDUINO_ARCH_ESP32)',
   '#define STUDIO_LINK_UART Serial1',
   '#define STUDIO_LINK_BEGIN() Serial1.begin('+baud+', SERIAL_8N1, '+rxPin+', '+tx+')',
   '#elif defined(ARDUINO_ARCH_RP2040)',
   '#define STUDIO_LINK_UART Serial'+rp,
   '#define STUDIO_LINK_BEGIN() do { Serial'+rp+'.setTX('+tx+'); Serial'+rp+'.setRX('+rxPin+'); Serial'+rp+'.begin('+baud+'); } while (0)',
   '#elif defined(__AVR_ATmega2560__)',
   '#define STUDIO_LINK_UART Serial'+mega,
   '#define STUDIO_LINK_BEGIN() Serial'+mega+'.begin('+baud+')',
   '#else',
   'static SoftwareSerial studio_link_uart('+rxPin+', '+tx+');',
   '#define STUDIO_LINK_UART studio_link_uart',
   '#define STUDIO_LINK_BEGIN() studio_link_uart.begin('+baud+')',
   '#endif',
   ...frame,
   'static uint8_t studio_link_buf[9];',
   'static uint8_t studio_link_len = 0;',
   'static void studio_link_poll(uint32_t now) {',
   '  for (uint8_t budget = 64; budget > 0 && STUDIO_LINK_UART.available() > 0; budget--) {',
   '    const uint8_t c = (uint8_t)STUDIO_LINK_UART.read();',
   '    if (studio_link_len == 0 && c != 0xA5) continue;',
   '    if (studio_link_len == 1 && c != 0x5A) { studio_link_len = 0; if (c == 0xA5) studio_link_buf[studio_link_len++] = c; continue; }',
   '    studio_link_buf[studio_link_len++] = c;',
   '    if (studio_link_len == 9) {',
   '      studio_link_len = 0;',
   '      if (studio_link_buf[2] == '+net+' && studio_link_crc(studio_link_buf + 2, 6) == studio_link_buf[8]) studio_link_frame(studio_link_buf + 2, now);',
   '    }',
   '  }',
   '}',
   'static void studio_link_send(uint8_t ch, float v) { uint8_t f[9]; studio_link_fill(f, ch, v); STUDIO_LINK_UART.write(f, sizeof f); }'];
  setup=['  STUDIO_LINK_BEGIN();'];
 }
 for(const b of blocks)if(b.kind==='linkSend')globals.push('static bool ls_s_'+b.id+' = false; static uint32_t ls_t_'+b.id+' = 0, ls_b_'+b.id+' = 0;');
 const body=(b:Block):string=>{
  const ch=b.number!;
  switch(b.kind){
   case 'linkSend':return ['  {',
    '    const float v = (float)studio_finite('+arg(b,'a')+'); uint32_t bits; memcpy(&bits, &v, 4);',
    '    const uint32_t since = (uint32_t)(studio_now - ls_t_'+b.id+');',
    '    if (!ls_s_'+b.id+' || (bits != ls_b_'+b.id+' && since >= '+LINK_MIN_GAP+'UL) || since >= '+b.interval+'UL) { ls_s_'+b.id+' = true; ls_b_'+b.id+' = bits; ls_t_'+b.id+' = studio_now; studio_link_send('+ch+', v); }',
    '  }'].join('\n');
   case 'linkRecv':return '  double v_'+b.id+' = lrv_'+ch+';';
   case 'linkAlive':return '  bool v_'+b.id+' = lrs_'+ch+' && (uint32_t)(studio_now - lrt_'+ch+') < '+b.interval+'UL;';
   default:throw Error('Not a link block: '+b.id);
  }
 };
 return {includes,globals,setup,loop:['  studio_link_poll(studio_now);'],body};
}
