import {useEffect,useState} from 'react';
import {tr} from './i18n';
import {invoke,isTauri} from '@tauri-apps/api/core';
import {UsbDrivers} from './UsbDrivers';
import {loadWebSecrets} from './webSecrets';
const OTA_PORT='ota:wifi';
import {runScenarioOnAvr,AVR_BOARDS,type AvrResult} from './avrEmulator';
import type {Project} from './core';
import {boards,type BoardId} from './boards';
import {useConfirm} from './ConfirmDialog';
import {errorMessage} from './messages';
import type {ToolsStatus} from './DependencyPanel';
type Artifact={name:string;size:number};
/** Firmware bytes travel as a raw IPC buffer, not as a JSON array of numbers. */
const artifactBytes=async(name:string)=>new Uint8Array(await invoke<ArrayBuffer>('firmware_artifact',{name}));
function saveFile(name:string,blob:Blob){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function DevicePanel({board,project,getSketch,withDisplay=false}:{board:BoardId;project?:Project;getSketch:()=>string|Promise<string>;withDisplay?:boolean}){
 const [ports,setPorts]=useState<string[]>([]),[port,setPort]=useState(''),[busy,setBusy]=useState(false),[log,setLog]=useState(''),[baud,setBaud]=useState(115200);
 const [artifacts,setArtifacts]=useState<Artifact[]>([]);
 const [exportInfo,setExportInfo]=useState('');
 const [emulation,setEmulation]=useState<AvrResult[]|null>(null);
 // Wi-Fi update target, offered when the project's web panel enables OTA on an ESP board.
 const otaReady=project?.web?.ota===true&&(boards[board].platform==='espressif32'||boards[board].platform==='espressif8266')&&!withDisplay;
 const [otaHost,setOtaHost]=useState(()=>(project?.web?.hostname??'payalnik')+'.local');
 const [ask,confirmDialog]=useConfirm();
 const [backend,setBackend]=useState<'platformio'|'arduino-cli'>('platformio');
 // Without PlatformIO the studio builds with Arduino CLI when it is there (e.g. installed by the studio).
 useEffect(()=>{if(!isTauri())return;invoke<ToolsStatus>('tools_status').then(t=>{if(!t.pio.version&&t.arduino_cli.version)setBackend('arduino-cli');}).catch(()=>{});},[]);
 const cliOnly=boards[board].cliOnly===true;
 const compiler=withDisplay?'platformio':cliOnly?'arduino-cli':backend;
 async function run(fn:()=>Promise<void>){setBusy(true);try{await fn();}catch(e){if(!(e instanceof Error&&e.message==='Cancelled'))setLog(errorMessage(e));}finally{setBusy(false);}}
 async function compile(upload:boolean){await run(async()=>{const code=await getSketch();if(upload&&(!port||!await ask(tr('Записати прошивку на ')+(port===OTA_PORT?otaHost:port)+tr('? Поточну програму на платі буде замінено.'),tr('Записати'))))return;setArtifacts([]);setExportInfo('');setEmulation(null);setLog(compiler+tr(': виконання…'));const wifi=upload&&port===OTA_PORT;const r=await invoke<{success:boolean;log:string;artifacts:Artifact[]}>('firmware_build',{board,code,port:upload&&!wifi?port:null,display:withDisplay,backend:compiler,exportArtifacts:!upload,otaHost:wifi?otaHost.trim():null,otaPassword:wifi?loadWebSecrets().otaPassword??'':null});setLog((r.success?tr('Успішно'):tr('Помилка'))+'\n'+r.log);setArtifacts(r.artifacts??[]);});}
 /** Replays the project's scenarios on the just-built firmware.hex in the ATmega328P emulator. */
 async function emulate(){
  const hex=artifacts.find(f=>f.name.endsWith('.hex'));if(!hex||!project?.scenarios?.length)return;
  await run(async()=>{
   const text=new TextDecoder().decode(await artifactBytes(hex.name)),out:AvrResult[]=[];
   for(const s of project.scenarios!){out.push(runScenarioOnAvr(project,s,text));setEmulation([...out]);await new Promise(r=>window.setTimeout(r,0));}
  });
 }
 async function checksums(){
  try{const lines=await Promise.all(artifacts.map(async f=>{const digest=await crypto.subtle.digest('SHA-256',await artifactBytes(f.name));return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')+'  '+f.name;}));saveFile('SHA256SUMS.txt',new Blob([lines.join('\n')+'\n'],{type:'text/plain'}));setExportInfo(tr('Контрольні суми сформовано'));}catch(e){setExportInfo(String(e));}
 }
 if(!isTauri())return <p>{tr('Компіляція та COM-порти доступні в настільній версії.')}</p>;
 return <div className="device-panel">{confirmDialog}<UsbDrivers/><select aria-label={tr('Компілятор')} disabled={busy||withDisplay||cliOnly} title={cliOnly?tr('Ця плата збирається лише через Arduino CLI (ядро lgt8fx)'):undefined} value={compiler} onChange={e=>setBackend(e.target.value as typeof backend)}><option value="platformio">PlatformIO</option><option value="arduino-cli">Arduino CLI</option></select><button disabled={busy} onClick={()=>run(async()=>{const p=await invoke<string[]>('list_ports');setPorts(p);setPort(old=>p.includes(old)?old:p[0]??'');})}>{tr('Оновити COM')}</button><select value={port} onChange={e=>setPort(e.target.value)} disabled={busy}><option value="">{tr('Оберіть порт')}</option>{ports.map(p=><option key={p}>{p}</option>)}{otaReady&&<option value={OTA_PORT}>{tr('Wi-Fi (OTA)')}</option>}</select>{port===OTA_PORT&&<input aria-label={tr('Адреса плати')} title={tr('ім’я.local або IP-адреса')} style={{width:170}} value={otaHost} onChange={e=>setOtaHost(e.target.value)}/>}<button disabled={busy} onClick={()=>compile(false)}>{tr('Компілювати')}</button><button disabled={busy||!port} onClick={()=>compile(true)}>{tr('Прошити')}</button><select value={baud} onChange={e=>setBaud(Number(e.target.value))}>{[9600,19200,38400,57600,115200,230400,460800,921600].map(b=><option key={b}>{b}</option>)}</select><button disabled={busy||!port} onClick={()=>run(async()=>{const s=await invoke<string>('serial_read',{port,baud});setLog(old=>(old+'\n'+(s||tr('[немає даних]'))).slice(-50000));})}>{tr('Читати COM')}</button><button disabled={busy} onClick={()=>setLog('')}>{tr('Очистити')}</button><button disabled={!log||busy} onClick={()=>saveFile('build.log',new Blob([log],{type:'text/plain'}))}>{tr('Зберегти журнал')}</button><pre>{log}</pre>{artifacts.length>0&&<section><h3>{tr('Результати останньої компіляції')}</h3>{AVR_BOARDS.includes(board)&&artifacts.some(f=>f.name.endsWith('.hex'))&&project?.scenarios?.length?<div className="emulation"><button disabled={busy} onClick={()=>void emulate()}>{tr('Сценарії на емуляторі ATmega328P')}</button>{emulation&&<ul>{emulation.map((r,i)=><li key={i} className={r.status}>{r.status==='passed'?'✓':r.status==='failed'?'✗':'–'} {r.name}{r.status==='passed'?' · '+tr('перевірок пінів: {0}',r.checks):''}{r.notes.length?' · '+r.notes.join('; '):''}</li>)}</ul>}</div>:null}<p>{tr('Файли можуть містити окремі сегменти прошивки. Не використовуйте їх без відповідної карти адрес.')}</p>{artifacts.map(f=><div key={f.name}><button onClick={async()=>{try{saveFile(f.name,new Blob([await artifactBytes(f.name)],{type:'application/octet-stream'}));}catch(e){setExportInfo(String(e));}}}>{f.name} ({f.size} bytes)</button></div>)}<button onClick={checksums}>SHA-256</button></section>}<p role="status">{exportInfo}</p></div>;
}
