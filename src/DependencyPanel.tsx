import {useState} from 'react';
import {tr} from './i18n';
import {invoke,isTauri} from '@tauri-apps/api/core';
import {libraryCatalog} from './libraryCatalog';
const cores=[{id:'avr',label:'Arduino AVR 1.8.6'},{id:'esp32',label:'Espressif ESP32 3.2.1'},{id:'esp8266',label:'ESP8266 3.1.2'},{id:'rp2040',label:'Raspberry Pi Pico (arduino-pico) 6.4.0'},{id:'attiny',label:'ATtiny85 (ATTinyCore) 1.5.2'},{id:'lgt8fx',label:'LGT8F328P (lgt8fx) 2.0.7'}];
const enabled=new Set(['adafruit-busio','neopixel','dfplayer','encoder','stepper','tft-espi']);
export function DependencyPanel(){
 const [busy,setBusy]=useState(false),[log,setLog]=useState(''),[status,setStatus]=useState('');
 const desktop=isTauri();
 async function action(op:string,id?:string,label?:string){
  if(!desktop||busy)return;
  if(op.endsWith('_install')&&!window.confirm(tr('Встановити ')+label+tr(' у локальне середовище Arduino CLI? Можливе оновлення залежностей.')))return;
  setBusy(true);setStatus(tr('Виконується: ')+(label??op));setLog('');
  try{const r=await invoke<{success:boolean;log:string}>('dependency_action',{action:op,id:id??null});setLog(r.log);setStatus(r.success?tr('Успішно'):tr('Помилка виконання'));}
  catch(e){setStatus(tr('Помилка'));setLog(String(e));}
  finally{setBusy(false);}
 }
 return <div style={{padding:16,overflow:'auto',flex:1}}>
 <h2>{tr('Менеджер інструментів та бібліотек')}</h2><p>{tr('Arduino CLI та PlatformIO повинні бути доступні через PATH. Встановлення змінює локальне середовище Arduino CLI, а не PlatformIO.')}</p>
 {!desktop&&<p>{tr('Встановлення доступне лише у настільній версії.')}</p>}
 <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
 {([['arduino_version','Arduino CLI'],['pio_version','PlatformIO'],['core_list',tr('Встановлені ядра')],['library_list',tr('Встановлені бібліотеки')],['core_index',tr('Оновити індекс ядер')],['library_index',tr('Оновити індекс бібліотек')]] as const).map(([op,label])=><button key={op} disabled={!desktop||busy} onClick={()=>action(op,undefined,label)}>{label}</button>)}
 </div><h3>Arduino Core</h3>{cores.map(c=><div key={c.id} style={{display:'flex',gap:12,alignItems:'center',marginBottom:8}}><span>{c.label}</span><button disabled={!desktop||busy} onClick={()=>action('core_install',c.id,c.label)}>{tr('Встановити')}</button></div>)}
 <h3>{tr('Каталог бібліотек')}</h3><table><thead><tr><th>{tr('Назва')}</th><th>{tr('Версія')}</th><th>{tr('Категорія')}</th><th>{tr('Дія')}</th></tr></thead><tbody>{libraryCatalog.map(l=><tr key={l.id}><td>{l.name}</td><td>{l.referenceVersion}</td><td>{l.category}</td><td><button disabled={!desktop||busy||!enabled.has(l.id)} onClick={()=>action('library_install',l.id,l.name+' '+l.referenceVersion)}>{enabled.has(l.id)?tr('Встановити'):tr('Перевірка сумісності')}</button></td></tr>)}</tbody></table>
 <p role="status">{status}</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{log}</pre>
 </div>;
}
