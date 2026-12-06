import {useEffect,useState} from 'react';
import {tr} from './i18n';
import {invoke,isTauri} from '@tauri-apps/api/core';
import {libraryCatalog} from './libraryCatalog';
import {errorMessage} from './messages';
import {useConfirm} from './ConfirmDialog';
import {installedCores,shortVersion} from './toolVersions';
type ToolInfo={name:string;path:string|null;version:string|null};
export type ToolsStatus={arduino_cli:ToolInfo;pio:ToolInfo;tools_dir:string|null;can_install_cli:boolean};
const cores=[{id:'avr',pkg:'arduino:avr',label:'Arduino AVR 1.8.6'},{id:'esp32',pkg:'esp32:esp32',label:'Espressif ESP32 3.2.1'},{id:'esp8266',pkg:'esp8266:esp8266',label:'ESP8266 3.1.2'},{id:'rp2040',pkg:'rp2040:rp2040',label:'Raspberry Pi Pico (arduino-pico) 6.4.0'},{id:'attiny',pkg:'ATTinyCore:avr',label:'ATtiny85 (ATTinyCore) 1.5.2'},{id:'lgt8fx',pkg:'lgt8fx:avr',label:'LGT8F328P (lgt8fx) 2.0.7'}];
/** «2 хв 05 с» for a running step. */
export const elapsed=(ms:number)=>{const s=Math.floor(ms/1000),m=Math.floor(s/60);return m?tr('{0} хв {1} с',m,String(s%60).padStart(2,'0')):tr('{0} с',s);};
/** Fired after the tools list may have changed, so the build bar can switch compilers. */
export const TOOLS_CHANGED='payalnik-tools-changed';
const enabled=new Set(['adafruit-busio','neopixel','dfplayer','encoder','stepper','tft-espi']);
export function DependencyPanel(){
 const [busy,setBusy]=useState(false),[log,setLog]=useState(''),[status,setStatus]=useState('');
 const desktop=isTauri();
 const [ask,confirmDialog]=useConfirm();
 // Long steps (an ESP32 core is about a gigabyte) print nothing until they end: show the time spent.
 const [since,setSince]=useState(0),[now,setNow]=useState(0);
 useEffect(()=>{if(!busy)return;const t0=Date.now();setSince(t0);setNow(t0);const t=window.setInterval(()=>setNow(Date.now()),1000);return ()=>window.clearInterval(t);},[busy]);
 const [tools,setTools]=useState<ToolsStatus|null>(null);
 const [installed,setInstalled]=useState<Record<string,string>>({});
 async function refresh(){if(!desktop)return;try{const t=await invoke<ToolsStatus>('tools_status');setTools(t);window.dispatchEvent(new Event(TOOLS_CHANGED));if(t.arduino_cli.version)void listCores();}catch(e){setStatus(errorMessage(e));}}
 /** Which cores are installed, shown next to each one (quietly: a busy device lock just skips it). */
 async function listCores(){try{const r=await invoke<{success:boolean;log:string}>('dependency_action',{action:'core_list',id:null});if(r.success)setInstalled(installedCores(r.log));}catch{/* shown on the next refresh */}}
 useEffect(()=>{void refresh();},[]);
 async function installCli(){
  if(!desktop||busy||!await ask(tr('Завантажити Arduino CLI 1.5.1 з GitHub у папку інструментів студії? Права адміністратора не потрібні.'),tr('Завантажити')))return;
  setBusy(true);setStatus(tr('Завантаження Arduino CLI…'));setLog('');
  try{const path=await invoke<string>('install_arduino_cli');setStatus(tr('Arduino CLI встановлено'));setLog(path+'\n'+tr('Далі: «Оновити індекс ядер», потім встановіть ядро для своєї плати.'));}
  catch(e){setStatus(tr('Помилка'));setLog(errorMessage(e));}
  finally{setBusy(false);void refresh();}
 }
 const [offline,setOffline]=useState<{archive:string;what:string;folder:string;present:boolean}[]|null>(null);
 async function offlineStatus(){if(!desktop)return;try{setOffline(await invoke('offline_status'));}catch(e){setStatus(errorMessage(e));}}
 /** Installs every core and every library the studio can install, so builds then work offline. */
 async function prepareOffline(){
  if(!desktop||busy||!await ask(tr('Встановити всі ядра й бібліотеки, з якими працює студія? Це кілька гігабайт і може тривати довго.'),tr('Встановити')))return;
  setBusy(true);setLog('');let out='';
  const steps:[string,string|null,string][]=[['core_index',null,tr('Оновити індекс ядер')],['library_index',null,tr('Оновити індекс бібліотек')],...cores.map(c=>['core_install',c.id,c.label] as [string,string,string]),...[...enabled].map(id=>['library_install',id,id] as [string,string,string])];
  try{for(const [op,id,label] of steps){setStatus(tr('Виконується: ')+label);const r=await invoke<{success:boolean;log:string}>('dependency_action',{action:op,id});out+='$ '+label+'\n'+r.log.slice(-2000)+'\n';setLog(out);if(!r.success){setStatus(tr('Помилка виконання'));return;}}
   setStatus(tr('Готово: ядра й бібліотеки встановлені, збирання працює без інтернету.'));}
  catch(e){setStatus(tr('Помилка'));setLog(out+errorMessage(e));}
  finally{setBusy(false);void offlineStatus();}
 }
 async function offlinePack(op:'offline_export'|'offline_import'){
  if(!desktop||busy)return;
  setBusy(true);setStatus(op==='offline_export'?tr('Пакування… (може тривати кілька хвилин)'):tr('Розпакування… (може тривати кілька хвилин)'));setLog('');
  try{const r=await invoke<string|string[]|null>(op);if(r===null){setStatus('');return;}setStatus(op==='offline_export'?tr('Пакет збережено: перенесіть цю папку на комп\'ютер без інтернету і там натисніть «Імпортувати пакет».'):tr('Пакет розпаковано.'));setLog(Array.isArray(r)?r.join('\n'):r);}
  catch(e){setStatus(tr('Помилка'));setLog(errorMessage(e));}
  finally{setBusy(false);void offlineStatus();}
 }
 useEffect(()=>{void offlineStatus();},[]);
 async function action(op:string,id?:string,label?:string){
  if(!desktop||busy)return;
  if(op.endsWith('_install')&&!await ask(tr('Встановити ')+label+tr(' у локальне середовище Arduino CLI? Можливе оновлення залежностей.'),tr('Встановити')))return;
  setBusy(true);setStatus(tr('Виконується: ')+(label??op));setLog('');
  try{const r=await invoke<{success:boolean;log:string}>('dependency_action',{action:op,id:id??null});setLog(r.log);setStatus(r.success?tr('Успішно'):tr('Помилка виконання'));if(op==='core_list'&&r.success)setInstalled(installedCores(r.log));}
  catch(e){setStatus(tr('Помилка'));setLog(errorMessage(e));}
  finally{setBusy(false);if(op==='core_install')void listCores();}
 }
 /** Arduino CLI is missing: its buttons wait for it instead of failing at the first step. */
 const noCli=desktop&&!!tools&&!tools.arduino_cli.version,noPio=desktop&&!!tools&&!tools.pio.version;
 const needs=(op:string)=>op==='pio_version'?noPio:noCli;
 return <div style={{padding:16,overflow:'auto',flex:1}}>{confirmDialog}
 <h2>{tr('Менеджер інструментів та бібліотек')}</h2><p>{tr('Студія шукає Arduino CLI і PlatformIO у власній папці інструментів, у PATH і там, куди їх ставлять Arduino IDE 2 та інсталятор PlatformIO. Ядра й бібліотеки нижче встановлюються в Arduino CLI.')}</p>
 {desktop&&<table className="tools-status"><tbody>
  <tr><td>Arduino CLI</td><td>{tools?.arduino_cli.version?shortVersion(tools.arduino_cli.version):(tools?tr('не знайдено'):'…')}</td><td><small title={tools?.arduino_cli.version??''}>{tools?.arduino_cli.path??''}</small></td><td>{tools&&!tools.arduino_cli.version&&tools.can_install_cli&&<button disabled={busy} onClick={()=>void installCli()}>{tr('Встановити Arduino CLI')}</button>}</td></tr>
  <tr><td>PlatformIO</td><td>{tools?.pio.version?shortVersion(tools.pio.version):(tools?tr('не знайдено'):'…')}</td><td><small>{tools?.pio.path??''}</small></td><td>{tools&&!tools.pio.version&&<button disabled={busy} onClick={()=>void invoke('open_driver_page',{chip:'PlatformIO'}).catch(e=>setStatus(errorMessage(e)))}>{tr('Як встановити PlatformIO')}</button>}</td></tr>
 </tbody></table>}
 {desktop&&tools&&!tools.pio.version&&<p><small>{tr('PlatformIO потрібен для дисплеїв LCDWiki, оновлення по Wi-Fi і проєктів із бібліотеками датчиків; решту плат студія збирає через Arduino CLI.')}</small></p>}
 {!desktop&&<p>{tr('Встановлення доступне лише у настільній версії.')}</p>}
 {noCli&&<p className="hint">{tr('Спочатку встановіть Arduino CLI: без нього ядра й бібліотеки не встановлюються.')}</p>}
 {status&&<p className="dep-status" role="status">{busy?'⏳ ':''}{status}{busy&&now-since>=5000?' · '+elapsed(now-since):''}</p>}
 <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
 {([['arduino_version','Arduino CLI'],['pio_version','PlatformIO'],['core_list',tr('Встановлені ядра')],['library_list',tr('Встановлені бібліотеки')],['core_index',tr('Оновити індекс ядер')],['library_index',tr('Оновити індекс бібліотек')]] as const).map(([op,label])=><button key={op} disabled={!desktop||busy||needs(op)} onClick={()=>action(op,undefined,label)}>{label}</button>)}
 </div><h3>Arduino Core</h3>{cores.map(c=><div key={c.id} style={{display:'flex',gap:12,alignItems:'center',marginBottom:8}}><span>{c.label}</span>{installed[c.pkg]&&<span className="dep-ok" title={c.pkg}>✓ {tr('встановлено')} {installed[c.pkg]}</span>}<button disabled={!desktop||busy||noCli} onClick={()=>action('core_install',c.id,c.label)}>{installed[c.pkg]?tr('Перевстановити'):tr('Встановити')}</button></div>)}
 <h3>{tr('Каталог бібліотек')}</h3><table><thead><tr><th>{tr('Назва')}</th><th>{tr('Версія')}</th><th>{tr('Категорія')}</th><th>{tr('Дія')}</th></tr></thead><tbody>{libraryCatalog.map(l=><tr key={l.id}><td>{l.name}</td><td>{l.referenceVersion}</td><td>{l.category}</td><td><button disabled={!desktop||busy||noCli||!enabled.has(l.id)} onClick={()=>action('library_install',l.id,l.name+' '+l.referenceVersion)}>{enabled.has(l.id)?tr('Встановити'):tr('Перевірка сумісності')}</button></td></tr>)}</tbody></table>
 {desktop&&<><h3>{tr('Робота без інтернету')}</h3>
  <p className="hint">{tr('Підготуйте інструменти на комп\'ютері з інтернетом і перенесіть їх пакетом: Arduino CLI з ядрами, бібліотеки, папку інструментів студії (OSS CAD Suite для ПЛІС) і пакети PlatformIO. Пакет працює лише на такій самій системі (Windows x64 → Windows x64).')}</p>
  <p><button disabled={busy||noCli} title={noCli?tr('Спочатку встановіть Arduino CLI'):undefined} onClick={()=>void prepareOffline()}>{tr('Встановити все для роботи без інтернету')}</button> <button disabled={busy||!offline?.some(x=>x.present)} onClick={()=>void offlinePack('offline_export')}>{tr('Експортувати пакет…')}</button> <button disabled={busy} onClick={()=>void offlinePack('offline_import')}>{tr('Імпортувати пакет…')}</button></p>
  {offline&&<table className="tools-status"><tbody>{offline.map(x=><tr key={x.archive}><td>{({'arduino-data.tgz':tr('Ядра й інструменти Arduino CLI'),'arduino-libraries.tgz':tr('Бібліотеки Arduino'),'studio-tools.tgz':tr('Папка інструментів студії'),'platformio.tgz':tr('Пакети PlatformIO')} as Record<string,string>)[x.archive]??x.what}</td><td>{x.present?'✓':'—'}</td><td><small>{x.folder}</small></td></tr>)}</tbody></table>}</>}
 <p>{status}</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{log}</pre>
 </div>;
}
