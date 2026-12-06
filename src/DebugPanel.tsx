import {createContext,useEffect,useRef,useState} from 'react';
import {invoke,isTauri} from '@tauri-apps/api/core';
import {generate,type Block,type Project} from './core';
import {boards,validateBoard,type BoardId} from './boards';
import {FrameParser,SnapshotAssembler,debugLayout,projectSignature,helloFrame,streamFrame,forceFrame,releaseFrame,DEBUG_BAUD,type DebugEntry} from './debugProtocol';
import {TracePanel} from './TracePanel';
import {appendFrame} from './trace';
import type {Frame} from './simulator';
import {tr} from './i18n';
import {errorMessage} from './messages';
import {useConfirm} from './ConfirmDialog';
import {loadWebSecrets} from './webSecrets';
import type {ToolsStatus} from './DependencyPanel';
import {PORT_CHOSEN,identified,mismatchWarning,portLabel,type PortInfo} from './boardDetect';
import {withLiveLog} from './buildLog';

/** Live values from the board, by block id, for the badges on the FBD canvas. */
export type LiveValues={values:Record<string,number|boolean>;forced:Set<string>};
export const LiveContext=createContext<LiveValues|null>(null);
export const formatLive=(v:number|boolean)=>typeof v==='boolean'?(v?'TRUE':'FALSE'):Math.abs(v)>=1000?v.toFixed(0):String(Math.round(v*100)/100);

type Status='idle'|'connecting'|'live'|'error';
const PERIODS=[20,50,100,250,500];

/**
 * «Відладка»: flashes the firmware built with live debugging, checks that the board runs exactly
 * this project (signature), streams block values (≥ 20 snapshots/s) and forces values without
 * reflashing. Values show on the FBD blocks and in the oscilloscope.
 */
