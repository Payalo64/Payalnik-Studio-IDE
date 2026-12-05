// Web panel security check without a board: compiles the firmware's SHA-256/HMAC and session
// code (WEB_AUTH_CPP) with g++, runs login/lockout/rate-limit/expiry cases, and checks that the
// page's JavaScript HMAC (what the browser sends) matches the firmware. Run after test:core.
const {execFileSync}=require('child_process'),fs=require('fs'),path=require('path'),os=require('os'),vm=require('vm'),crypto=require('crypto');
const {WEB_AUTH_CPP}=require('../build/core-check/webPanel');
const {SHA256_JS,WEB_PAGE_SCRIPT}=require('../build/core-check/webPage');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'payalnik-web-'));
const fail=[];const check=(ok,what)=>{if(!ok)fail.push(what);};

// 1. The page's SHA-256 and HMAC against Node's crypto.
const ctx={TextEncoder,Uint8Array};vm.createContext(ctx);vm.runInContext(SHA256_JS,ctx);
const js=(k,m)=>vm.runInContext('hmacHex('+JSON.stringify(k)+','+JSON.stringify(m)+')',ctx);
for(const [k,m] of [['Jefe','what do ya want for nothing?'],['пароль-кирилицею','0123456789abcdef0123456789abcdef'],['x'.repeat(100),''],['k','a'.repeat(1000)]])
 check(js(k,m)===crypto.createHmac('sha256',k).update(m).digest('hex'),'page HMAC-SHA256 matches Node for key length '+k.length);
check(vm.runInContext('toHex(sha256(utf8("abc")))',ctx)==='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad','page SHA-256("abc")');
try{new Function(SHA256_JS+'var CONFIG={title:"t",widgets:[]};'+WEB_PAGE_SCRIPT.replace(/^\(function\(\)\{/,'(function(){return;'));}catch(e){fail.push('page script does not parse: '+e.message);}

// 2. Firmware side on the host.
const main=String.raw`#include <stdint.h>
#include <string.h>
#include <stdio.h>
#include <stdlib.h>
` + WEB_AUTH_CPP + String.raw`
static uint8_t seed = 1; static void rnd(uint8_t *o, size_t n) { for (size_t i = 0; i < n; i++) o[i] = seed = (uint8_t)(seed * 37 + 11); }
static void mac(const char *pass, const char *nonce, char out[65]) { uint8_t m[32]; studio_hmac(pass, (const uint8_t *)nonce, 32, m); studio_hex(m, 32, out); }
int main() {
  uint8_t d[32]; char hex[65]; StudioSha s; studio_sha_init(s); studio_sha_add(s, (const uint8_t *)"abc", 3); studio_sha_done(s, d); studio_hex(d, 32, hex); printf("sha %s\n", hex);
  studio_hmac("Jefe", (const uint8_t *)"what do ya want for nothing?", 28, d); studio_hex(d, 32, hex); printf("hmac %s\n", hex);
  StudioAuth a; studio_auth_init(a); int st; StudioRole role;
  const char *V = "view-pass-1", *C = "control-pass-2";
  char n1[33]; strcpy(n1, studio_auth_nonce(a, 1000, rnd)); printf("nonce %s\n", n1);
  char m[65]; mac(C, n1, m); const char *t = studio_auth_login(a, n1, m, V, C, 1100, rnd, &st, &role); printf("control %d %d %s\n", st, role, t ? "token" : "-");
  char tok[33]; strcpy(tok, t);
  t = studio_auth_login(a, n1, m, V, C, 1200, rnd, &st, &role); printf("replay %d\n", st);
  char n2[33]; strcpy(n2, studio_auth_nonce(a, 2000, rnd)); mac(V, n2, m); t = studio_auth_login(a, n2, m, V, C, 2100, rnd, &st, &role); printf("view %d %d\n", st, role);
  char n3[33]; strcpy(n3, studio_auth_nonce(a, 3000, rnd)); mac(V, n3, m); t = studio_auth_login(a, n3, m, V, C, 3000 + 61000, rnd, &st, &role); printf("expired-nonce %d\n", st);
  // The expired nonce above was one failure; 30 s later the failure count starts over.
  for (int i = 0; i < 5; i++) { char n[33]; strcpy(n, studio_auth_nonce(a, 100000, rnd)); mac("wrong-pass", n, m); studio_auth_login(a, n, m, V, C, 100000 + i, rnd, &st, &role); }
  printf("after5 %d\n", st);
  char n4[33]; strcpy(n4, studio_auth_nonce(a, 100010, rnd)); mac(C, n4, m); studio_auth_login(a, n4, m, V, C, 100010, rnd, &st, &role); printf("locked %d\n", st);
  char n5[33]; strcpy(n5, studio_auth_nonce(a, 130010, rnd)); mac(C, n5, m); t = studio_auth_login(a, n5, m, V, C, 130010, rnd, &st, &role); printf("unlocked %d\n", st);
  int ok = 0, limited = 0; for (int i = 0; i < 25; i++) { if (studio_auth_check(a, tok, 200000, &st) == STUDIO_CONTROL) ok++; else if (st == 429) limited++; }
  printf("rate %d %d\n", ok, limited);
  printf("next-second %d\n", studio_auth_check(a, tok, 201000, &st));
  { const int r = studio_auth_check(a, "00000000000000000000000000000000", 201000, &st); printf("bad-token %d %d\n", r, st); }
  { const int r = studio_auth_check(a, tok, 1100 + 12UL * 3600 * 1000 + 1, &st); printf("expired %d %d\n", r, st); }
  return 0;
}`;
fs.writeFileSync(path.join(dir,'auth.cpp'),main);
execFileSync('g++',['-std=gnu++17','-Wall','-Wextra','-Werror','-Wno-unused-function','-o',path.join(dir,'auth'),path.join(dir,'auth.cpp')],{stdio:'inherit'});
const raw=execFileSync(path.join(dir,'auth'),{encoding:'utf8'});if(process.env.DEBUG)console.log(raw);const out=Object.fromEntries(execFileSync(path.join(dir,'auth'),{encoding:'utf8'}).trim().split('\n').map(l=>{const [k,...v]=l.split(' ');return [k,v];}));
check(out.sha[0]==='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad','firmware SHA-256("abc")');
check(out.hmac[0]==='5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843','firmware HMAC (RFC 4231 case 2)');
check(js('control-pass-2',out.nonce[0])===crypto.createHmac('sha256','control-pass-2').update(out.nonce[0]).digest('hex'),'browser and firmware agree on the login proof');
check(out.control.join(' ')==='200 2 token','control password gives the control role');
check(out.replay[0]==='401','a nonce works only once');
check(out.view.join(' ')==='200 1','view password gives the view role');
check(out['expired-nonce'][0]==='401','a nonce expires after 60 s');
check(out.after5[0]==='401'&&out.locked[0]==='429','5 wrong logins lock the API even for the right password');
check(out.unlocked[0]==='200','the lock ends after 30 s');
check(out.rate.join(' ')==='20 5','20 requests per second per session');
check(out['next-second'][0]==='2','the rate window resets every second');
check(out['bad-token'].join(' ')==='0 401','unknown tokens are refused');
check(out.expired.join(' ')==='0 401','sessions expire after 12 h');
if(fail.length){console.error('Web panel host check FAILED:\n  '+fail.join('\n  '));process.exit(1);}
console.log('Web panel host check: SHA-256/HMAC (page and firmware), login, roles, nonce reuse, lockout, rate limit and expiry all passed');
