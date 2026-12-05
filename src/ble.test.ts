import {describe,it,expect} from 'vitest';
import {bleConfigJson,bleFirmware,blePasskeyOk,bleVariables,decodeChanges,decodeState,defaultBlePanel,encodeSet,parseBleConfig,validateBle,validateBlePanel,BLE_CONFIG_MAX,BLE_SERVICE,type BlePanel} from './ble';
import {generate,type Block,type Kind,type Project} from './core';
import {validateBoard} from './boards';
import {parseProject,serializeProject,emptyDoc} from './projectFile';
import {localize} from './messages';
import {wokwiDiagram} from './wokwi';

const block=(kind:Kind,id:string,extra:Partial<Block>={}):Block=>({id,kind,pin:0,x:0,y:0,value:false,...extra});
const ble:BlePanel={name:'Greenhouse',widgets:[
 {kind:'switch',label:'Насос',variable:'pump'},{kind:'slider',label:'Рівень',variable:'level',min:0,max:100,unit:'%'},{kind:'chart',label:'T',variable:'temp',setpoint:'level'},{kind:'button',label:'Скинути',variable:'reset'}]};
const project:Project={version:1,variables:[{name:'pump',type:'bool',initial:false},{name:'level',type:'int',initial:50},{name:'temp',type:'real',initial:0},{name:'reset',type:'bool',initial:false}],
 blocks:[block('getBool','g',{variable:'pump'}),block('output','o',{pin:23}),block('adc','a',{pin:34}),block('setNumber','s',{variable:'temp'})],
 wires:[{source:'g',target:'o',port:'a'},{source:'a',target:'s',port:'a'}],ble};
const secrets={wifiSsid:'',wifiPassword:'',apPassword:'',viewPassword:'',controlPassword:'',blePasskey:'482915'};

describe('BLE panel',()=>{
 it('describes the variables and widgets in one short JSON',()=>{
  expect(bleVariables(ble)).toEqual(['pump','level','temp','reset']);
  const c=parseBleConfig(bleConfigJson(ble));
  expect(c.t).toBe('Greenhouse');
  expect(c.w[1]).toEqual({k:'slider',l:'Рівень',i:1,min:0,max:100,u:'%'});
  expect(c.w[2]).toEqual({k:'chart',l:'T',i:2,s:1});
  expect(c.ro).toBeUndefined();
  expect(parseBleConfig(bleConfigJson({...ble,readOnly:true})).ro).toBe(true);
  const shown=parseBleConfig(bleConfigJson({...ble,widgets:[{kind:'value',label:'P',variable:'pump'},{kind:'value',label:'L',variable:'level'}]},project.variables));
  expect(shown.w.map(w=>w.b)).toEqual([1,undefined]);
 });
 it('generates an encrypted, passkey-only GATT service',()=>{
  const c=generate(project,{web:secrets});
  for(const s of ['#include <BLEDevice.h>','#error "Payalnik BLE panel needs the Bluedroid','BLEDevice::init("Greenhouse");','sec->setStaticPIN(482915UL);',
   'ESP_BLE_ONLY_ACCEPT_SPECIFIED_AUTH_ENABLE','BLEDevice::setEncryptionLevel(ESP_BLE_SEC_ENCRYPT_MITM);','esp_ble_set_encryption(param->connect.remote_bda, ESP_BLE_SEC_ENCRYPT_MITM);',
   'cfg->setAccessPermissions(ESP_GATT_PERM_READ_ENC_MITM);','studio_ble_state->setAccessPermissions(ESP_GATT_PERM_READ_ENC_MITM);','set->setAccessPermissions(ESP_GATT_PERM_WRITE_ENC_MITM);',
   'cccd->setAccessPermissions((esp_gatt_perm_t)(ESP_GATT_PERM_READ_ENC_MITM | ESP_GATT_PERM_WRITE_ENC_MITM));','adv->addServiceUUID(BLEUUID("'+BLE_SERVICE+'"));'])expect(c).toContain(s);
  // Only control widgets write, sliders are clamped, INT rounds; the scheme-written chart variable is read-only.
  expect(c).toContain('case 0: pv_pump = x != 0.0f; break;');
  expect(c).toContain('case 1: pv_level = studio_to_int(constrain((double)x, 0.0, 100.0)); break;');
  expect(c).toContain('case 3: pv_reset = x != 0.0f; break;');
  expect(c).not.toContain('case 2: pv_temp =');
  expect(c).toContain('case 2: return (float)pv_temp;');
  expect(c).toContain('case 0: return pv_pump ? 1.0f : 0.0f;');
  expect(c).toContain('R"STUDIO_BLE({"t":"Greenhouse"');
  // The passkey and the panel stay out of the project file.
  const file=serializeProject({...emptyDoc(),logic:project},'esp32dev','test');
  expect(file).not.toContain('482915');
  expect(parseProject(file).doc.logic.ble).toEqual(ble);
 });
 it('read-only panels have no SET characteristic',()=>{
  const c=generate({...project,ble:{...ble,readOnly:true}},{web:secrets});
  expect(c).not.toContain('PROPERTY_WRITE');
  expect(c).not.toContain('pv_pump = x');
 });
 it('needs a real passkey',()=>{
  for(const k of ['000000','111111','123456','654321','345678','12345','1234567','12a456',undefined,''])expect(blePasskeyOk(k)).toBe(false);
  for(const k of ['482915','100200','907153'])expect(blePasskeyOk(k)).toBe(true);
  expect(()=>generate(project,{web:{...secrets,blePasskey:'123456'}})).toThrow('BLE passkey needs 6 digits');
  expect(()=>generate(project)).toThrow('BLE passkey needs 6 digits');
  expect(localize('BLE passkey needs 6 digits, not a repeated or sequential one')).toContain('6 цифр');
 });
 it('checks widgets, size and board',()=>{
  expect(()=>validateBle({...project,ble:{...ble,widgets:[{kind:'switch',label:'x',variable:'nope'}]}})).toThrow('BLE widget uses unknown variable nope');
  expect(()=>validateBle({...project,ble:{...ble,widgets:[{kind:'switch',label:'x',variable:'temp'}]}})).toThrow('BLE widget type does not fit variable temp');
  expect(()=>validateBle({...project,ble:{...ble,widgets:[{kind:'slider',label:'x',variable:'temp'}]}})).toThrow('BLE control writes variable that the scheme also writes: temp');
  expect(()=>validateBle({...project,ble:{...ble,widgets:[]}})).toThrow('no widgets');
  const long={...ble,widgets:Array.from({length:16},(_,i)=>({kind:'value' as const,label:'Довгий підпис віджета номер '+i,variable:'temp',unit:'°C'}))};
  expect(()=>validateBle({...project,ble:long})).toThrow('BLE panel description too long');
  expect(new TextEncoder().encode(bleConfigJson(long)).length).toBeGreaterThan(BLE_CONFIG_MAX);
  expect(localize('BLE widget uses unknown variable nope')).toContain('BLE-панелі');
  expect(validateBoard(project,'esp32dev')[0]).toContain('pair the phone');
  const bare={...project,blocks:[],wires:[]};
  for(const b of ['esp32-s3-devkitc-1','esp32-c3-supermini','lcdwiki-e32r28t'] as const)expect(()=>validateBoard(bare,b)).not.toThrow();
  for(const b of ['uno','nodemcuv2','rpipico2w','esp32-c6-devkitc-1'] as const)expect(()=>validateBoard(bare,b)).toThrow('BLE panel needs an ESP32, ESP32-S3 or ESP32-C3 board');
  expect(()=>validateBoard({...project,web:{title:'x',hostname:'x',mode:'ap',apSsid:'x',widgets:[]}},'esp32dev')).toThrow('cannot be used together');
 });
 it('refuses malformed panels in project files',()=>{
  expect(validateBlePanel(undefined)).toBeUndefined();
  expect(validateBlePanel(defaultBlePanel())).toEqual({name:'Payalnik',widgets:[]});
  for(const bad of [{name:'',widgets:[]},{name:'Ім\'я',widgets:[]},{name:'x'.repeat(21),widgets:[]},{name:'ok',widgets:[{kind:'bomb',label:'x',variable:'a'}]},{name:'ok',widgets:[],readOnly:'yes'},{name:'a")STUDIO_BLE"',widgets:[]}])
   expect(()=>validateBlePanel(bad)).toThrow('Invalid BLE panel');
 });
 it('is left out of Wokwi with a warning',()=>{
  expect(wokwiDiagram(project,'esp32dev').warnings).toContain('BLE panel: not simulated in Wokwi');
  expect(wokwiDiagram({...project,ble:undefined},'esp32dev').warnings.some(x=>x.includes('BLE'))).toBe(false);
 });
});

