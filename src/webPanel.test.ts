import {describe,it,expect} from 'vitest';
import {validateWebPanel,validateWeb,validateWebSecrets,defaultWebPanel,otaPasswordOk,type WebPanel,type WebSecrets} from './webPanel';
import {generate,type Block,type Kind,type Project} from './core';
import {validateBoard} from './boards';
import {parseProject,serializeProject,emptyDoc} from './projectFile';
import {localize} from './messages';

const block=(kind:Kind,id:string,extra:Partial<Block>={}):Block=>({id,kind,pin:0,x:0,y:0,value:false,...extra});
const secrets:WebSecrets={wifiSsid:'home',wifiPassword:'wifi-pass',apPassword:'ap-pass-123',viewPassword:'view-pass-1',controlPassword:'control-pass-2'};
const web:WebPanel={title:'Теплиця',hostname:'greenhouse',mode:'sta',apSsid:'Greenhouse',widgets:[
 {kind:'switch',label:'Насос',variable:'pump'},{kind:'slider',label:'Рівень',variable:'level',min:0,max:100,unit:'%'},{kind:'chart',label:'T',variable:'temp',setpoint:'level'}]};
const project:Project={version:1,variables:[{name:'pump',type:'bool',initial:false},{name:'level',type:'int',initial:50},{name:'temp',type:'real',initial:0}],
 blocks:[block('getBool','g',{variable:'pump'}),block('output','o',{pin:23}),block('adc','a',{pin:34}),block('setNumber','s',{variable:'temp'})],
 wires:[{source:'g',target:'o',port:'a'},{source:'a',target:'s',port:'a'}],web};

describe('web panel',()=>{
 it('generates Wi-Fi, mDNS, the page and an authenticated API from variables',()=>{
  const c=generate(project,{web:secrets});
  for(const s of ['#include <WebServer.h>','#include <ESP8266WebServer.h>','WiFi.begin("home", "wifi-pass");','MDNS.begin("greenhouse")','WiFi.softAP("Greenhouse", "ap-pass-123")',
   'studio_web.on("/api/login", HTTP_POST','studio_web.on("/api/state", HTTP_GET, studio_web_state);','"view-pass-1", "control-pass-2"','if (r != STUDIO_CONTROL)'])expect(c).toContain(s);
  expect(c).toContain('if (name == "level") { char *end = nullptr;');
  expect(c).toContain('pv_level = studio_to_int(constrain(x, 0, 100));');
  expect(c).toContain('if (name == "pump") { pv_pump = (value == "1" || value == "true");');
  expect(c).not.toContain('if (name == "temp")');
  expect(c).toContain('const CONFIG={"title":"Теплиця"');
  expect(validateBoard(project,'esp32dev')).toEqual([]);
  expect(validateBoard({...project,blocks:project.blocks.map(b=>b.kind==='output'?{...b,pin:5}:b.kind==='adc'?{...b,pin:17}:b)},'d1_mini')).toEqual([]);
  expect(()=>validateBoard(project,'uno')).toThrow('needs an ESP32 or ESP8266');
 });
 it('needs secrets that are long enough and distinct',()=>{
  expect(()=>generate(project)).toThrow('needs device secrets');
  expect(()=>validateWebSecrets({...secrets,viewPassword:'short'},web)).toThrow('8–63');
  expect(()=>validateWebSecrets({...secrets,viewPassword:'control-pass-2'},web)).toThrow('must differ');
  expect(()=>validateWebSecrets({...secrets,wifiSsid:''},web)).toThrow('Wi-Fi network');
  expect(validateWebSecrets({...secrets,wifiSsid:''},{...web,mode:'ap'})).toBeTruthy();
  expect(localize('View and control passwords must differ')).toContain('мають відрізнятися');
 });
 it('checks widgets against variables',()=>{
  const bad=(w:Partial<WebPanel['widgets'][0]>)=>()=>validateWeb({...project,web:{...web,widgets:[{kind:'value',label:'x',variable:'temp',...w}]}});
  expect(bad({variable:'nope'})).toThrow('unknown variable');
  expect(bad({kind:'switch',variable:'level'})).toThrow('does not fit');
  expect(bad({kind:'slider',variable:'temp',min:0,max:10})).toThrow('scheme also writes');
  expect(bad({kind:'slider',variable:'level',min:5,max:5})).toThrow('min < max');
  expect(bad({kind:'chart',variable:'temp',setpoint:'pump'})).toThrow('setpoint');
  expect(bad({})).not.toThrow();
 });
 it('keeps the panel in the project file and the secrets out of it',()=>{
  const text=serializeProject({...emptyDoc(),logic:project},'esp32dev','test');
  expect(parseProject(text).doc.logic.web).toEqual(web);
  for(const s of Object.values(secrets))expect(text).not.toContain(s);
  expect(()=>validateWebPanel({...defaultWebPanel(),hostname:'Bad_Host'})).toThrow('Invalid web panel');
  expect(()=>validateWebPanel({...defaultWebPanel(),title:'<script>'})).toThrow('Invalid web panel');
  expect(validateWebPanel(undefined)).toBeUndefined();
 });
 it('adds Wi-Fi updates that switch outputs off first',()=>{
  const withPwm={...project,blocks:[...project.blocks,block('number','n',{number:9}),block('pwm','p',{pin:25})],wires:[...project.wires,{source:'n',target:'p',port:'a'}],web:{...web,ota:true}};
  expect(()=>generate(withPwm,{web:secrets})).toThrow('Wi-Fi update password');
  const c=generate(withPwm,{web:{...secrets,otaPassword:'ota-pass-77'}});
  expect(c).toContain('#include <ArduinoOTA.h>');
  expect(c).toContain('ArduinoOTA.setPassword("ota-pass-77");');
  expect(c).toContain('ArduinoOTA.onStart([]() { digitalWrite(23, LOW); studio_pwm(25, 0); });');
  expect(c).toContain('if (studio_ota) ArduinoOTA.handle();');
  // ESP32 rollback: accepted after 20 s on the network, rejected (back to the old firmware) after 2 min without it.
  expect(c).toContain('extern "C" bool verifyRollbackLater() { return true; }');
  expect(c).toContain('else if (studio_ota && millis() >= 20000UL) { esp_ota_mark_app_valid_cancel_rollback(); studio_ota_checked = true; }');
  expect(c).toContain('else if (!studio_ota && millis() >= 120000UL) esp_ota_mark_app_invalid_rollback_and_reboot();');
  expect(c.indexOf('#if defined(ESP32) && defined(CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE)')).toBeGreaterThan(-1);
  expect(c).not.toContain('studio_mdns = MDNS.begin');
  expect(generate(project,{web:secrets})).not.toContain('ArduinoOTA');
  expect([otaPasswordOk('ota-pass-77'),otaPasswordOk('short'),otaPasswordOk('with space 1'),otaPasswordOk('quote"inside')]).toEqual([true,false,false,false]);
 });
});
