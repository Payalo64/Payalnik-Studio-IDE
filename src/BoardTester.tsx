import {useEffect,useRef,useState} from 'react';
import {invoke,isTauri} from '@tauri-apps/api/core';
import {boards,type BoardId} from './boards';
import {tr} from './i18n';
import {errorMessage} from './messages';
import {useConfirm} from './ConfirmDialog';
import type {ToolsStatus} from './DependencyPanel';
import {PORT_CHOSEN,identified,mismatchWarning,portLabel,type PortInfo} from './boardDetect';
import {withLiveLog} from './buildLog';
import {TESTER_BAUD,feedTester,pinVerdict,testerCommand,testerPlan,testerSketch,testerState,testerSupported,type PinVerdict,type TesterState} from './boardTester';
import {hex,modulesAt} from './i2cAddresses';

const VERDICT:Record<PinVerdict,{text:string;cls:string}>={
 free:{text:'вільний — нічого не тягне',cls:'ok'},high:{text:'тримається HIGH (підтяжка на платі, вихід модуля, кнопка до 3V3)',cls:'warn'},
 low:{text:'тримається LOW (з’єднано з GND, натиснута кнопка, навантаження або замикання)',cls:'bad'},
 pulledUp:{text:'HIGH з підтяжкою — вільний або тягнеться вгору',cls:'ok'},unknown:{text:'без внутрішніх підтяжок — видно лише рівень',cls:''},
};

/**
 * «Тестер плати»: flashes a stand-alone test sketch, then shows every free pin (what pulls it),
 * ADC values and the I²C devices found, and can blink a pin to find it with an LED or a meter.
 * Useful before wiring a project, or when something on the board behaves oddly.
 */
