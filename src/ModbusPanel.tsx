import {tr} from './i18n';
import {boards,validateModbusBoard,type BoardId} from './boards';
import type {Project} from './core';
import {defaultModbus,isIPv4,isModbusKind,MODBUS_TCP_PORT,MODBUS_BAUDS,MODBUS_DEFAULT,MODBUS_MAX_POINTS,MODBUS_SCALES,validateModbusConfig,writableBy,type ModbusConfig,type ModbusKind,type ModbusPoint,type ModbusTable,type ModbusType} from './modbus';
import {UART_FORMATS,type UartFormat} from './uart';
import {linkSuggestPins} from './pinMap';
import {errorMessage,localize} from './messages';

const TABLES:{t:ModbusTable;label:string}[]=[{t:'holding',label:'Holding (4x)'},{t:'input',label:'Input (3x)'},{t:'coil',label:'Coil (0x)'},{t:'discrete',label:'Discrete (1x)'}];
const isBit=(t:ModbusTable)=>t==='coil'||t==='discrete';

/** «Modbus RTU»: role, serial port, RS-485 direction pin and the point map (on the «Зв'язок» tab). */
export function ModbusPanel({board,project,onChange,onAdd}:{board:BoardId;project:Project;onChange:(c:ModbusConfig|undefined)=>void;onAdd:(kind:ModbusKind,point?:string)=>void}){
 const cfg=project.modbus,b=boards[board];
 if(!cfg)return <div className="link"><h3>Modbus</h3>
  <p className="hint">{tr('Плата як пристрій Modbus (slave) для SCADA, панелі чи ПЛК, або як master, що опитує лічильники, частотники й модулі вводу-виводу. UART або RS-485.')}</p>
  <button onClick={()=>{const {tx,rx}=linkSuggestPins(board,project);onChange(defaultModbus(tx,rx));}}>{tr('Налаштувати Modbus')}</button></div>;
 let status=tr('Modbus налаштовано'),invalid=false;
 try{
  validateModbusConfig(cfg);
  const w=validateModbusBoard(board,{...project,blocks:project.blocks.some(x=>isModbusKind(x.kind))?project.blocks:[...project.blocks,{id:'probe',kind:'mbOk',pin:0,value:false,interval:5000,device:cfg.points[0]?.id,x:0,y:0}]});
  if(w.length)status=w.map(localize).join('; ');
 }catch(e){status=errorMessage(e);invalid=true;}
 const used=project.blocks.some(x=>isModbusKind(x.kind));
 const pins=b.gpio.filter(x=>!b.analogOnly.includes(x)),outs=pins.filter(x=>!b.inputOnly.includes(x));
 const set=(v:Partial<ModbusConfig>)=>onChange({...cfg,...v});
 const setUart=(v:Partial<NonNullable<ModbusConfig['uart']>>)=>set({uart:{...cfg.uart!,...v}});
 const setPoint=(i:number,v:Partial<ModbusPoint>)=>set({points:cfg.points.map((pt,k)=>k===i?clean({...pt,...v},cfg.mode):pt)});
 const master=cfg.mode==='master',tcp=cfg.transport==='tcp',esp=b.platform==='espressif32'||b.platform==='espressif8266';
 const setTransport=(t:string)=>{
  const {uart:_u,de:_d,tcp:_t,...rest}=cfg;
  if(t==='tcp')onChange({...rest,transport:'tcp',tcp:{port:MODBUS_TCP_PORT,...(master?{host:'192.168.1.10'}:{})}});
  else{const {tx,rx}=linkSuggestPins(board,project);onChange({...rest,transport:undefined,uart:{tx,rx,baud:9600,format:'8N1'}});}
 };
 const nextId=()=>{for(let i=0;;i++)if(!cfg.points.some(pt=>pt.id==='r'+i))return 'r'+i;};
 const nextAddress=()=>cfg.points.reduce((m,pt)=>Math.max(m,pt.address+(pt.type==='f32'?2:1)),0);
 return <div className="link modbus"><h3>Modbus</h3>
  <label>{tr('Роль плати')}<select value={cfg.mode} onChange={e=>{const mode=e.target.value as 'slave'|'master';onChange({...cfg,mode,...(cfg.transport==='tcp'?{tcp:{port:cfg.tcp?.port??MODBUS_TCP_PORT,...(mode==='master'?{host:cfg.tcp?.host??'192.168.1.10'}:{})}}:{}),readOnly:mode==='slave'?cfg.readOnly:undefined,address:mode==='slave'?cfg.address??1:undefined,period:mode==='master'?cfg.period??MODBUS_DEFAULT.period:undefined,timeout:mode==='master'?cfg.timeout??MODBUS_DEFAULT.timeout:undefined,points:cfg.points.map(pt=>clean(pt,mode))});}}>
   <option value="slave">{tr('Slave — пристрій для SCADA/ПЛК')}</option><option value="master">{tr('Master — опитує інші пристрої')}</option></select></label>
  <label>{tr('Підключення')}<select value={tcp?'tcp':'rtu'} onChange={e=>setTransport(e.target.value)}><option value="rtu">RTU — UART / RS-485</option><option value="tcp" disabled={!esp}>TCP — Wi-Fi{esp?'':tr(' (лише ESP32/ESP8266)')}</option></select></label>
  {!master&&<label>{tr('Адреса плати (1–247)')}<input type="number" min={1} max={247} value={cfg.address??1} onChange={e=>set({address:Math.max(1,Math.min(247,Math.trunc(Number(e.target.value))||1))})}/></label>}
  {!master&&<label><input type="checkbox" checked={!!cfg.readOnly} onChange={e=>set({readOnly:e.target.checked||undefined})}/> {tr('Лише читання (master не може записувати)')}</label>}
  {master&&<div className="link-uart"><label>{tr('Цикл опитування, мс')}<input type="number" min={20} step={50} value={cfg.period??MODBUS_DEFAULT.period} onChange={e=>set({period:Math.trunc(Number(e.target.value))})}/></label>
   <label>{tr('Тайм-аут відповіді, мс')}<input type="number" min={20} step={50} value={cfg.timeout??MODBUS_DEFAULT.timeout} onChange={e=>set({timeout:Math.trunc(Number(e.target.value))})}/></label></div>}
  {tcp&&<div className="link-uart">
   {master&&<label>{tr('IP пристрою')}<input value={cfg.tcp?.host??''} placeholder="192.168.1.10" className={isIPv4(cfg.tcp?.host)?'':'bad'} onChange={e=>set({tcp:{...cfg.tcp!,host:e.target.value.trim()}})}/></label>}
   <label>{tr('Порт TCP')}<input type="number" min={1} max={65535} value={cfg.tcp?.port??MODBUS_TCP_PORT} onChange={e=>set({tcp:{...cfg.tcp!,port:Math.max(1,Math.min(65535,Math.trunc(Number(e.target.value))||MODBUS_TCP_PORT))}})}/></label>
   <p className="hint">{tr('Modbus TCP використовує Wi-Fi веб-панелі: увімкніть її на вкладці «Веб-панель». Пароля в Modbus немає — тримайте пристрій у довіреній мережі.')}</p>
  </div>}
  {!tcp&&cfg.uart&&<div className="link-uart">
   <label>TX<select value={cfg.uart.tx} onChange={e=>setUart({tx:Number(e.target.value)})}>{Array.from(new Set([cfg.uart.tx,...outs])).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
   <label>RX<select value={cfg.uart.rx} onChange={e=>setUart({rx:Number(e.target.value)})}>{Array.from(new Set([cfg.uart.rx,...pins])).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
   <label>DE/RE<select value={cfg.de??''} onChange={e=>set({de:e.target.value===''?undefined:Number(e.target.value)})}><option value="">{tr('немає')}</option>{outs.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
   <label>{tr('Швидкість')}<select value={cfg.uart.baud} onChange={e=>setUart({baud:Number(e.target.value)})}>{MODBUS_BAUDS.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
   <label>{tr('Формат')}<select value={cfg.uart.format} onChange={e=>setUart({format:e.target.value as UartFormat})}>{UART_FORMATS.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
  </div>}
  <p className={'hint'+(invalid?' bad':'')} role="status">{status}</p>
  <table className="modbus-points"><thead><tr><th>{tr('Точка')}</th><th>{tr('Таблиця')}</th>{master&&<th>{tr('Slave')}</th>}<th>{tr('Адреса')}</th><th>{tr('Тип')}</th><th>{tr('Масштаб')}</th><th/></tr></thead><tbody>
   {cfg.points.map((pt,i)=><tr key={i}>
    <td><input value={pt.id} maxLength={16} aria-label={tr('Назва точки')} onChange={e=>setPoint(i,{id:e.target.value.replace(/[^A-Za-z0-9_]/g,'')})}/></td>
    <td><select value={pt.table} onChange={e=>setPoint(i,{table:e.target.value as ModbusTable})}>{TABLES.map(t=><option key={t.t} value={t.t}>{t.label}</option>)}</select></td>
    {master&&<td><input type="number" min={tcp?0:1} max={tcp?255:247} value={pt.slave??1} onChange={e=>{const v=Math.trunc(Number(e.target.value));setPoint(i,{slave:Math.max(tcp?0:1,Math.min(tcp?255:247,Number.isFinite(v)?v:1))});}}/></td>}
    <td><input type="number" min={0} max={65535} value={pt.address} onChange={e=>setPoint(i,{address:Math.max(0,Math.min(65535,Math.trunc(Number(e.target.value))||0))})}/></td>
    <td>{isBit(pt.table)?'bit':<select value={pt.type} onChange={e=>setPoint(i,{type:e.target.value as ModbusType})}><option value="u16">u16</option><option value="s16">s16</option><option value="f32">f32</option></select>}</td>
    <td>{isBit(pt.table)||pt.type==='f32'?'—':<select value={pt.scale} onChange={e=>setPoint(i,{scale:Number(e.target.value)})}>{MODBUS_SCALES.map(x=><option key={x} value={x}>×{x}</option>)}</select>}</td>
    <td className="modbus-actions">
     {(master||pt.table==='holding'||pt.table==='coil')&&<button title={tr('Блок, що читає цю точку')} onClick={()=>onAdd('mbRead',pt.id)}>▸</button>}
     {writableBy(cfg.mode,pt.table)&&<button title={tr('Блок, що записує цю точку')} onClick={()=>onAdd('mbWrite',pt.id)}>◂</button>}
     <button title={tr('Видалити точку')} disabled={project.blocks.some(x=>x.device===pt.id&&isModbusKind(x.kind))} onClick={()=>set({points:cfg.points.filter((_,k)=>k!==i)})}>×</button>
    </td></tr>)}
  </tbody></table>
  <div className="link-add">
   <button disabled={cfg.points.length>=MODBUS_MAX_POINTS} onClick={()=>set({points:[...cfg.points,clean({id:nextId(),table:'holding',address:nextAddress(),slave:1,type:'s16',scale:10},cfg.mode)]})}>{tr('+ Точка')}</button>
   <button onClick={()=>onAdd('mbOk',master?cfg.points[0]?.id:undefined)} disabled={master&&!cfg.points.length}>{tr('▸ Зв\'язок є')}</button>
  </div>
  <p className="hint">{master?tr('Master: читає holding/input/coil/discrete інших пристроїв і записує holding/coil, коли значення змінюється. Слова f32 — старше перше.'):tr('Slave: holding і coil записує master (блок ▸), input і discrete — ваша схема (блок ◂). Функції 01–06, 15, 16. Масштаб ×10: 23,5 → 235.')}{' '}{tr('RS-485: модуль MAX485/MAX3485, DI ← TX, RO → RX, DE і RE разом на пін DE/RE; на кінцях лінії — 120 Ом.')}</p>
  <button disabled={used} title={used?tr('Спершу видаліть блоки Modbus'):tr('Видалити налаштування Modbus')} onClick={()=>onChange(undefined)}>{tr('Видалити налаштування Modbus')}</button>
 </div>;
}

/** Keeps a point consistent with its table and the board's role (type/scale only for registers, slave id only in master mode). */
function clean(pt:ModbusPoint,mode:'slave'|'master'):ModbusPoint{
 const out:ModbusPoint={id:pt.id,table:pt.table,address:pt.address};
 if(mode==='master')out.slave=pt.slave??1;
 if(!isBit(pt.table)){out.type=pt.type??'s16';if(out.type!=='f32')out.scale=pt.scale??1;}
 return out;
}
