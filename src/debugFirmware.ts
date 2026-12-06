import type {Project} from './core';

/**
 * C++ side of live debugging (protocol in debugProtocol.ts). Kept free of generator imports so
 * core.ts can use it without an import cycle.
 */
export type DebugSlot={id:string;kind:string};

/** FNV-1a of everything that shapes the firmware logic (not block positions or test scenarios). */
export function projectSignature(p:Project):number{
 const logic=JSON.stringify({blocks:p.blocks.map(b=>{const {x:_x,y:_y,...rest}=b;return rest;}),wires:p.wires,variables:p.variables??[],i2c:p.i2c??null,displays:p.displays??[]});
 let h=0x811c9dc5;
 for(const ch of new TextEncoder().encode(logic)){h^=ch;h=Math.imul(h,0x01000193)>>>0;}
 return h>>>0;
}

const hex=(n:number)=>'0x'+n.toString(16).toUpperCase().padStart(8,'0')+'UL';
/**
 * Runtime: frame receiver, INFO/ACK replies, forced values (DBG_FORCE after each block), and a
 * snapshot sender that never blocks the loop — a chunk goes out only when the serial TX buffer has
 * room for it, so a snapshot may span several loop() passes (all chunks keep their millis stamp).
 */
export function debugCpp(slots:DebugSlot[],signature:number,chunk=12){
 const n=slots.length,size=7+4*chunk+4;
 const globals=[
  '// ---- Payalnik live debugging: '+n+' values, signature '+hex(signature)+' ----',
  ...slots.map((s,i)=>'// dbg['+i+'] = '+s.id+' ('+s.kind+')'),
  '#define STUDIO_DBG_N '+Math.max(1,n),
  '#define STUDIO_DBG_CHUNK '+chunk,
  'static float dbg_val[STUDIO_DBG_N];',
  'static uint8_t dbg_mask[(STUDIO_DBG_N + 7) / 8];',
  'static float dbg_snap[STUDIO_DBG_N];',
  'static uint16_t dbg_period = 0, dbg_cursor = STUDIO_DBG_N;',
  'static uint32_t dbg_last = 0, dbg_stamp = 0;',
  'static uint8_t dbg_rx[64], dbg_rx_len = 0;',
  '#define DBG_FORCED(i) (dbg_mask[(i) >> 3] & (uint8_t)(1u << ((i) & 7)))',
  '#define DBG_FORCE(i, v) do { if (DBG_FORCED(i)) v = dbg_val[i]; } while (0)',
  'static uint8_t dbg_crc(uint8_t c, uint8_t b) { c ^= b; for (uint8_t k = 0; k < 8; k++) c = (c & 0x80) ? (uint8_t)((c << 1) ^ 0x07) : (uint8_t)(c << 1); return c; }',
  'static void dbg_send(uint8_t type, const uint8_t *p, uint8_t len) {',
  '  uint8_t c = dbg_crc(dbg_crc(0, type), len);',
  '  Serial.write((uint8_t)0xA5); Serial.write(type); Serial.write(len);',
  '  for (uint8_t i = 0; i < len; i++) { Serial.write(p[i]); c = dbg_crc(c, p[i]); }',
  '  Serial.write(c);',
  '}',
  'static void dbg_put32(uint8_t *p, uint32_t v) { p[0] = (uint8_t)v; p[1] = (uint8_t)(v >> 8); p[2] = (uint8_t)(v >> 16); p[3] = (uint8_t)(v >> 24); }',
  'static void dbg_handle(uint8_t type, const uint8_t *p, uint8_t len) {',
  '  if (type == 0x01) { uint8_t r[7]; dbg_put32(r, '+hex(signature)+'); r[4] = (uint8_t)'+n+'; r[5] = (uint8_t)('+n+' >> 8); r[6] = 1; dbg_send(0x81, r, 7); }',
  '  else if (type == 0x02 && len >= 2) { dbg_period = (uint16_t)(p[0] | (p[1] << 8)); }',
  '  else if ((type == 0x03 && len >= 6) || (type == 0x04 && len >= 2)) {',
  '    const uint16_t i = (uint16_t)(p[0] | (p[1] << 8));',
  '    if (type == 0x03 && i < '+n+') { memcpy(&dbg_val[i], p + 2, 4); dbg_mask[i >> 3] |= (uint8_t)(1u << (i & 7)); }',
  '    else if (type == 0x04 && i == 0xFFFF) memset(dbg_mask, 0, sizeof dbg_mask);',
  '    else if (type == 0x04 && i < '+n+') dbg_mask[i >> 3] &= (uint8_t)~(1u << (i & 7));',
  '    else return;',
  '    const uint8_t r[3] = {p[0], p[1], (uint8_t)(type == 0x03)}; dbg_send(0x83, r, 3);',
  '  }',
  '}',
  'static void dbg_receive() {',
  '  while (Serial.available() > 0) {',
  '    const uint8_t b = (uint8_t)Serial.read();',
  '    if (dbg_rx_len == 0 && b != 0xA5) continue;',
  '    dbg_rx[dbg_rx_len++] = b;',
  '    if (dbg_rx_len >= 3 && dbg_rx[2] > sizeof dbg_rx - 4) { dbg_rx_len = 0; continue; }',
  '    if (dbg_rx_len >= 3 && dbg_rx_len == dbg_rx[2] + 4) {',
  '      uint8_t c = 0; for (uint8_t i = 1; i < dbg_rx_len - 1; i++) c = dbg_crc(c, dbg_rx[i]);',
  '      if (c == dbg_rx[dbg_rx_len - 1]) dbg_handle(dbg_rx[1], dbg_rx + 3, dbg_rx[2]);',
  '      dbg_rx_len = 0;',
  '    }',
  '  }',
  '}',
  'static void dbg_transmit() {',
  '  while (dbg_cursor < '+n+' && Serial.availableForWrite() >= '+size+') {',
  '    uint8_t f[7 + 4 * STUDIO_DBG_CHUNK]; const uint8_t k = (uint8_t)min(STUDIO_DBG_CHUNK, '+n+' - dbg_cursor);',
  '    dbg_put32(f, dbg_stamp); f[4] = (uint8_t)dbg_cursor; f[5] = (uint8_t)(dbg_cursor >> 8); f[6] = k;',
  '    memcpy(f + 7, &dbg_snap[dbg_cursor], 4u * k); dbg_send(0x82, f, (uint8_t)(7 + 4 * k)); dbg_cursor += k;',
  '  }',
  '}',
 ];
 const capture=[
  '  dbg_receive();',
  '  if (dbg_period && dbg_cursor >= '+n+' && (uint32_t)(studio_now - dbg_last) >= dbg_period) {',
  '    dbg_last = studio_now; dbg_stamp = studio_now; dbg_cursor = 0;',
  ...slots.map((s,i)=>'    dbg_snap['+i+'] = (float)'+(s.kind==='output'||s.kind==='pwm'?'dbg_pin_'+s.id:'v_'+s.id)+';'),
  '  }',
  '  dbg_transmit();',
 ];
 return {globals,setup:['  Serial.begin(115200);'],capture};
}
