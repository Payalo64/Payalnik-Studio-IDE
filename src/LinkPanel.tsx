import {tr} from './i18n';
import {boards,validateLinkBoard,type BoardId} from './boards';
import type {Project} from './core';
import {defaultLink,isLinkKind,LINK_BAUDS,megaUart,rpUart,type LinkBaud,type LinkConfig,type LinkKind} from './link';
import {linkSuggestPins} from './pinMap';
import {localize,errorMessage} from './messages';

/** «Зв'язок між платами»: transport, network and pins of the link (on the «Зв'язок» tab). */
export function LinkPanel({board,project,onChange,onAdd}:{board:BoardId;project:Project;onChange:(c:LinkConfig|undefined)=>void;onAdd:(kind:LinkKind)=>void}){
 const cfg=project.link,b=boards[board],esp=b.platform==='espressif32'||b.platform==='espressif8266';
 const used=project.blocks.some(x=>isLinkKind(x.kind));
 if(!cfg)return <div className="link"><h3>{tr('Зв\'язок між платами')}</h3>
  <p className="hint">{tr('Передає числа між платами по каналах 0–31: ESP-NOW без роутера (ESP32/ESP8266) або UART дротами TX→RX.')}</p>
  <button onClick={()=>onChange(esp?defaultLink():{transport:'uart',network:1,uart:{...linkSuggestPins(board,project),baud:9600}})}>{tr('Налаштувати зв\'язок')}</button></div>;
 let status=tr('Зв\'язок налаштовано'),invalid=false;
 try{const w=validateLinkBoard(board,{...project,blocks:project.blocks.some(x=>isLinkKind(x.kind))?project.blocks:[...project.blocks,{id:'probe',kind:'linkRecv',pin:0,value:false,number:0,x:0,y:0}]});if(w.length)status=w.map(localize).join('; ');}catch(e){status=errorMessage(e);invalid=true;}
 const pins=b.gpio.filter(x=>!b.analogOnly.includes(x));
 const u=cfg.uart;
 const setUart=(v:Partial<NonNullable<LinkConfig['uart']>>)=>onChange({...cfg,uart:{...u!,...v}});
 const hardware=u&&(b.target==='megaatmega2560'?megaUart(u.tx,u.rx):b.platform==='raspberrypi'?rpUart(u.tx,u.rx):null);
 return <div className="link"><h3>{tr('Зв\'язок між платами')}</h3>
  <label>{tr('Канал зв\'язку')}<select value={cfg.transport} onChange={e=>{const t=e.target.value;if(t==='espnow')onChange({transport:'espnow',network:cfg.network,wifiChannel:cfg.wifiChannel??1});else onChange({transport:'uart',network:cfg.network,uart:u??{...linkSuggestPins(board,project),baud:9600}});}}>
   <option value="espnow" disabled={!esp}>ESP-NOW{esp?'':tr(' (лише ESP32/ESP8266)')}</option><option value="uart">UART</option></select></label>
  <label>{tr('Номер мережі')}<input type="number" min={0} max={255} value={cfg.network} onChange={e=>onChange({...cfg,network:Math.max(0,Math.min(255,Math.trunc(Number(e.target.value))||0))})}/></label>
  {cfg.transport==='espnow'&&<label>{tr('Канал Wi-Fi')}<select value={cfg.wifiChannel??1} onChange={e=>onChange({...cfg,wifiChannel:Number(e.target.value)})}>{Array.from({length:13},(_,i)=>i+1).map(c=><option key={c} value={c}>{c}</option>)}</select></label>}
  {cfg.transport==='uart'&&u&&<div className="link-uart">
   <label>TX<select value={u.tx} onChange={e=>setUart({tx:Number(e.target.value)})}>{Array.from(new Set([u.tx,...pins.filter(x=>!b.inputOnly.includes(x))])).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
   <label>RX<select value={u.rx} onChange={e=>setUart({rx:Number(e.target.value)})}>{Array.from(new Set([u.rx,...pins])).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
   <label>{tr('Швидкість')}<select value={u.baud} onChange={e=>setUart({baud:Number(e.target.value) as LinkBaud})}>{LINK_BAUDS.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
   {hardware?<p className="hint">{tr('Апаратний UART Serial{0}.',hardware)}</p>:null}
  </div>}
  <p className={'hint'+(invalid?' bad':'')} role="status">{status}</p>
  <p className="hint">{cfg.transport==='espnow'?tr('Усі плати мережі: той самий номер мережі й канал Wi-Fi. Дальність — десятки метрів, роутер не потрібен. Кадри не шифруються.'):tr('З\'єднайте TX цієї плати з RX іншої (і навпаки), а також GND. Плати 5 В і 3,3 В — через дільник або перетворювач рівнів.')}</p>
  <div className="link-add"><button onClick={()=>onAdd('linkSend')}>{tr('◂ Надіслати число')}</button><button onClick={()=>onAdd('linkRecv')}>{tr('▸ Отримати число')}</button><button onClick={()=>onAdd('linkAlive')}>{tr('▸ Зв\'язок є')}</button></div>
  <button disabled={used} title={used?tr('Спершу видаліть блоки зв\'язку'):tr('Видалити налаштування зв\'язку')} onClick={()=>onChange(undefined)}>{tr('Видалити налаштування зв\'язку')}</button>
 </div>;
}