export function DebugPanel({project,board,label,onLive}:{project:Project;board:BoardId;label:(b:Block)=>string;onLive:(v:LiveValues|null)=>void}){
 const [ports,setPorts]=useState<string[]>([]),[port,setPort]=useState(''),[portInfo,setPortInfo]=useState<Record<string,PortInfo>>({});
 const [status,setStatus]=useState<Status>('idle'),[message,setMessage]=useState('');
 const [period,setPeriod]=useState(50);
 const [values,setValues]=useState<number[]|null>(null);
 const [forced,setForced]=useState<Record<number,number>>({});
 const [edit,setEdit]=useState<Record<number,string>>({});
 const [history,setHistory]=useState<Frame[]>([]);
 const [rate,setRate]=useState(0);
 const [busy,setBusy]=useState(false);
 const [ask,confirmDialog]=useConfirm();
 const layout=useRef<DebugEntry[]>([]);
 const signature=useRef(0);
 const session=useRef<{timer:number;parser:FrameParser;asm:SnapshotAssembler|null;count:number;since:number}|null>(null);
 const limited=boards[board].limited===true;
 const current=debugLayout(project);

 async function refresh(){try{const info=await invoke<PortInfo[]>('port_details'),list=info.map(x=>x.name);setPorts(list);setPortInfo(Object.fromEntries(info.map(x=>[x.name,x])));if(!list.includes(port))setPort(list[0]??'');}catch(e){setMessage(errorMessage(e));}}
 useEffect(()=>{if(isTauri())void refresh();return ()=>{void stop();};},[]);
 // Follow the port chosen in the build bar while no debug session is open.
 useEffect(()=>{const follow=(e:Event)=>{const p=(e as CustomEvent<string>).detail;if(p&&!session.current){setPort(p);setPorts(l=>l.includes(p)?l:[...l,p]);}};window.addEventListener(PORT_CHOSEN,follow);return ()=>window.removeEventListener(PORT_CHOSEN,follow);},[]);
 const send=(f:Uint8Array)=>invoke('debug_write',{frame:Array.from(f)});

 async function stop(){
  const s=session.current;session.current=null;
  if(s){window.clearInterval(s.timer);try{await send(streamFrame(0));}catch{/* the board may be gone */}}
  try{await invoke('debug_close');}catch{/* not open */}
  setStatus('idle');setValues(null);setForced({});onLive(null);
 }
 async function connect(){
  await stop();if(!port)return;
  setStatus('connecting');setMessage(tr('Очікую відповіді плати…'));setHistory([]);
  try{
   await invoke('debug_open',{port,baud:DEBUG_BAUD,reset:false});
   const parser=new FrameParser(),expect=projectSignature(project);
   // An Arduino restarts when the port opens: keep asking for up to 5 s.
   let info:{signature:number;count:number;version:number}|null=null;
   for(let t=0;t<17&&!info;t++){
    await send(helloFrame());await new Promise(r=>window.setTimeout(r,300));
    const bytes=new Uint8Array(await invoke<ArrayBuffer>('debug_read'));
    for(const m of parser.push(bytes))if(m.type==='info')info=m;
   }
   if(!info)throw Error(tr('Плата не відповідає. Прошийте проєкт «з відладкою» і перевірте порт.'));
   if(info.signature!==expect||info.count!==current.length)throw Error(tr('У платі інший проєкт або інша версія схеми. Прошийте поточний проєкт з відладкою.'));
   layout.current=current;signature.current=expect;
   const s={timer:0,parser,asm:new SnapshotAssembler(info.count),count:0,since:performance.now()};
   session.current=s;
   await send(streamFrame(period));
   s.timer=window.setInterval(()=>void poll(),30);
   setStatus('live');setMessage('');
  }catch(e){setStatus('error');setMessage(errorMessage(e));try{await invoke('debug_close');}catch{/* not open */}}
 }
 async function poll(){
  const s=session.current;if(!s)return;
  let bytes:Uint8Array;
  try{bytes=new Uint8Array(await invoke<ArrayBuffer>('debug_read'));}catch(e){setMessage(errorMessage(e));await stop();setStatus('error');return;}
  for(const m of s.parser.push(bytes)){
   if(m.type==='ack')setForced(f=>{const n={...f};if(m.index===0xFFFF)return {};if(!m.forced)delete n[m.index];return n;});
   if(m.type!=='snapshot'||!s.asm)continue;
   const snap=s.asm.add(m);if(!snap)continue;
   s.count++;
   const now=performance.now();if(now-s.since>=1000){setRate(Math.round(s.count*1000/(now-s.since)));s.count=0;s.since=now;}
   setValues(snap.values);
   const frame:Frame={time:snap.millis,values:Object.fromEntries(layout.current.map((e,i)=>[e.id,e.type==='bool'?snap.values[i]!==0:snap.values[i]]))};
   setHistory(h=>appendFrame(h,frame));
  }
 }
 useEffect(()=>{
  if(status!=='live'||!values){return;}
  const v=Object.fromEntries(layout.current.map((e,i)=>[e.id,e.type==='bool'?values[i]!==0:values[i]]));
  onLive({values:v,forced:new Set(Object.keys(forced).map(i=>layout.current[Number(i)]?.id).filter(Boolean) as string[])});
 },[values,forced,status]);
 useEffect(()=>{if(status==='live')void send(streamFrame(period));},[period]);

 async function force(i:number,v:number){try{await send(forceFrame(i,v));setForced(f=>({...f,[i]:v}));}catch(e){setMessage(errorMessage(e));}}
 async function release(i:number|'all'){try{await send(releaseFrame(i));if(i==='all')setForced({});else setForced(f=>{const n={...f};delete n[i];return n;});}catch(e){setMessage(errorMessage(e));}}
 async function flash(){
  // The chip found on this port («Визначити плату» or USB ids) must fit the project's board.
  const mismatch=port?mismatchWarning(port,identified.get(port)??portInfo[port]?.guess,board):null;
  if(mismatch&&!await ask(mismatch+tr('\n\nПрошити все одно?'),tr('Прошити')))return;
  if(!port||!await ask(tr('Записати прошивку з відладкою на {0}? Поточну програму на платі буде замінено.',port),tr('Записати')))return;
  setBusy(true);await stop();setMessage(tr('Збирання та запис…'));
  try{
   validateBoard(project,board);
   // Same compiler choice as the build bar: PlatformIO when it is installed, otherwise Arduino CLI.
   const tools=await invoke<ToolsStatus>('tools_status').catch(()=>null);
   const backend=boards[board].cliOnly||(tools&&!tools.pio.version&&tools.arduino_cli.version)?'arduino-cli':'platformio';
   const r=await withLiveLog(tr('Збирання та запис…'),setMessage,()=>invoke<{success:boolean;log:string}>('firmware_build',{board,code:generate(project,{debug:true,web:project.web||project.ble?loadWebSecrets():undefined}),port,display:false,backend,exportArtifacts:false}));
   setMessage(r.success?tr('Прошивку записано. Підключіться до відладки.'):tr('Помилка')+'\n'+r.log.slice(-2000));
  }catch(e){setMessage(errorMessage(e));}finally{setBusy(false);}
 }

 if(!isTauri())return <div className="debug-panel"><h2>{tr('Відладка на залізі')}</h2><p>{tr('Відладка через USB доступна в настільній версії.')}</p></div>;
 return <div className="debug-panel">
  {confirmDialog}
  <h2>{tr('Відладка на залізі')}</h2>
  <p>{tr('Плата надсилає значення всіх блоків через USB; їх видно на схемі й в осцилографі. Форсування змінює значення в платі без перепрошивки й скидається кнопкою «Відпустити» або перезапуском.')}</p>
  {limited&&<p className="hint">{tr('ATtiny85 не має апаратного UART для відладки.')}</p>}
  <div className="debug-bar">
   <select aria-label={tr('Порт')} value={port} onChange={e=>setPort(e.target.value)} disabled={status==='live'||busy}>{ports.map(p=><option key={p} value={p}>{portLabel(p,portInfo[p],identified.get(p))}</option>)}</select>
   <button onClick={()=>void refresh()} disabled={status==='live'||busy}>{tr('Оновити COM')}</button>
   <button onClick={()=>void flash()} disabled={!port||busy||limited}>{tr('Прошити з відладкою')}</button>
   {status==='live'?<button onClick={()=>void stop()}>{tr('Зупинити')}</button>:<button onClick={()=>void connect()} disabled={!port||busy||limited||status==='connecting'}>{tr('Підключитися')}</button>}
   <label>{tr('Період')} <select value={period} onChange={e=>setPeriod(Number(e.target.value))}>{PERIODS.map(n=><option key={n} value={n}>{tr('{0} мс',n)}</option>)}</select></label>
   {status==='live'&&<span className="ok">● {tr('{0} знімків/с',rate)}{session.current?.parser.crcErrors?' · CRC: '+session.current.parser.crcErrors:''}</span>}
   {Object.keys(forced).length>0&&<button onClick={()=>void release('all')}>{tr('Відпустити все')}</button>}
  </div>
  {status==='live'&&projectSignature(project)!==signature.current&&<p className="hint">{tr('Схему змінено після прошивки: значення відповідають прошитій версії. Прошийте знову, щоб побачити зміни.')}</p>}
  {message&&<pre className={status==='error'?'bad':''}>{message}</pre>}
  {status==='live'&&values&&<table className="debug-table"><thead><tr><th>{tr('Блок')}</th><th>{tr('Значення')}</th><th>{tr('Форсування')}</th></tr></thead><tbody>
   {layout.current.map((e,i)=>{const b=project.blocks.find(x=>x.id===e.id);const v=e.type==='bool'?values[i]!==0:values[i];const isForced=Object.hasOwn(forced,i);return <tr key={e.id} className={isForced?'forced':''}>
    <td>{b?label(b):e.id}</td><td className="mono">{formatLive(v)}</td>
    <td>{e.type==='bool'?<><button onClick={()=>void force(i,1)}>TRUE</button><button onClick={()=>void force(i,0)}>FALSE</button></>
     :<><input type="number" step="any" style={{width:90}} aria-label={tr('Значення')} value={edit[i]??''} placeholder={String(Math.round(Number(v)*100)/100)} onChange={x=>setEdit(o=>({...o,[i]:x.target.value}))}/><button disabled={!Number.isFinite(Number(edit[i]))||edit[i]===undefined||edit[i]===''} onClick={()=>void force(i,Number(edit[i]))}>{tr('Задати')}</button></>}
     {isForced&&<button onClick={()=>void release(i)}>{tr('Відпустити')}</button>}</td></tr>;})}
  </tbody></table>}
  {history.length>0&&<TracePanel history={history} project={project} label={label} live/>}
 </div>;
}
