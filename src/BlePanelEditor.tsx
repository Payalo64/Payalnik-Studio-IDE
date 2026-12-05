import {useState} from 'react';
import type {Project} from './core';
import type {BoardId} from './boards';
import {BLE_BOARDS,BLE_WIDGETS_MAX,blePasskeyOk,defaultBlePanel,validateBle,type BlePanel} from './ble';
import type {WebSecrets} from './webPanel';
import {loadWebSecrets,saveWebSecrets} from './webSecrets';
import {WidgetsEditor} from './WidgetsEditor';
import {tr} from './i18n';
import {errorMessage} from './messages';

/** Where the phone page lives: this site in the web version, GitHub Pages in the desktop app. */
export const BLE_REMOTE_URL='https://payalo64.github.io/Payalnik-Studio-IDE/?ble';
const remoteUrl=()=>location.protocol.startsWith('http')&&!/^(localhost|127\.0\.0\.1|tauri\.localhost)$/.test(location.hostname)?location.origin+location.pathname+'?ble':BLE_REMOTE_URL;

/** «BLE-панель»: widgets for the phone, the advertised name and the pairing passkey (a device secret). */
export function BlePanelEditor({project,board,onChange}:{project:Project;board:BoardId;onChange:(b:BlePanel|undefined)=>void}){
 const ble=project.ble,vars=project.variables??[];
 const [secrets,setSecrets]=useState<WebSecrets>(loadWebSecrets);
 const update=(b:Partial<BlePanel>)=>onChange({...ble!,...b});
 const setPasskey=(v:string)=>{const s={...secrets,blePasskey:v.replace(/\D/g,'').slice(0,6)};setSecrets(s);saveWebSecrets(s);};
 let problem='';
 if(ble){try{validateBle(project);if(!blePasskeyOk(secrets.blePasskey))throw Error('BLE passkey needs 6 digits, not a repeated or sequential one');}catch(e){problem=errorMessage(e);}}
 const url=remoteUrl();
 return <div className="link ble">
  <h3>{tr('BLE-панель (телефон)')}</h3>
  <p className="hint">{tr('Перемикачі, кнопки, повзунки, значення й графіки на телефоні через Bluetooth, без Wi-Fi. Під час першого підключення телефон попросить шестизначний код спарювання; без нього плата нічого не показує й не приймає.')}</p>
  {!BLE_BOARDS.includes(board)&&<p className="hint bad">{tr('BLE-панель працює на ESP32, ESP32-S3 і ESP32-C3 (ESP32-C6 — згодом)')}</p>}
  <label><input type="checkbox" checked={!!ble} onChange={e=>onChange(e.target.checked?defaultBlePanel():undefined)}/> {tr('Увімкнути BLE-панель')}</label>
  {ble&&<>
   <div className="link-uart">
    <label>{tr('Назва в Bluetooth')} <input value={ble.name} maxLength={20} onChange={e=>update({name:e.target.value})}/></label>
    <label><input type="checkbox" checked={ble.readOnly===true} onChange={e=>update({readOnly:e.target.checked||undefined})}/> {tr('Лише перегляд')}</label>
    <label>{tr('Код спарювання')} <input type="password" inputMode="numeric" autoComplete="new-password" style={{width:90}} value={secrets.blePasskey??''} onChange={e=>setPasskey(e.target.value)}/></label>
   </div>
   <WidgetsEditor widgets={ble.widgets} vars={vars} max={BLE_WIDGETS_MAX} onChange={widgets=>update({widgets})}/>
   {problem?<p role="alert" className="hint bad">{problem}</p>:<p className="hint">{tr('Налаштування в порядку: панель увійде в прошивку при наступному збиранні.')}</p>}
   <p className="hint">{tr('Код спарювання зберігається лише на цьому комп’ютері (як паролі Wi-Fi) і в файл проєкту не потрапляє.')}</p>
   <p className="hint">{tr('На телефоні відкрийте сторінку пульта в Chrome (Android) або в браузері Bluefy (iPhone):')} <a href={url} target="_blank" rel="noreferrer">{url}</a></p>
  </>}
 </div>;
}
