import {useEffect,useRef,useState} from 'react';
import {BLE_CHANGES,BLE_CONFIG,BLE_SERVICE,BLE_SET,BLE_STATE,decodeChanges,decodeState,encodeSet,parseBleConfig,type BleClientConfig,type BleClientWidget} from './ble';
import {tr} from './i18n';

/**
 * Phone remote for the BLE panel (opened as «…/?ble»): Web Bluetooth in Chrome (Android, desktop)
 * or the Bluefy browser (iPhone). Reading the description makes the phone pair: it asks for the
 * 6-digit passkey once and remembers the board.
 */
type Char={value?:DataView;readValue():Promise<DataView>;writeValue(v:ArrayBufferView):Promise<void>;startNotifications():Promise<Char>;addEventListener(t:'characteristicvaluechanged',f:(e:Event)=>void):void};
type Service={getCharacteristic(uuid:string):Promise<Char>};
type Gatt={connected:boolean;connect():Promise<Gatt>;disconnect():void;getPrimaryService(uuid:string):Promise<Service>};
type Device={name?:string;gatt?:Gatt;addEventListener(t:'gattserverdisconnected',f:()=>void):void};
type Bluetooth={requestDevice(o:{filters:{services:string[]}[]}):Promise<Device>};
const bluetooth=()=>(navigator as Navigator&{bluetooth?:Bluetooth}).bluetooth;
const HISTORY=120;

export function BleRemote(){
 const [config,setConfig]=useState<BleClientConfig|null>(null);
 const [values,setValues]=useState<number[]>([]);
 const [history,setHistory]=useState<number[][]>([]);
 const [status,setStatus]=useState('');
 const [connected,setConnected]=useState(false);
 const latest=useRef<number[]>([]);
 const device=useRef<Device|null>(null),setChar=useRef<Char|null>(null),queue=useRef<Promise<unknown>>(Promise.resolve());
 useEffect(()=>{document.title=config?.t??'Payalnik BLE';},[config]);
 function record(next:number[]){setHistory(h=>[...h.slice(-(HISTORY-1)),next]);}
 async function open(d:Device){
  setStatus(tr('Підключення… Якщо телефон попросить код спарювання, введіть шість цифр з налаштувань проєкту.'));
  const gatt=await d.gatt!.connect();
  const svc=await gatt.getPrimaryService(BLE_SERVICE);
  const cfg=parseBleConfig(new TextDecoder().decode(await (await svc.getCharacteristic(BLE_CONFIG)).readValue()));
  const state=decodeState(await (await svc.getCharacteristic(BLE_STATE)).readValue());
  setChar.current=cfg.ro?null:await svc.getCharacteristic(BLE_SET);
  const ch=await svc.getCharacteristic(BLE_CHANGES);
  ch.addEventListener('characteristicvaluechanged',e=>{
   const v=(e.target as unknown as Char).value;if(!v)return;
   const next=[...latest.current];for(const [i,x] of decodeChanges(v))if(i<next.length)next[i]=x;
   latest.current=next;setValues(next);record(next);
  });
  await ch.startNotifications();
  latest.current=state;setConfig(cfg);setValues(state);setHistory([state]);setConnected(true);setStatus('');
 }
 async function connect(){
  const bt=bluetooth();if(!bt)return;
  try{
   const d=device.current??await bt.requestDevice({filters:[{services:[BLE_SERVICE]}]});
   if(!device.current){device.current=d;d.addEventListener('gattserverdisconnected',()=>{setConnected(false);setStatus(tr('Зв’язок втрачено'));});}
   await open(d);
  }catch(e){setConnected(false);setStatus(e instanceof Error&&e.name==='NotFoundError'?'':tr('Не вдалося підключитися: {0}',e instanceof Error?e.message:String(e)));}
 }
 function write(i:number,x:number){
  const c=setChar.current;if(!c||!connected)return;
  const next=[...latest.current];next[i]=x;latest.current=next;setValues(next);
  queue.current=queue.current.then(()=>c.writeValue(encodeSet(i,x))).catch(e=>setStatus(tr('Не записано: {0}',e instanceof Error?e.message:String(e))));
 }
 if(!bluetooth())return <main className="ble-remote"><h1>Payalnik BLE</h1><p>{tr('Цей браузер не підтримує Bluetooth. Відкрийте сторінку в Chrome на Android чи комп’ютері або в браузері Bluefy на iPhone.')}</p></main>;
 return <main className="ble-remote">
  <h1>{config?.t??'Payalnik BLE'}</h1>
  {!connected&&<button className="ble-connect" onClick={()=>void connect()}>{device.current?tr('Підключити знову'):tr('Підключити плату')}</button>}
  {status&&<p role="status">{status}</p>}
  {config&&<div className={connected?'':'ble-offline'}>{config.w.map((w,n)=><Widget key={n} w={w} values={values} history={history} readOnly={!!config.ro||!connected} onWrite={write}/>)}</div>}
  {connected&&<button onClick={()=>device.current?.gatt?.disconnect()}>{tr('Відключити')}</button>}
 </main>;
}

function Widget({w,values,history,readOnly,onWrite}:{w:BleClientWidget;values:number[];history:number[][];readOnly:boolean;onWrite:(i:number,x:number)=>void}){
 const v=values[w.i]??0,unit=w.u?' '+w.u:'';
 const [draft,setDraft]=useState<number|null>(null);
 switch(w.k){
  case 'switch':return <div className="card"><span>{w.l}</span><button aria-pressed={v!==0} disabled={readOnly} onClick={()=>onWrite(w.i,v?0:1)}>{v?tr('Увімкнено'):tr('Вимкнено')}</button></div>;
  case 'button':return <div className="card"><button className="ble-hold" disabled={readOnly} onPointerDown={()=>onWrite(w.i,1)} onPointerUp={()=>onWrite(w.i,0)} onPointerLeave={()=>{if(v)onWrite(w.i,0);}}>{w.l}</button></div>;
  case 'slider':return <div className="card"><span>{w.l}: {draft??round(v)}{unit}</span><input type="range" min={w.min} max={w.max} step={w.step??'any'} disabled={readOnly} value={draft??v} onChange={e=>setDraft(Number(e.target.value))} onPointerUp={()=>{if(draft!==null){onWrite(w.i,draft);setDraft(null);}}} onKeyUp={()=>{if(draft!==null){onWrite(w.i,draft);setDraft(null);}}}/></div>;
  case 'value':return <div className="card"><span>{w.l}</span><b>{w.b?(v?tr('Так'):tr('Ні')):round(v)+unit}</b></div>;
  case 'chart':return <div className="card"><span>{w.l}: {round(v)}{unit}</span><Spark points={history.map(h=>h[w.i]??0)} setpoint={w.s===undefined?undefined:history.map(h=>h[w.s!]??0)}/></div>;
 }
}
const round=(x:number)=>Math.abs(x)>=100?x.toFixed(0):Math.abs(x)>=10?x.toFixed(1):x.toFixed(2);
function Spark({points,setpoint}:{points:number[];setpoint?:number[]}){
 const all=[...points,...(setpoint??[])],lo=Math.min(...all,0),hi=Math.max(...all,1);
 const path=(p:number[])=>p.map((y,i)=>(i?'L':'M')+(300*i/Math.max(1,HISTORY-1)).toFixed(1)+','+(80-76*(y-lo)/(hi-lo||1)-2).toFixed(1)).join('');
 return <svg viewBox="0 0 300 80" className="ble-spark">{setpoint&&<path d={path(setpoint)} className="sp"/>}<path d={path(points)}/></svg>;
}
