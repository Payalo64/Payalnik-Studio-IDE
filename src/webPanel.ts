import type {Project} from './core';
import type {Variable} from './variables';
import {store} from './variables';
import {WEB_PAGE_SCRIPT,SHA256_JS} from './webPage';

/**
 * Built-in web panel for ESP32 / ESP8266: a page with buttons, switches, sliders, values and
 * charts bound to project variables, served by the board itself.
 *
 * Security (what FreeDC lacks): every API call needs a session token; logging in never sends the
 * password — the page proves it with HMAC-SHA256(password, one-time nonce). Two roles: «перегляд»
 * (read) and «керування» (read and write). Failed logins lock the API for 30 s after 5 attempts,
 * each session is limited to 20 requests per second, sessions expire after 12 h. Only variables of
 * control widgets can be written. HTTP is not encrypted: use it on a trusted network.
 *
 * Wi-Fi and panel passwords are device secrets: they are not stored in the project file, only in
 * this computer's settings, and are compiled into the firmware at build time.
 */
export type WebWidgetKind='button'|'switch'|'slider'|'value'|'chart';
export type WebWidget={kind:WebWidgetKind;label:string;variable:string;min?:number;max?:number;step?:number;unit?:string;setpoint?:string};
export type WebPanel={title:string;hostname:string;mode:'ap'|'sta';apSsid:string;widgets:WebWidget[];ota?:boolean};
export type WebSecrets={wifiSsid:string;wifiPassword:string;apPassword:string;viewPassword:string;controlPassword:string;otaPassword?:string;blePasskey?:string};

export const WEB_WIDGETS_MAX=24, WEB_SESSIONS=4, WEB_RATE=20, WEB_LOCK_FAILS=5, WEB_LOCK_MS=30000, WEB_SESSION_MS=12*3600*1000;
export const isControl=(k:WebWidgetKind)=>k==='button'||k==='switch'||k==='slider';
const HOST=/^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
const LABEL=/^[^<>&"'\\\u0000-\u001f]{1,40}$/;
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);

