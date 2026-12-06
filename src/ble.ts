import type {Project} from './core';
import type {Variable} from './variables';
import {store} from './variables';
import {checkWidgets,isControl,validateWidgetShape,type WebWidget} from './webPanel';

/**
 * BLE panel: the same widgets as the web panel (switches, buttons, sliders, values, charts bound to
 * project variables), controlled from a phone over Bluetooth Low Energy, without Wi-Fi.
 *
 * Security: every characteristic needs an encrypted, authenticated (MITM) link. The board has no
 * screen, so it uses a static 6-digit passkey: the phone asks for it once, then remembers the
 * board (bonding). «Just Works» pairing is refused. The passkey is a device secret: it never enters
 * the project file and is compiled into the firmware at build time.
 *
 * GATT service BLE_SERVICE:
 * - CONFIG (read): UTF-8 JSON {t: name, v: [variable names], w: [widgets], ro?: true}; a widget is
 *   {k: kind, l: label, i: variable index, s?: setpoint index, min?, max?, step?, u?: unit,
 *   b?: 1 for a value widget showing a BOOL variable}.
 * - STATE (read): every variable as float32 little-endian, in CONFIG order (BOOL = 0 or 1).
 * - SET (write): [index u8, float32 LE]; only variables of control widgets, sliders clamped.
 * - CHANGES (notify): up to 4 × [index u8, float32 LE] for values that changed; all values are
 *   sent again every 3 s, so a missed notification heals itself.
 *
 * Bluedroid stack (Arduino core 2.x and 3.0–3.2): ESP32, ESP32-S3, ESP32-C3. Arduino core 3.3
 * switched the ESP32-C6 (and newer chips) to NimBLE with a different security API; not yet.
 */
export type BlePanel={name:string;widgets:WebWidget[];readOnly?:boolean};

export const BLE_WIDGETS_MAX=16, BLE_CONFIG_MAX=500, BLE_PERIOD_MS=100, BLE_FULL_MS=3000;
const UUID=(n:string)=>'7a3f'+n+'-5c2e-4b8a-9d61-50594c4e4b31';
export const BLE_SERVICE=UUID('0001'), BLE_CONFIG=UUID('0002'), BLE_STATE=UUID('0003'), BLE_SET=UUID('0004'), BLE_CHANGES=UUID('0005');
/** Advertised name: ASCII, short enough for the scan response. */
const NAME=/^[A-Za-z0-9][A-Za-z0-9 _.-]{0,19}$/;
/** Boards whose Arduino core uses the Bluedroid stack. */
export const BLE_BOARDS=['esp32dev','esp32-s3-devkitc-1','esp32-c3-devkitm-1','esp32-c3-supermini','lcdwiki-e32r24p','lcdwiki-e32r28t','lcdwiki-e32r28t-1','lcdwiki-e32r32p','lcdwiki-e32r35t','lcdwiki-e32r40t'];
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);

export function defaultBlePanel():BlePanel{return {name:'Payalnik',widgets:[]};}

/** Shape check for project files (variable references are checked by validateBle). */
export function validateBlePanel(v:unknown):BlePanel|undefined{
 if(v===undefined)return undefined;
 const ok=isObj(v)&&typeof v.name==='string'&&NAME.test(v.name)&&(v.readOnly===undefined||typeof v.readOnly==='boolean')
  &&Array.isArray(v.widgets)&&v.widgets.length<=BLE_WIDGETS_MAX&&v.widgets.every(validateWidgetShape);
 if(!ok)throw Error('Invalid BLE panel');
 return v as BlePanel;
}

/** Variables the panel shows, in protocol order: each widget's variable, then its setpoint. */
export const bleVariables=(ble:BlePanel)=>[...new Set(ble.widgets.flatMap(w=>[w.variable,...(w.setpoint?[w.setpoint]:[])]))];

/** The CONFIG characteristic's text. */
export function bleConfigJson(ble:BlePanel,vars:Variable[]=[]):string{
 const names=bleVariables(ble),bools=new Set(vars.filter(v=>v.type==='bool').map(v=>v.name));
 const w=ble.widgets.map(x=>({k:x.kind,l:x.label,i:names.indexOf(x.variable),...(x.setpoint?{s:names.indexOf(x.setpoint)}:{}),
  ...(x.min!==undefined?{min:x.min}:{}),...(x.max!==undefined?{max:x.max}:{}),...(x.step!==undefined?{step:x.step}:{}),...(x.unit?{u:x.unit}:{}),...(x.kind==='value'&&bools.has(x.variable)?{b:1}:{})}));
 return JSON.stringify({t:ble.name,v:names,w,...(ble.readOnly?{ro:true}:{})});
}
export const utf8Length=(s:string)=>new TextEncoder().encode(s).length;

