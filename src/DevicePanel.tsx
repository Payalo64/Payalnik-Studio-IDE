import {useState} from 'react';
import {invoke,isTauri} from '@tauri-apps/api/core';
import type {BoardId} from './boards';
export function DevicePanel({board,getSketch,withDisplay=false}:{board:BoardId;getSketch:()=>string;withDisplay?:boolean}){
 const [ports,setPorts]=useState<string[]>([]),[port,setPort]=useState(''),[busy,setBusy]=useState(false),[log,setLog]=useState(''),[baud,setBaud]=useState(115200);
 const [backend,setBackend]=useState<'platformio'|'arduino-cli'>('platformio');
 const compiler=withDisplay?'platformio':backend;
 async function run(fn:()=>Promise<void>){setBusy(true);try{await fn();}catch(e){setLog(String(e));}finally{setBusy(false);}}
 async function compile(upload:boolean){await run(async()=>{const code=getSketch();if(upload&&(!port||!window.confirm('Записати прошивку на '+port+'? Поточну програму буде замінено.')))return;setLog(compiler+': виконання…');const r=await invoke<{success:boolean;log:string}>('firmware_build',{board,code,port:upload?port:null,display:withDisplay,backend:compiler});setLog((r.success?'Успішно':'Помилка')+'\n'+r.log);});}
 if(!isTauri())return <p>Компіляція та COM-порти доступні в настільній версії.</p>;
 return <div className="device-panel"><select aria-label="Компілятор" disabled={busy||withDisplay} value={compiler} onChange={e=>setBackend(e.target.value as typeof backend)}><option value="platformio">PlatformIO</option><option value="arduino-cli">Arduino CLI</option></select><button disabled={busy} onClick={()=>run(async()=>{const p=await invoke<string[]>('list_ports');setPorts(p);setPort(old=>p.includes(old)?old:p[0]??'');})}>Оновити COM</button><select value={port} onChange={e=>setPort(e.target.value)} disabled={busy}><option value="">Оберіть порт</option>{ports.map(p=><option key={p}>{p}</option>)}</select><button disabled={busy} onClick={()=>compile(false)}>Компілювати</button><button disabled={busy||!port} onClick={()=>compile(true)}>Прошити</button><select value={baud} onChange={e=>setBaud(Number(e.target.value))}>{[9600,19200,38400,57600,115200,230400,460800,921600].map(b=><option key={b}>{b}</option>)}</select><button disabled={busy||!port} onClick={()=>run(async()=>{const s=await invoke<string>('serial_read',{port,baud});setLog(old=>(old+'\n'+(s||'[немає даних]')).slice(-50000));})}>Читати COM</button><button disabled={busy} onClick={()=>setLog('')}>Очистити</button><pre>{log}</pre></div>;
}