/** Shape of one widget in a project file (shared with the BLE panel). */
export const validateWidgetShape=(w:unknown)=>isObj(w)&&['button','switch','slider','value','chart'].includes(w.kind as string)&&typeof w.label==='string'&&LABEL.test(w.label)&&typeof w.variable==='string'
 &&['min','max','step'].every(k=>w[k]===undefined||typeof w[k]==='number'&&Number.isFinite(w[k]))&&(w.unit===undefined||typeof w.unit==='string'&&/^[^<>&"'\\]{0,8}$/.test(w.unit))&&(w.setpoint===undefined||typeof w.setpoint==='string');
export function defaultWebPanel():WebPanel{return {title:'Payalnik',hostname:'payalnik',mode:'sta',apSsid:'Payalnik',widgets:[]};}

/** Shape check for project files (variable references are checked by validateWeb). */
export function validateWebPanel(v:unknown):WebPanel|undefined{
 if(v===undefined)return undefined;
 const ok=isObj(v)&&typeof v.title==='string'&&LABEL.test(v.title)&&typeof v.hostname==='string'&&HOST.test(v.hostname)&&(v.mode==='ap'||v.mode==='sta')
  &&typeof v.apSsid==='string'&&/^[\x20-\x7e]{1,32}$/.test(v.apSsid)&&!/["\\]/.test(v.apSsid)&&(v.ota===undefined||typeof v.ota==='boolean')&&Array.isArray(v.widgets)&&v.widgets.length<=WEB_WIDGETS_MAX
  &&v.widgets.every(validateWidgetShape);
 if(!ok)throw Error('Invalid web panel');
 return v as WebPanel;
}

/**
 * Checks panel widgets against the project: variables exist, types fit widgets, controls are
 * writable. `prefix` names the panel in messages: "Web" or "BLE".
 */
export function checkWidgets(p:Project,widgets:WebWidget[],prefix:'Web'|'BLE'):void{
 const vars=new Map((p.variables??[]).map(v=>[v.name,v]));
 const written=new Set(p.blocks.filter(b=>b.kind==='setBool'||b.kind==='setNumber').map(b=>b.variable));
 for(const w of widgets){
  const v=vars.get(w.variable);
  if(!v)throw Error(prefix+' widget uses unknown variable '+w.variable);
  if((w.kind==='button'||w.kind==='switch')!==(v.type==='bool')&&w.kind!=='value')throw Error(prefix+' widget type does not fit variable '+w.variable);
  if(w.kind==='chart'&&v.type==='bool')throw Error(prefix+' widget type does not fit variable '+w.variable);
  if(isControl(w.kind)&&written.has(w.variable))throw Error(prefix+' control writes variable that the scheme also writes: '+w.variable);
  if(w.kind==='slider'&&!(w.min!==undefined&&w.max!==undefined&&w.min<w.max))throw Error(prefix+' slider needs min < max: '+w.label);
  if(w.setpoint!==undefined&&(w.kind!=='chart'||vars.get(w.setpoint)?.type===undefined||vars.get(w.setpoint)!.type==='bool'))throw Error(prefix+' chart setpoint must be a number variable: '+w.label);
 }
}
/** Checks the web panel against the project. */
export function validateWeb(p:Project):void{if(p.web)checkWidgets(p,p.web.widgets,'Web');}
export function validateWebSecrets(s:WebSecrets|undefined,web:WebPanel):WebSecrets{
 if(!s)throw Error('Web panel needs device secrets');
 const printable=(x:string)=>/^[\x20-\x7e]*$/.test(x);
 if(!printable(s.viewPassword)||!printable(s.controlPassword)||s.viewPassword.length<8||s.controlPassword.length<8||s.viewPassword.length>63||s.controlPassword.length>63)throw Error('Web panel passwords need 8–63 printable ASCII characters');
 if(s.viewPassword===s.controlPassword)throw Error('View and control passwords must differ');
 if(!printable(s.apPassword)||s.apPassword.length<8||s.apPassword.length>63)throw Error('Wi-Fi access point password needs 8–63 characters');
 if(web.ota&&!otaPasswordOk(s.otaPassword??''))throw Error('Wi-Fi update password needs 8–63 characters without spaces or quotes');
 if(web.mode==='sta'&&(!s.wifiSsid||s.wifiSsid.length>32||!printable(s.wifiSsid)||s.wifiPassword.length>63||!printable(s.wifiPassword)))throw Error('Wi-Fi network name and password are required');
 return s;
}

/** Same rule as ota_password_ok in firmware_config.rs: it is passed to espota on the command line. */
export const otaPasswordOk=(pw:string)=>pw.length>=8&&pw.length<=63&&/^[\x21-\x7e]+$/.test(pw)&&!/["'\\]/.test(pw);
/** C++ string literal (ASCII only after validation). */
const cstr=(s:string)=>'"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
export const WEB_AUTH_CPP=String.raw`
// ---- SHA-256 / HMAC-SHA256 (FIPS 180-4, RFC 2104) ----
struct StudioSha { uint32_t h[8]; uint8_t buf[64]; uint64_t len; uint8_t used; };
static const uint32_t STUDIO_SHA_K[64] = {0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2};
static inline uint32_t studio_ror(uint32_t x, uint8_t n) { return (x >> n) | (x << (32 - n)); }
static void studio_sha_block(StudioSha &s, const uint8_t *p) {
  uint32_t w[64];
  for (uint8_t i = 0; i < 16; i++) w[i] = (uint32_t)p[4*i] << 24 | (uint32_t)p[4*i+1] << 16 | (uint32_t)p[4*i+2] << 8 | p[4*i+3];
  for (uint8_t i = 16; i < 64; i++) w[i] = w[i-16] + (studio_ror(w[i-15],7) ^ studio_ror(w[i-15],18) ^ (w[i-15] >> 3)) + w[i-7] + (studio_ror(w[i-2],17) ^ studio_ror(w[i-2],19) ^ (w[i-2] >> 10));
  uint32_t a=s.h[0],b=s.h[1],c=s.h[2],d=s.h[3],e=s.h[4],f=s.h[5],g=s.h[6],h=s.h[7];
  for (uint8_t i = 0; i < 64; i++) {
    const uint32_t t1 = h + (studio_ror(e,6) ^ studio_ror(e,11) ^ studio_ror(e,25)) + ((e & f) ^ (~e & g)) + STUDIO_SHA_K[i] + w[i];
    const uint32_t t2 = (studio_ror(a,2) ^ studio_ror(a,13) ^ studio_ror(a,22)) + ((a & b) ^ (a & c) ^ (b & c));
    h=g; g=f; f=e; e=d+t1; d=c; c=b; b=a; a=t1+t2;
  }
  s.h[0]+=a; s.h[1]+=b; s.h[2]+=c; s.h[3]+=d; s.h[4]+=e; s.h[5]+=f; s.h[6]+=g; s.h[7]+=h;
}
static void studio_sha_init(StudioSha &s) { static const uint32_t iv[8] = {0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19}; memcpy(s.h, iv, sizeof iv); s.len = 0; s.used = 0; }
static void studio_sha_add(StudioSha &s, const uint8_t *p, size_t n) { while (n--) { s.buf[s.used++] = *p++; s.len++; if (s.used == 64) { studio_sha_block(s, s.buf); s.used = 0; } } }
static void studio_sha_done(StudioSha &s, uint8_t out[32]) {
  const uint64_t bits = s.len * 8; const uint8_t one = 0x80, zero = 0;
  studio_sha_add(s, &one, 1); while (s.used != 56) studio_sha_add(s, &zero, 1);
  uint8_t l[8]; for (uint8_t i = 0; i < 8; i++) l[i] = (uint8_t)(bits >> (56 - 8*i)); studio_sha_add(s, l, 8);
  for (uint8_t i = 0; i < 8; i++) { out[4*i] = s.h[i] >> 24; out[4*i+1] = s.h[i] >> 16; out[4*i+2] = s.h[i] >> 8; out[4*i+3] = s.h[i]; }
}
static void studio_hmac(const char *key, const uint8_t *msg, size_t n, uint8_t out[32]) {
  uint8_t k[64] = {0}; size_t kl = strlen(key);
  if (kl > 64) { StudioSha s; studio_sha_init(s); studio_sha_add(s, (const uint8_t *)key, kl); studio_sha_done(s, k); } else memcpy(k, key, kl);
  uint8_t pad[64], inner[32]; StudioSha s;
  for (uint8_t i = 0; i < 64; i++) pad[i] = k[i] ^ 0x36;
  studio_sha_init(s); studio_sha_add(s, pad, 64); studio_sha_add(s, msg, n); studio_sha_done(s, inner);
  for (uint8_t i = 0; i < 64; i++) pad[i] = k[i] ^ 0x5c;
  studio_sha_init(s); studio_sha_add(s, pad, 64); studio_sha_add(s, inner, 32); studio_sha_done(s, out);
}
static void studio_hex(const uint8_t *p, size_t n, char *out) { static const char d[] = "0123456789abcdef"; for (size_t i = 0; i < n; i++) { out[2*i] = d[p[i] >> 4]; out[2*i+1] = d[p[i] & 15]; } out[2*n] = 0; }
/** Constant-time comparison of two equal-length strings. */
static bool studio_same(const char *a, const char *b, size_t n) { uint8_t d = 0; for (size_t i = 0; i < n; i++) d |= (uint8_t)(a[i] ^ b[i]); return d == 0; }

// ---- Web sessions: one-time nonces, HMAC login, roles, lockout, per-session rate limit ----
enum StudioRole : uint8_t { STUDIO_NONE = 0, STUDIO_VIEW = 1, STUDIO_CONTROL = 2 };
struct StudioNonce { char hex[33]; uint32_t at; bool used; };
struct StudioSession { char token[33]; StudioRole role; uint32_t at, window; uint8_t count; };
struct StudioAuth { StudioNonce nonces[${WEB_SESSIONS}]; StudioSession sessions[${WEB_SESSIONS}]; uint8_t nextNonce, nextSession, fails; uint32_t failAt, lockedUntil; bool locked; };
typedef void (*StudioRandom)(uint8_t *out, size_t n);
static void studio_auth_init(StudioAuth &a) { memset(&a, 0, sizeof a); for (auto &n : a.nonces) n.used = true; }
static const char *studio_auth_nonce(StudioAuth &a, uint32_t now, StudioRandom rnd) {
  uint8_t r[16]; rnd(r, 16); StudioNonce &n = a.nonces[a.nextNonce]; a.nextNonce = (a.nextNonce + 1) % ${WEB_SESSIONS};
  studio_hex(r, 16, n.hex); n.at = now; n.used = false; return n.hex;
}
/** Returns the new session token, or nullptr. *status: 200, 401 (wrong), 429 (locked). */
static const char *studio_auth_login(StudioAuth &a, const char *nonce, const char *mac, const char *viewPass, const char *controlPass, uint32_t now, StudioRandom rnd, int *status, StudioRole *role) {
  if (a.locked && (int32_t)(now - a.lockedUntil) < 0) { *status = 429; return nullptr; }
  a.locked = false;
  StudioNonce *n = nullptr;
  for (auto &x : a.nonces) if (!x.used && strlen(nonce) == 32 && studio_same(x.hex, nonce, 32) && now - x.at < 60000UL) n = &x;
  StudioRole r = STUDIO_NONE;
  if (n && strlen(mac) == 64) {
    n->used = true; uint8_t m[32]; char hex[65];
    studio_hmac(controlPass, (const uint8_t *)n->hex, 32, m); studio_hex(m, 32, hex); if (studio_same(hex, mac, 64)) r = STUDIO_CONTROL;
    studio_hmac(viewPass, (const uint8_t *)n->hex, 32, m); studio_hex(m, 32, hex); if (studio_same(hex, mac, 64)) r = STUDIO_VIEW;
  }
  if (r == STUDIO_NONE) {
    if (now - a.failAt > ${WEB_LOCK_MS}UL) a.fails = 0;
    a.failAt = now;
    if (++a.fails >= ${WEB_LOCK_FAILS}) { a.locked = true; a.lockedUntil = now + ${WEB_LOCK_MS}UL; a.fails = 0; }
    *status = 401; return nullptr;
  }
  a.fails = 0;
  StudioSession &s = a.sessions[a.nextSession]; a.nextSession = (a.nextSession + 1) % ${WEB_SESSIONS};
  uint8_t t[16]; rnd(t, 16); studio_hex(t, 16, s.token); s.role = r; s.at = now; s.window = now; s.count = 0;
  *status = 200; *role = r; return s.token;
}
/** Role of a request's token, or STUDIO_NONE; *status 401 (no session) or 429 (too many requests). */
static StudioRole studio_auth_check(StudioAuth &a, const char *token, uint32_t now, int *status) {
  *status = 401;
  if (!token || strlen(token) != 32) return STUDIO_NONE;
  for (auto &s : a.sessions) {
    if (s.role == STUDIO_NONE || !studio_same(s.token, token, 32)) continue;
    if (now - s.at > ${WEB_SESSION_MS}UL) { s.role = STUDIO_NONE; return STUDIO_NONE; }
    if (now - s.window >= 1000UL) { s.window = now; s.count = 0; }
    if (s.count < 255) s.count++;
    if (s.count > ${WEB_RATE}) { *status = 429; return STUDIO_NONE; }
    *status = 200; return s.role;
  }
  return STUDIO_NONE;
}
`;

/** Firmware parts: Wi-Fi (station with access-point fallback, or access point), mDNS, HTTP API. */
export function webPanelCpp(web:WebPanel,vars:Variable[],secrets:WebSecrets,outputs:{pin:number;pwm:boolean}[]=[]){
 const byName=new Map(vars.map(v=>[v.name,v]));
 const shown=[...new Set(web.widgets.flatMap(w=>[w.variable,...(w.setpoint?[w.setpoint]:[])]))];
 const writable=[...new Set(web.widgets.filter(w=>isControl(w.kind)).map(w=>w.variable))];
 const config=JSON.stringify({title:web.title,widgets:web.widgets});
 const page='<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+web.title+'</title><style>'+PAGE_CSS+'</style></head><body><main id="app"></main><script>const CONFIG='+config+';'+SHA256_JS+WEB_PAGE_SCRIPT+'</script></body></html>';
 if(page.includes(')STUDIO_PAGE"'))throw Error('Invalid web panel');
 const json=shown.map((n,i)=>{const v=byName.get(n)!;const key=(i?',':'')+'\\"'+n+'\\":';return v.type==='bool'?'  out += "'+key+'"; out += '+store(n)+' ? "true" : "false";':'  { char b[24]; snprintf(b, sizeof b, "%.6g", (double)'+store(n)+'); out += "'+key+'"; out += isfinite((double)'+store(n)+') ? b : "null"; }';});
 const sets=writable.map(n=>{const v=byName.get(n)!,w=web.widgets.find(x=>x.variable===n&&isControl(x.kind))!;
  const clamp=w.kind==='slider'?'constrain(x, '+w.min+', '+w.max+')':'x';
  return '  if (name == "'+n+'") { '+(v.type==='bool'?store(n)+' = (value == "1" || value == "true");':'char *end = nullptr; const double x = strtod(value.c_str(), &end); if (value.length() == 0 || *end || !isfinite(x)) { studio_web.send(400, "text/plain", "bad value"); return; } '+store(n)+' = '+(v.type==='int'?'studio_to_int(':'(')+clamp+');')+' studio_web.send(204); return; }';});
 const ota=web.ota===true;
 const includes=[...(ota?['#include <ArduinoOTA.h>']:[]),'#if defined(ESP32)','#include <WiFi.h>','#include <WebServer.h>','#include <ESPmDNS.h>','typedef WebServer StudioWebServer;','#else','#include <ESP8266WiFi.h>','#include <ESP8266WebServer.h>','#include <ESP8266mDNS.h>','typedef ESP8266WebServer StudioWebServer;','#endif'];
 const globals=[
  ...(ota?OTA_ROLLBACK_GLOBALS:[]),
  WEB_AUTH_CPP,
  'static const char STUDIO_PAGE[] PROGMEM = R"STUDIO_PAGE('+page+')STUDIO_PAGE";',
  'static StudioWebServer studio_web(80);',
  'static StudioAuth studio_auth;',
  'static bool studio_ap = false, studio_mdns = false, studio_ota = false;',
  'static uint32_t studio_wifi_start = 0;',
  'static void studio_random(uint8_t *out, size_t n) { for (size_t i = 0; i < n; i += 4) { uint32_t r =',
  '#if defined(ESP32)',
  '    esp_random();',
  '#else',
  '    RANDOM_REG32;',
  '#endif',
  '    for (size_t k = 0; k < 4 && i + k < n; k++) out[i + k] = (uint8_t)(r >> (8 * k)); } }',
  'static StudioRole studio_web_role() { int status; const StudioRole r = studio_auth_check(studio_auth, studio_web.header("X-Token").c_str(), millis(), &status); if (r == STUDIO_NONE) studio_web.send(status, "text/plain", status == 429 ? "too many requests" : "login required"); return r; }',
  'static void studio_web_state() {',
  '  if (studio_web_role() == STUDIO_NONE) return;',
  '  String out = "{\\"t\\":"; out += millis(); out += ",\\"v\\":{";',
  ...json,
  '  out += "}}";',
  '  studio_web.sendHeader("Cache-Control", "no-store"); studio_web.send(200, "application/json", out);',
  '}',
  'static void studio_web_set() {',
  '  const StudioRole r = studio_web_role(); if (r == STUDIO_NONE) return;',
  '  if (r != STUDIO_CONTROL) { studio_web.send(403, "text/plain", "control role required"); return; }',
  '  const String name = studio_web.arg("name"), value = studio_web.arg("value");',
  ...sets,
  '  studio_web.send(403, "text/plain", "not writable");',
  '}',
 ];
 const setup=[
  '  studio_auth_init(studio_auth);',
  ...(web.mode==='sta'?['  WiFi.mode(WIFI_STA);','#if defined(ESP32)','  WiFi.setHostname('+cstr(web.hostname)+');','#else','  WiFi.hostname('+cstr(web.hostname)+');','#endif','  WiFi.begin('+cstr(secrets.wifiSsid)+', '+cstr(secrets.wifiPassword)+');','  studio_wifi_start = millis();']
   :['  WiFi.mode(WIFI_AP);','  WiFi.softAP('+cstr(web.apSsid)+', '+cstr(secrets.apPassword)+');','  studio_ap = true;']),
  // ESP32 takes an array of header names; ESP8266 core 3 takes them as arguments.
  '#if defined(ESP32)',
  '  static const char *studio_headers[] = {"X-Token"}; studio_web.collectHeaders(studio_headers, 1);',
  '#else',
  '  studio_web.collectHeaders("X-Token");',
  '#endif',
  '  studio_web.on("/", HTTP_GET, []() { studio_web.sendHeader("Cache-Control", "no-store"); studio_web.send_P(200, "text/html; charset=utf-8", STUDIO_PAGE); });',
  '  studio_web.on("/api/nonce", HTTP_GET, []() { String out = "{\\"nonce\\":\\""; out += studio_auth_nonce(studio_auth, millis(), studio_random); out += "\\"}"; studio_web.sendHeader("Cache-Control", "no-store"); studio_web.send(200, "application/json", out); });',
  '  studio_web.on("/api/login", HTTP_POST, []() { int status; StudioRole role = STUDIO_NONE; const char *t = studio_auth_login(studio_auth, studio_web.arg("nonce").c_str(), studio_web.arg("mac").c_str(), '+cstr(secrets.viewPassword)+', '+cstr(secrets.controlPassword)+', millis(), studio_random, &status, &role); if (!t) { studio_web.send(status, "text/plain", status == 429 ? "locked for 30 s" : "wrong password"); return; } String out = "{\\"token\\":\\""; out += t; out += "\\",\\"role\\":\\""; out += role == STUDIO_CONTROL ? "control" : "view"; out += "\\"}"; studio_web.send(200, "application/json", out); });',
  '  studio_web.on("/api/state", HTTP_GET, studio_web_state);',
  '  studio_web.on("/api/set", HTTP_POST, studio_web_set);',
  '  studio_web.onNotFound([]() { studio_web.send(404, "text/plain", "not found"); });',
  '  studio_web.begin();',
 ];
 const loop=[
  '  studio_web.handleClient();',
  ...(web.mode==='sta'?[
   ...(ota?[]:['  if (WiFi.status() == WL_CONNECTED && !studio_mdns) studio_mdns = MDNS.begin('+cstr(web.hostname)+');']),
   // No network after 20 s: open the access point as well, so the panel stays reachable.
   '  if (!studio_ap && WiFi.status() != WL_CONNECTED && (uint32_t)(millis() - studio_wifi_start) > 20000UL) { WiFi.mode(WIFI_AP_STA); WiFi.softAP('+cstr(web.apSsid)+', '+cstr(secrets.apPassword)+'); studio_ap = true; }']:[]),
  '#if !defined(ESP32)',
  '  if (studio_mdns) MDNS.update();',
  '#endif',
  // Wi-Fi update: starts once the board is on a network (or runs its access point). ArduinoOTA also
  // announces name.local. An interrupted or corrupt upload is rejected before the boot partition
  // switches, so the old firmware keeps running.
  ...(ota?['  if (!studio_ota && (WiFi.status() == WL_CONNECTED || studio_ap)) {',
   '    ArduinoOTA.setHostname('+cstr(web.hostname)+');','    ArduinoOTA.setPassword('+cstr(secrets.otaPassword??'')+');',
   // The loop stops while the update is written: switch every output off first.
   '    ArduinoOTA.onStart([]() {'+outputs.map(o=>o.pwm?' studio_pwm('+o.pin+', 0);':' digitalWrite('+o.pin+', LOW);').join('')+' });',
   '    ArduinoOTA.begin(); studio_ota = true;','  }','  if (studio_ota) ArduinoOTA.handle();',
   ...OTA_ROLLBACK_LOOP]:[]),
 ];
 return {includes,globals,setup,loop};
}

/**
 * ESP32 rollback after a Wi-Fi update. The new firmware boots «pending verify» (verifyRollbackLater
 * keeps the core from accepting it at once); it is accepted after 20 s on the network with the
 * panel running, and if it cannot reach the network within 2 minutes it is rejected and the board
 * reboots into the previous firmware. A crash or watchdog reset before that rolls back too (the
 * bootloader does it). Firmware flashed over USB is not pending and is never touched. Needs the
 * core's rollback support (CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE); without it nothing changes.
 */
export const OTA_ROLLBACK_GLOBALS=['#if defined(ESP32) && defined(CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE)','#include <esp_ota_ops.h>','#define STUDIO_OTA_ROLLBACK 1',
 'extern "C" bool verifyRollbackLater() { return true; }','static bool studio_ota_checked = false;','#endif'];
export const OTA_ROLLBACK_LOOP=['#ifdef STUDIO_OTA_ROLLBACK','  if (!studio_ota_checked) {',
 '    esp_ota_img_states_t st;',
 '    if (esp_ota_get_state_partition(esp_ota_get_running_partition(), &st) != ESP_OK || st != ESP_OTA_IMG_PENDING_VERIFY) studio_ota_checked = true;',
 '    else if (studio_ota && millis() >= 20000UL) { esp_ota_mark_app_valid_cancel_rollback(); studio_ota_checked = true; }',
 '    else if (!studio_ota && millis() >= 120000UL) esp_ota_mark_app_invalid_rollback_and_reboot();','  }','#endif'];

const PAGE_CSS='body{font:15px system-ui,sans-serif;margin:0;background:#f3f5f8;color:#1d2733}main{max-width:720px;margin:auto;padding:12px}h1{font-size:20px}.card{background:#fff;border:1px solid #d3dae3;border-radius:10px;padding:12px;margin:8px 0}.row{display:flex;justify-content:space-between;align-items:center;gap:8px}button{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid #1f8f87;background:#1f8f87;color:#fff}button.off{background:#fff;color:#1f8f87}input[type=range]{width:100%}input[type=password]{font:inherit;padding:8px;width:100%;box-sizing:border-box}.val{font:600 22px ui-monospace,monospace}.muted{color:#66768a;font-size:13px}.err{color:#c0392b}canvas{width:100%;height:160px}select{font:inherit}';