/** Checks the panel against the project and its size against one GATT attribute. */
export function validateBle(p:Project):void{
 const ble=p.ble;if(!ble)return;
 checkWidgets(p,ble.widgets,'BLE');
 if(!ble.widgets.length)throw Error('BLE panel has no widgets');
 const size=utf8Length(bleConfigJson(ble,p.variables??[]));
 if(size>BLE_CONFIG_MAX)throw Error('BLE panel description too long: '+size+' bytes (at most '+BLE_CONFIG_MAX+'); shorten labels or remove widgets');
}

/** A passkey a person can type, but not a trivial one (000000, 123456…). */
export function blePasskeyOk(s:string|undefined):s is string{
 if(!s||!/^\d{6}$/.test(s)||/^(\d)\1{5}$/.test(s))return false;
 const up='0123456789',down='9876543210';
 return !up.includes(s)&&!down.includes(s);
}
export function validateBlePasskey(s:string|undefined):string{
 if(!blePasskeyOk(s))throw Error('BLE passkey needs 6 digits, not a repeated or sequential one');
 return s;
}

/** C++ float literal for a clamp bound. */
const cnum=(n:number)=>Number.isInteger(n)?n.toFixed(1):String(n);

/** Firmware parts (Arduino BLE library, Bluedroid). */
export function bleFirmware(ble:BlePanel,vars:Variable[],passkey:string){
 const config=bleConfigJson(ble,vars);
 if(config.includes(')STUDIO_BLE"'))throw Error('Invalid BLE panel');
 const byName=new Map(vars.map(v=>[v.name,v]));
 const names=bleVariables(ble),n=names.length;
 const writer=(name:string)=>ble.readOnly?undefined:ble.widgets.find(w=>w.variable===name&&isControl(w.kind));
 const read=names.map((name,i)=>'    case '+i+': return '+(byName.get(name)!.type==='bool'?store(name)+' ? 1.0f : 0.0f':'(float)'+store(name))+';');
 const apply=names.flatMap((name,i)=>{
  const w=writer(name);if(!w)return [];
  const v=byName.get(name)!;
  const x=w.kind==='slider'?'constrain((double)x, '+cnum(w.min!)+', '+cnum(w.max!)+')':'(double)x';
  return ['    case '+i+': '+(v.type==='bool'?store(name)+' = x != 0.0f;':store(name)+' = '+(v.type==='int'?'studio_to_int('+x+')':x)+';')+' break;'];
 });
 const includes=[
  '#if defined(CONFIG_NIMBLE_ENABLED) && !defined(CONFIG_BLUEDROID_ENABLED)',
  '#error "Payalnik BLE panel needs the Bluedroid BLE stack: ESP32, ESP32-S3 or ESP32-C3 with Arduino core 2.x or 3.0-3.2"',
  '#endif',
  '#include <BLEDevice.h>','#include <BLEServer.h>','#include <BLEUtils.h>','#include <BLE2902.h>','#include <BLESecurity.h>','#include <esp_gap_ble_api.h>',
 ];
 const globals=[
  '// ---- BLE panel: encrypted, passkey-authenticated GATT service (see ble.ts) ----',
  'static const uint8_t STUDIO_BLE_N = '+n+';',
  'static const char STUDIO_BLE_CONFIG[] = R"STUDIO_BLE('+config+')STUDIO_BLE";',
  'static BLECharacteristic *studio_ble_state = nullptr, *studio_ble_changes = nullptr;',
  'static volatile bool studio_ble_connected = false;',
  'static float studio_ble_sent['+n+'];',
  'static uint32_t studio_ble_last = 0, studio_ble_full = 0;',
  // Writes arrive in the Bluetooth task; the loop applies them, so the scheme never sees a half-written value.
  'struct StudioBleCmd { uint8_t i; float x; };',
  'static StudioBleCmd studio_ble_queue[8];',
  'static uint8_t studio_ble_head = 0, studio_ble_tail = 0;',
  'static portMUX_TYPE studio_ble_mux = portMUX_INITIALIZER_UNLOCKED;',
  'static float studio_ble_value(uint8_t i) {',
  '  switch (i) {',...read,'  }','  return 0.0f;','}',
  'static void studio_ble_apply(uint8_t i, float x) {',
  '  if (!isfinite(x)) return;',
  '  switch (i) {',...apply,'    default: break;','  }','}',
  'class StudioBleServer : public BLEServerCallbacks {',
  '  void onConnect(BLEServer *, esp_ble_gatts_cb_param_t *param) override {',
  '    studio_ble_connected = true; studio_ble_full = 0;',
  // Ask for encryption at once, so the phone shows the passkey prompt on connecting.
  '    esp_ble_set_encryption(param->connect.remote_bda, ESP_BLE_SEC_ENCRYPT_MITM);',
  '  }',
  '  void onDisconnect(BLEServer *server) override { studio_ble_connected = false; server->startAdvertising(); }',
  '};',
  'class StudioBleSet : public BLECharacteristicCallbacks {',
  '  void onWrite(BLECharacteristic *c) override {',
  '    auto v = c->getValue();',
  '    if (v.length() != 5) return;',
  '    const uint8_t *d = (const uint8_t *)v.c_str();',
  '    StudioBleCmd cmd; cmd.i = d[0]; memcpy(&cmd.x, d + 1, 4);',
  '    if (cmd.i >= STUDIO_BLE_N) return;',
  '    portENTER_CRITICAL(&studio_ble_mux);',
  '    const uint8_t next = (studio_ble_head + 1) % 8;',
  '    if (next != studio_ble_tail) { studio_ble_queue[studio_ble_head] = cmd; studio_ble_head = next; }',
  '    portEXIT_CRITICAL(&studio_ble_mux);',
  '  }',
  '};',
 ];
 const perm=(p:string)=>'->setAccessPermissions('+p+');';
 const setup=[
  '  BLEDevice::init('+JSON.stringify(ble.name)+');',
  '  BLEDevice::setEncryptionLevel(ESP_BLE_SEC_ENCRYPT_MITM);',
  '  {',
  '    BLESecurity *sec = new BLESecurity();',
  '    sec->setStaticPIN('+Number(passkey)+'UL);',
  // Passkey pairing only: a phone that offers «Just Works» is refused.
  '    uint8_t only = ESP_BLE_ONLY_ACCEPT_SPECIFIED_AUTH_ENABLE;',
  '    esp_ble_gap_set_security_param(ESP_BLE_SM_ONLY_ACCEPT_SPECIFIED_SEC_AUTH, &only, sizeof only);',
  '  }',
  '  {',
  '    BLEServer *server = BLEDevice::createServer();',
  '    server->setCallbacks(new StudioBleServer());',
  '    BLEService *svc = server->createService(BLEUUID("'+BLE_SERVICE+'"));',
  '    BLECharacteristic *cfg = svc->createCharacteristic(BLEUUID("'+BLE_CONFIG+'"), BLECharacteristic::PROPERTY_READ);',
  '    cfg'+perm('ESP_GATT_PERM_READ_ENC_MITM'),
  '    cfg->setValue((uint8_t *)STUDIO_BLE_CONFIG, strlen(STUDIO_BLE_CONFIG));',
  '    studio_ble_state = svc->createCharacteristic(BLEUUID("'+BLE_STATE+'"), BLECharacteristic::PROPERTY_READ);',
  '    studio_ble_state'+perm('ESP_GATT_PERM_READ_ENC_MITM'),
  ...(ble.readOnly?[]:[
  '    BLECharacteristic *set = svc->createCharacteristic(BLEUUID("'+BLE_SET+'"), BLECharacteristic::PROPERTY_WRITE);',
  '    set'+perm('ESP_GATT_PERM_WRITE_ENC_MITM'),
  '    set->setCallbacks(new StudioBleSet());']),
  '    studio_ble_changes = svc->createCharacteristic(BLEUUID("'+BLE_CHANGES+'"), BLECharacteristic::PROPERTY_NOTIFY);',
  '    BLE2902 *cccd = new BLE2902();',
  '    cccd'+perm('(esp_gatt_perm_t)(ESP_GATT_PERM_READ_ENC_MITM | ESP_GATT_PERM_WRITE_ENC_MITM)'),
  '    studio_ble_changes->addDescriptor(cccd);',
  '    svc->start();',
  '    BLEAdvertising *adv = BLEDevice::getAdvertising();',
  '    adv->addServiceUUID(BLEUUID("'+BLE_SERVICE+'"));',
  '    adv->setScanResponse(true);',
  '    BLEDevice::startAdvertising();',
  '  }',
 ];
 const loop=[
  '  for (;;) {',
  '    StudioBleCmd cmd; bool have = false;',
  '    portENTER_CRITICAL(&studio_ble_mux);',
  '    if (studio_ble_tail != studio_ble_head) { cmd = studio_ble_queue[studio_ble_tail]; studio_ble_tail = (studio_ble_tail + 1) % 8; have = true; }',
  '    portEXIT_CRITICAL(&studio_ble_mux);',
  '    if (!have) break;',
  '    studio_ble_apply(cmd.i, cmd.x);',
  '  }',
  '  if (studio_ble_connected && (uint32_t)(studio_now - studio_ble_last) >= '+BLE_PERIOD_MS+'UL) {',
  '    studio_ble_last = studio_now;',
  '    const bool full = studio_ble_full == 0 || (uint32_t)(studio_now - studio_ble_full) >= '+BLE_FULL_MS+'UL;',
  '    if (full) studio_ble_full = studio_now ? studio_now : 1;',
  '    uint8_t all[4 * '+n+'], pkt[20], k = 0;',
  '    for (uint8_t i = 0; i < STUDIO_BLE_N; i++) {',
  '      const float x = studio_ble_value(i);',
  '      memcpy(all + 4 * i, &x, 4);',
  '      if (!full && memcmp(&x, &studio_ble_sent[i], 4) == 0) continue;',
  '      studio_ble_sent[i] = x; pkt[5 * k] = i; memcpy(pkt + 5 * k + 1, &x, 4);',
  '      if (++k == 4) { studio_ble_changes->setValue(pkt, 20); studio_ble_changes->notify(); k = 0; }',
  '    }',
  '    if (k) { studio_ble_changes->setValue(pkt, 5 * k); studio_ble_changes->notify(); }',
  '    studio_ble_state->setValue(all, sizeof all);',
  '  }',
 ];
 return {includes,globals,setup,loop};
}

