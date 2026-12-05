import {useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {tr} from './i18n';
import {errorMessage} from './messages';

type Adapter={chip:string;vid:string;pid:string;name:string;port:string|null;driver:'ok'|'missing'|'error';url:string|null};
/**
 * «Драйвери USB»: finds USB-serial adapters (CH340, CP210x, FTDI) and native-USB boards. On Windows
 * it also sees adapters without a driver and opens the vendor's official driver page.
 */
export function UsbDrivers(){
 const [list,setList]=useState<Adapter[]|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function scan(){setBusy(true);try{setList(await invoke<Adapter[]>('usb_adapters'));setError('');}catch(e){setError(errorMessage(e));}finally{setBusy(false);}}
 async function open(chip:string){try{await invoke('open_driver_page',{chip});setError('');}catch(e){setError(errorMessage(e));}}
 return <details className="usb-drivers" onToggle={e=>{if((e.target as HTMLDetailsElement).open&&!list)void scan();}}>
  <summary>{tr('Драйвери USB')}</summary>
  <p className="hint">{tr('Плата не видна як COM-порт? Найчастіше бракує драйвера адаптера CH340 або CP210x. ESP32-S3/C3/C6 і Pico з власним USB драйвера не потребують.')}</p>
  <button disabled={busy} onClick={()=>void scan()}>{busy?tr('Пошук…'):tr('Знайти адаптери')}</button>
  {error&&<p role="alert">{error}</p>}
  {list&&(list.length?<table><thead><tr><th>{tr('Чип')}</th><th>VID:PID</th><th>{tr('Порт')}</th><th>{tr('Драйвер')}</th></tr></thead><tbody>
   {list.map((a,i)=><tr key={i}><td title={a.name}>{a.chip}</td><td className="mono">{a.vid}:{a.pid}</td><td>{a.port??'—'}</td>
    <td>{a.driver==='ok'?'✓ '+tr('працює'):a.driver==='missing'?<>{'✗ '+tr('не встановлено')} <button onClick={()=>void open(a.chip)}>{tr('Сторінка драйвера')}</button></>:'⚠ '+tr('помилка пристрою: перепідключіть кабель')}</td></tr>)}
  </tbody></table>:<p>{tr('Адаптерів не знайдено. Перевірте кабель: деякі кабелі USB лише заряджають, без даних.')}</p>)}
 </details>;
}