export function BoardTester({board,bus}:{board:BoardId;bus?:{sda:number;scl:number}}){
 const [ports,setPorts]=useState<string[]>([]),[port,setPort]=useState(''),[portInfo,setPortInfo]=useState<Record<string,PortInfo>>({});
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[live,setLive]=useState(false);
 const [state,setState]=useState<TesterState>(testerState());
 const [ask,confirmDialog]=useConfirm();
 const timer=useRef(0);
 const plan=testerPlan(board,bus),supported=testerSupported(board);
 async function refresh(){try{const info=await invoke<PortInfo[]>('port_details'),list=info.map(x=>x.name);setPorts(list);setPortInfo(Object.fromEntries(info.map(x=>[x.name,x])));if(!list.includes(port))setPort(list[0]??'');}catch(e){setMessage(errorMessage(e));}}
 useEffect(()=>{if(isTauri())void refresh();return ()=>{void stop();};},[]);
 useEffect(()=>{const follow=(e:Event)=>{const p=(e as CustomEvent<string>).detail;if(p&&!timer.current){setPort(p);setPorts(l=>l.includes(p)?l:[...l,p]);}};window.addEventListener(PORT_CHOSEN,follow);return ()=>window.removeEventListener(PORT_CHOSEN,follow);},[]);

 async function stop(){
  if(timer.current){window.clearInterval(timer.current);timer.current=0;try{await invoke('debug_close');}catch{/* not open */}}
  setLive(false);
 }
 async function connect(){
  await stop();if(!port)return;
  try{
   await invoke('debug_open',{port,baud:TESTER_BAUD,reset:boards[board].platform==='atmelavr'});
   setState(testerState());setLive(true);setMessage(tr('Читаю плату… Перший результат — за 2–3 с.'));
   const decoder=new TextDecoder();
   timer.current=window.setInterval(async()=>{
    try{const bytes=new Uint8Array(await invoke<ArrayBuffer>('debug_read'));if(bytes.length)setState(s=>feedTester(s,decoder.decode(bytes,{stream:true})));}
    catch(e){setMessage(errorMessage(e));void stop();}
   },100);
  }catch(e){setMessage(errorMessage(e));}
 }
 const send=async(c:'B'|'S'|'I',a=0)=>{try{await invoke('debug_write',{frame:testerCommand(c,a)});}catch(e){setMessage(errorMessage(e));}};
 async function flash(){
  const mismatch=port?mismatchWarning(port,identified.get(port)??portInfo[port]?.guess,board):null;
  if(mismatch&&!await ask(mismatch+tr('\n\nПрошити все одно?'),tr('Прошити')))return;
  if(!port||!await ask(tr('Записати тестер на {0}? Поточну програму на платі буде замінено — після перевірки прошийте проєкт знову. Від’єднайте від пінів усе, що не можна подавати 3,3/5 В під час миготіння.',port),tr('Записати')))return;
  setBusy(true);await stop();
  try{
   const tools=await invoke<ToolsStatus>('tools_status').catch(()=>null);
   const backend=boards[board].cliOnly||(tools&&!tools.pio.version&&tools.arduino_cli.version)?'arduino-cli':'platformio';
   const r=await withLiveLog(tr('Збирання та запис тестера…'),setMessage,()=>invoke<{success:boolean;log:string}>('firmware_build',{board,code:testerSketch(board,bus),port,display:false,backend,exportArtifacts:false}));
   if(r.success){setMessage(tr('Тестер записано.'));await connect();}else setMessage(tr('Помилка')+'\n'+r.log.slice(-2000));
  }catch(e){setMessage(errorMessage(e));}finally{setBusy(false);}
 }

 const rows=[...state.pins.values()].sort((a,b)=>a.pin-b.pin);
 return <section className="tester">
  {confirmDialog}
  <h3>{tr('Тестер плати')}</h3>
  <p>{tr('Окрема прошивка для перевірки плати без проєкту: показує, що тягне кожен вільний пін (підтяжки, замикання на GND, натиснуті кнопки), значення АЦП і знайдені пристрої I²C; будь-який пін можна змусити блимати, щоб знайти його світлодіодом або мультиметром.')}</p>
  {!supported?<p className="hint">{tr('ATtiny85 не має послідовного порту — тестер на ньому не працює.')}</p>:!isTauri()?<p className="hint">{tr('Тестер працює в настільній версії.')}</p>:<>
   <div className="debug-bar">
    <select aria-label={tr('Порт')} value={port} onChange={e=>setPort(e.target.value)} disabled={live||busy}>{ports.map(p=><option key={p} value={p}>{portLabel(p,portInfo[p],identified.get(p))}</option>)}</select>
    <button onClick={()=>void refresh()} disabled={live||busy}>{tr('Оновити COM')}</button>
    <button onClick={()=>void flash()} disabled={!port||busy}>{tr('Записати тестер')}</button>
    {live?<button onClick={()=>void stop()}>{tr('Зупинити')}</button>:<button onClick={()=>void connect()} disabled={!port||busy}>{tr('Читати (тестер уже записано)')}</button>}
    {live&&<button onClick={()=>void send('I')}>{tr('Сканувати I²C')}</button>}
    {live&&state.blink>=0&&<button onClick={()=>void send('S')}>{tr('Зупинити миготіння GPIO {0}',state.blink)}</button>}
   </div>
   <p className="hint">{tr('Не перевіряються: ')}{plan.skipped.map(s=>s.pin+(s.why==='link'?' (USB/UART)':' (I²C)')).join(', ')||'—'}{plan.sda!==undefined?tr(' · I²C на SDA {0}, SCL {1}',plan.sda,plan.scl!):''}</p>
  </>}
  {message&&<pre className="tester-msg">{message}</pre>}
  {state.board&&state.board!==board&&<p className="calc-warn">⚠ {tr('На платі тестер для «{0}», а в проєкті вибрано іншу плату.',state.board)}</p>}
  {state.i2c&&<div className="tester-i2c"><b>I²C:</b> {state.i2c.length?state.i2c.map(a=><span key={a} title={modulesAt(a).map(m=>tr(m.name)).join(', ')}>{hex(a)}{modulesAt(a).length?' — '+modulesAt(a).slice(0,3).map(m=>tr(m.name)).join(' / '):''}</span>):tr('нічого не знайдено (перевірте живлення модуля, SDA/SCL і підтяжки)')}</div>}
  {rows.length>0&&<table className="tester-table"><thead><tr><th>GPIO</th><th>{tr('з підтяжкою вгору')}</th><th>{tr('з підтяжкою вниз')}</th><th>{tr('без підтяжок')}</th><th>ADC</th><th>{tr('Що це означає')}</th><th/></tr></thead>
   <tbody>{rows.map(r=>{const v=VERDICT[pinVerdict(r)];const lvl=(x:number|null)=>x===null?'—':x?'HIGH':'LOW';
    return <tr key={r.pin} className={'tester-'+v.cls}><td>{r.pin}</td><td>{lvl(r.up)}</td><td>{lvl(r.down)}</td><td>{lvl(r.plain)}</td><td>{r.adc??''}</td><td>{tr(v.text)}{boards[board].caution.includes(r.pin)?' · '+tr('пін завантаження/USB — перевірте плату'):''}</td>
     <td>{live&&r.up!==null&&<button className="link-button" onClick={()=>void send('B',r.pin)}>{state.blink===r.pin?tr('блимає'):tr('блимати')}</button>}</td></tr>;})}</tbody></table>}
  {live&&<p className="hint">{tr('Оновлюється кожні 2 с ({0}). Натискайте кнопки або торкайтеся пінів — значення зміняться.',state.scans)}</p>}
 </section>;
}