// ---------- Phone side (Web Bluetooth page) ----------

export type BleClientWidget={k:WebWidget['kind'];l:string;i:number;s?:number;min?:number;max?:number;step?:number;u?:string;b?:1};
export type BleClientConfig={t:string;v:string[];w:BleClientWidget[];ro?:boolean};
/** Parses CONFIG; anything malformed is refused rather than half-rendered. */
export function parseBleConfig(text:string):BleClientConfig{
 const c=JSON.parse(text) as unknown;
 const idx=(x:unknown,n:number)=>Number.isInteger(x)&&(x as number)>=0&&(x as number)<n;
 if(!isObj(c)||typeof c.t!=='string'||!Array.isArray(c.v)||!c.v.every(x=>typeof x==='string')||!Array.isArray(c.w))throw Error('Invalid BLE panel description');
 for(const w of c.w)if(!isObj(w)||!['button','switch','slider','value','chart'].includes(w.k as string)||typeof w.l!=='string'||!idx(w.i,c.v.length)||w.s!==undefined&&!idx(w.s,c.v.length)
  ||['min','max','step'].some(k=>w[k]!==undefined&&!(typeof w[k]==='number'&&Number.isFinite(w[k])))||w.u!==undefined&&typeof w.u!=='string'||w.b!==undefined&&w.b!==1)throw Error('Invalid BLE panel description');
 return c as BleClientConfig;
}
const view=(b:ArrayBufferView)=>new DataView(b.buffer,b.byteOffset,b.byteLength);
/** STATE: float32 LE per variable. */
export function decodeState(b:ArrayBufferView):number[]{const d=view(b),out:number[]=[];for(let o=0;o+4<=d.byteLength;o+=4)out.push(d.getFloat32(o,true));return out;}
/** CHANGES: [index, float32] entries. */
export function decodeChanges(b:ArrayBufferView):[number,number][]{const d=view(b),out:[number,number][]=[];for(let o=0;o+5<=d.byteLength;o+=5)out.push([d.getUint8(o),d.getFloat32(o+1,true)]);return out;}
/** SET: [index, float32]. */
export function encodeSet(i:number,x:number):Uint8Array{const b=new Uint8Array(5),d=new DataView(b.buffer);d.setUint8(0,i);d.setFloat32(1,x,true);return b;}