describe('BLE phone page codec',()=>{
 it('reads state and change notifications and encodes writes',()=>{
  const st=new Uint8Array(12),d=new DataView(st.buffer);d.setFloat32(0,1,true);d.setFloat32(4,42.5,true);d.setFloat32(8,-3,true);
  expect(decodeState(st)).toEqual([1,42.5,-3]);
  const ch=new Uint8Array(10),e=new DataView(ch.buffer);e.setUint8(0,2);e.setFloat32(1,21.5,true);e.setUint8(5,0);e.setFloat32(6,0,true);
  expect(decodeChanges(ch)).toEqual([[2,21.5],[0,0]]);
  expect(decodeChanges(ch.subarray(0,7))).toEqual([[2,21.5]]);
  const s=encodeSet(1,75);expect(s.length).toBe(5);expect(s[0]).toBe(1);expect(new DataView(s.buffer).getFloat32(1,true)).toBe(75);
 });
 it('refuses malformed descriptions',()=>{
  for(const t of ['{}','[]','{"t":"x","v":["a"],"w":[{"k":"switch","l":"x","i":3}]}','{"t":"x","v":["a"],"w":[{"k":"nuke","l":"x","i":0}]}','{"t":"x","v":["a"],"w":[{"k":"slider","l":"x","i":0,"min":"0"}]}'])
   expect(()=>parseBleConfig(t)).toThrow();
 });
});

describe('BLE firmware parts',()=>{
 it('notifies at most four values per packet and refreshes everything every 3 s',()=>{
  const f=bleFirmware(ble,project.variables!,'482915');
  const loop=f.loop.join('\n');
  expect(loop).toContain('if (++k == 4) { studio_ble_changes->setValue(pkt, 20);');
  expect(loop).toContain('>= 3000UL');
  expect(loop).toContain('studio_ble_apply(cmd.i, cmd.x);');
  expect(f.globals.join('\n')).toContain('portENTER_CRITICAL(&studio_ble_mux);');
 });
});
