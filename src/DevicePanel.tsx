import {useEffect,useRef,useState} from 'react';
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
import {TOOLS_CHANGED} from './DependencyPanel';
import {withLiveLog} from './buildLog';
import {describeGuess,fitsBoard,guessedBoards,mismatchWarning,newPorts,portLabel,PORT_CHOSEN,identified,type BoardGuess,type PortInfo} from './boardDetect';
type Artifact={name:string;size:number};
/** Firmware bytes travel as a raw IPC buffer, not as a JSON array of numbers. */
const artifactBytes=async(name:string)=>new Uint8Array(await invoke<ArrayBuffer>('firmware_artifact',{name}));
function saveFile(name:string,blob:Blob){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function DevicePanel({board,project,getSketch,withDisplay=false,onBoard}:{board:BoardId;project?:Project;getSketch:()=>string|Promise<string>;withDisplay?:boolean;onBoard?:(b:BoardId)=>void}){
 const [ports,setPorts]=useState<string[]>([]),[port,setPort]=useState(''),[busy,setBusy]=useState(false),[log,setLog]=useState(''),[baud,setBaud]=useState(115200);
 const [artifacts,setArtifacts]=useState<Artifact[]>([]);
 const [exportInfo,setExportInfo]=useState('');
 const [emulation,setEmulation]=useState<AvrResult[]|null>(null);
 // Results of the last build belong to its board: another board (or project) clears them.
 const builtFor=useRef(board);
 useEffect(()=>{if(builtFor.current===board)return;builtFor.current=board;setArtifacts([]);setEmulation(null);setLog('');},[board]);
 // Wi-Fi update target, offered when the project's web panel enables OTA on an ESP board.
 const otaReady=project?.web?.ota===true&&(boards[board].platform==='espressif32'||boards[board].platform==='espressif8266')&&!withDisplay;
 const [otaHost,setOtaHost]=useState(()=>(project?.web?.hostname??'payalnik')+'.local');
 const [ask,confirmDialog]=useConfirm();
 const [backend,setBackend]=useState<'platformio'|'arduino-cli'>('platformio');
 // Without PlatformIO the studio builds with Arduino CLI when it is there (e.g. installed by the studio).
 // Pick the compiler that is installed; checked again when the Libraries tab installs a tool.
 useEffect(()=>{if(!isTauri())return;
  const check=()=>void invoke<ToolsStatus>('tools_status').then(t=>{if(!t.pio.version&&t.arduino_cli.version)setBackend('arduino-cli');else if(t.pio.version&&!t.arduino_cli.version)setBackend('platformio');}).catch(()=>{});
  check();window.addEventListener(TOOLS_CHANGED,check);return ()=>window.removeEventListener(TOOLS_CHANGED,check);},[]);
 const cliOnly=boards[board].cliOnly===true;
 // Serial ports, polled every 2 s: a board plugged in gets selected, and its USB ids may already
 // tell what it is. «Визначити плату» asks the bootloader (the board restarts; nothing is written).
 const [found,setFound]=useState<Record<string,BoardGuess>>({});
 const [portInfo,setPortInfo]=useState<Record<string,PortInfo>>({});
 useEffect(()=>{if(port&&port!==OTA_PORT)window.dispatchEvent(new CustomEvent(PORT_CHOSEN,{detail:port}));},[port]);
 const [detectInfo,setDetectInfo]=useState('');
 const known=useRef<string[]|null>(null);
 useEffect(()=>{
  if(!isTauri())return;
  let stop=false;
  async function poll(){
   try{
    const list=await invoke<PortInfo[]>('port_details');if(stop)return;
    const names=list.map(x=>x.name),before=known.current;known.current=names;
    setPorts(names);setPortInfo(Object.fromEntries(list.map(x=>[x.name,x])));
    setFound(old=>{const next:Record<string,BoardGuess>={};for(const x of list){const g=old[x.name]??x.guess;if(g)next[x.name]=g;}return next;});
    const added=before?newPorts(before,names):[];
    if(added.length){const x=list.find(i=>i.name===added[0])!;setPort(added[0]);setDetectInfo(x.guess?describeGuess(added[0],x.guess):tr('Підключено {0}. Натисніть «Визначити плату», щоб дізнатися, яка це плата.',added[0]));}
    else setPort(old=>old===OTA_PORT||names.includes(old)?old:'');
   }catch{/* the list stays as it was */}
  }
  void poll();
  const t=window.setInterval(()=>{if(!document.hidden)void poll();},2000);
  return ()=>{stop=true;window.clearInterval(t);};
 },[]);
 async function identify(){
  if(!port||port===OTA_PORT||!await ask(tr('Плата на {0} перезапуститься; програму на ній не буде змінено. Визначити?',port),tr('Визначити')))return;
  await run(async()=>{
   setDetectInfo(tr('Опитування завантажувача…'));
   const g=await invoke<BoardGuess|null>('identify_board',{port});
   if(!g){setDetectInfo(tr('{0}: плата не відповіла. Перевірте, що кабель передає дані, і закрийте інші програми, які тримають порт.',port));return;}
   setFound(old=>({...old,[port]:g}));identified.set(port,g);setDetectInfo(describeGuess(port,g));
  });
 }
 const guess=port?found[port]:undefined;
 const suggestion=guess&&!fitsBoard(guess,board)?guessedBoards(guess)[0]:undefined;
 const compiler=withDisplay?'platformio':cliOnly?'arduino-cli':backend;
 async function run(fn:()=>Promise<void>){setBusy(true);try{await fn();}catch(e){if(!(e instanceof Error&&e.message==='Cancelled'))setLog(errorMessage(e));}finally{setBusy(false);}}
 async function compile(upload:boolean){await run(async()=>{const code=await getSketch();const libs=[...new Set((project?.modules??[]).flatMap(m=>m.libs))];if(libs.length&&compiler==='platformio'&&!await ask(tr('Власні модулі додають бібліотеки PlatformIO: {0}. Їх буде завантажено з реєстру PlatformIO; бібліотека може виконувати власні скрипти під час збирання. Збирати?',libs.join(', ')),tr('Збирати')))return;const mismatch=upload&&port!==OTA_PORT?mismatchWarning(port,found[port],board):null;if(mismatch&&!await ask(mismatch+tr('\n\nПрошити все одно?'),tr('Прошити')))return;if(upload&&(!port||!await ask(tr('Записати прошивку на ')+(port===OTA_PORT?otaHost:port)+tr('? Поточну програму на платі буде замінено.'),tr('Записати'))))return;setArtifacts([]);setExportInfo('');setEmulation(null);setLog(compiler+tr(': виконання…'));const wifi=upload&&port===OTA_PORT;const r=await withLiveLog(compiler+tr(': виконання…'),setLog,()=>invoke<{success:boolean;log:string;artifacts:Artifact[]}>('firmware_build',{board,code,port:upload&&!wifi?port:null,display:withDisplay,backend:compiler,exportArtifacts:!upload,otaHost:wifi?otaHost.trim():null,otaPassword:wifi?loadWebSecrets().otaPassword??'':null,buildForPort:!upload&&port&&port!==OTA_PORT?port:null}));setLog((r.success?tr('Успішно'):tr('Помилка'))+'\n'+r.log);setArtifacts(r.artifacts??[]);});}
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
 return <div className="device-panel">{confirmDialog}<UsbDrivers/>{detectInfo&&<p className="hint board-detect" role="status">{detectInfo}{suggestion&&<> {tr('В проєкті обрано {0}.',boards[board].name)} {onBoard&&<button onClick={()=>{onBoard(suggestion);setDetectInfo(describeGuess(port,guess!));}}>{tr('Обрати {0}',boards[suggestion].name)}</button>}</>}</p>}<select aria-label={tr('Компілятор')} disabled={busy||withDisplay||cliOnly} title={cliOnly?tr('Ця плата збирається лише через Arduino CLI (ядро lgt8fx)'):undefined} value={compiler} onChange={e=>setBackend(e.target.value as typeof backend)}><option value="platformio">PlatformIO</option><option value="arduino-cli">Arduino CLI</option></select><select value={port} onChange={e=>setPort(e.target.value)} disabled={busy}><option value="">{tr('Оберіть порт')}</option>{ports.map(p=><option key={p} value={p}>{portLabel(p,portInfo[p],found[p])}</option>)}{otaReady&&<option value={OTA_PORT}>{tr('Wi-Fi (OTA)')}</option>}</select><button disabled={busy||!port||port===OTA_PORT} title={tr('Запитати завантажувач плати, який у неї чип. Програму на платі не буде змінено.')} onClick={()=>void identify()}>{tr('Визначити плату')}</button>{port===OTA_PORT&&<input aria-label={tr('Адреса плати')} title={tr('ім’я.local або IP-адреса')} style={{width:170}} value={otaHost} onChange={e=>setOtaHost(e.target.value)}/>}<button disabled={busy} onClick={()=>compile(false)}>{tr('Компілювати')}</button><button disabled={busy||!port} onClick={()=>compile(true)}>{tr('Прошити')}</button><select value={baud} onChange={e=>setBaud(Number(e.target.value))}>{[9600,19200,38400,57600,115200,230400,460800,921600].map(b=><option key={b}>{b}</option>)}</select><button disabled={busy||!port} onClick={()=>run(async()=>{const s=await invoke<string>('serial_read',{port,baud});setLog(old=>(old+'\n'+(s||tr('[немає даних]'))).slice(-50000));})}>{tr('Читати COM')}</button><button disabled={busy} onClick={()=>setLog('')}>{tr('Очистити')}</button><button disabled={!log||busy} onClick={()=>saveFile('build.log',new Blob([log],{type:'text/plain'}))}>{tr('Зберегти журнал')}</button><pre>{log}</pre>{artifacts.length>0&&<section><h3>{tr('Результати останньої компіляції')}</h3>{AVR_BOARDS.includes(board)&&artifacts.some(f=>f.name.endsWith('.hex'))&&project?.scenarios?.length?<div className="emulation"><button disabled={busy} onClick={()=>void emulate()}>{tr('Сценарії на емуляторі ATmega328P')}</button>{emulation&&<ul>{emulation.map((r,i)=><li key={i} className={r.status}>{r.status==='passed'?'✓':r.status==='failed'?'✗':'–'} {r.name}{r.status==='passed'?' · '+tr('перевірок пінів: {0}',r.checks):''}{r.notes.length?' · '+r.notes.join('; '):''}</li>)}</ul>}</div>:null}<p>{tr('Файли можуть містити окремі сегменти прошивки. Не використовуйте їх без відповідної карти адрес.')}</p>{artifacts.map(f=><div key={f.name}><button onClick={async()=>{try{saveFile(f.name,new Blob([await artifactBytes(f.name)],{type:'application/octet-stream'}));}catch(e){setExportInfo(String(e));}}}>{f.name} ({f.size} bytes)</button></div>)}<button onClick={checksums}>SHA-256</button></section>}<p role="status">{exportInfo}</p></div>;
}
