import {useState} from 'react';
import type {Project} from './core';
import {boards,type BoardId} from './boards';
import {defaultWebPanel,validateWeb,validateWebSecrets,isControl,WEB_WIDGETS_MAX,type WebPanel,type WebWidget,type WebWidgetKind,type WebSecrets} from './webPanel';
import {loadWebSecrets,saveWebSecrets} from './webSecrets';
import {tr} from './i18n';
import {errorMessage} from './messages';

const KINDS:WebWidgetKind[]=['switch','button','slider','value','chart'];
const KIND_LABEL:Record<WebWidgetKind,string>={switch:'Перемикач',button:'Кнопка',slider:'Повзунок',value:'Значення',chart:'Графік'};
const numberInput=(value:number|undefined,set:(v:number|undefined)=>void,aria:string)=><input type="number" step="any" style={{width:70}} aria-label={aria} value={value??''} onChange={e=>set(e.target.value===''?undefined:Number(e.target.value))}/>;

/** «Веб-панель»: page widgets bound to variables, Wi-Fi mode, and device secrets kept off the project. */
export function WebPanelEditor({project,board,onChange}:{project:Project;board:BoardId;onChange:(w:WebPanel|undefined)=>void}){
 const web=project.web,vars=project.variables??[];
 const [secrets,setSecrets]=useState<WebSecrets>(loadWebSecrets);
 const esp=boards[board].platform==='espressif32'||boards[board].platform==='espressif8266';
 const update=(w:Partial<WebPanel>)=>onChange({...web!,...w});
 const setWidget=(i:number,w:Partial<WebWidget>)=>update({widgets:web!.widgets.map((x,k)=>k===i?{...x,...w}:x)});
 const fits=(k:WebWidgetKind)=>vars.filter(v=>k==='value'||((k==='switch'||k==='button')===(v.type==='bool')));
 const putSecret=(k:keyof WebSecrets,v:string)=>{const s={...secrets,[k]:v};setSecrets(s);saveWebSecrets(s);};
 let problem='';
 if(web){try{validateWeb(project);validateWebSecrets(secrets,web);}catch(e){problem=errorMessage(e);}}
 return <div className="web-editor">
  <h2>{tr('Веб-панель')}</h2>
  <p>{tr('Сторінка з кнопками, перемикачами, повзунками, значеннями й графіками, яку плата ESP32/ESP8266 показує в браузері. Віджети працюють зі змінними проєкту. Вхід лише за паролем: роль «перегляд» або «керування».')}</p>
  {!esp&&<p className="hint">{tr('Веб-панель працює на платах ESP32 і ESP8266')}</p>}
  <label><input type="checkbox" checked={!!web} onChange={e=>onChange(e.target.checked?defaultWebPanel():undefined)}/> {tr('Увімкнути веб-панель')}</label>
  {web&&<>
   <div className="web-grid">
    <label>{tr('Заголовок')}<input value={web.title} maxLength={40} onChange={e=>update({title:e.target.value})}/></label>
    <label>{tr('Ім’я в мережі')}<input value={web.hostname} maxLength={32} onChange={e=>update({hostname:e.target.value.toLowerCase()})}/><small>{'http://'+web.hostname+'.local'}</small></label>
    <label>{tr('Режим Wi-Fi')}<select value={web.mode} onChange={e=>update({mode:e.target.value as WebPanel['mode']})}><option value="sta">{tr('Підключатися до мережі (точка доступу — якщо мережі немає 20 с)')}</option><option value="ap">{tr('Лише власна точка доступу')}</option></select></label>
    <label>{tr('Назва точки доступу')}<input value={web.apSsid} maxLength={32} onChange={e=>update({apSsid:e.target.value})}/></label>
    <label className="inline"><input type="checkbox" checked={web.ota===true} onChange={e=>update({ota:e.target.checked||undefined})}/> {tr('Оновлення прошивки по Wi-Fi (OTA)')}</label>
   </div>
   <h3>{tr('Віджети')}</h3>
   {!vars.length&&<p className="hint">{tr('Спершу створіть змінні проєкту: віджети працюють лише зі змінними.')}</p>}
   <table className="web-widgets"><tbody>
    {web.widgets.map((w,i)=><tr key={i}>
     <td><select aria-label={tr('Тип')} value={w.kind} onChange={e=>{const k=e.target.value as WebWidgetKind;const v=fits(k)[0];setWidget(i,{kind:k,variable:fits(k).some(x=>x.name===w.variable)?w.variable:v?.name??'',...(k==='slider'?{min:w.min??0,max:w.max??100}:{})});}}>{KINDS.map(k=><option key={k} value={k}>{tr(KIND_LABEL[k])}</option>)}</select></td>
     <td><input aria-label={tr('Підпис')} value={w.label} maxLength={40} onChange={e=>setWidget(i,{label:e.target.value})}/></td>
     <td><select aria-label={tr('Змінна')} value={w.variable} onChange={e=>setWidget(i,{variable:e.target.value})}>{!fits(w.kind).some(v=>v.name===w.variable)&&<option value={w.variable}>—</option>}{fits(w.kind).map(v=><option key={v.name} value={v.name}>{v.name}</option>)}</select></td>
     <td>{w.kind==='slider'&&<>{numberInput(w.min,v=>setWidget(i,{min:v}),tr('Мінімум'))} … {numberInput(w.max,v=>setWidget(i,{max:v}),tr('Максимум'))} {tr('крок')} {numberInput(w.step,v=>setWidget(i,{step:v}),tr('Крок'))}</>}
      {w.kind==='chart'&&<label>{tr('Уставка')} <select value={w.setpoint??''} onChange={e=>setWidget(i,{setpoint:e.target.value||undefined})}><option value="">—</option>{vars.filter(v=>v.type!=='bool').map(v=><option key={v.name} value={v.name}>{v.name}</option>)}</select></label>}
      {(w.kind==='slider'||w.kind==='value'||w.kind==='chart')&&<input aria-label={tr('Одиниці')} placeholder={tr('од.')} style={{width:50}} maxLength={8} value={w.unit??''} onChange={e=>setWidget(i,{unit:e.target.value||undefined})}/>}
      {isControl(w.kind)&&<small> · {tr('керування')}</small>}</td>
     <td><button aria-label={tr('Вище')} disabled={i===0} onClick={()=>{const a=[...web.widgets];[a[i-1],a[i]]=[a[i],a[i-1]];update({widgets:a});}}>↑</button><button aria-label={tr('Видалити')} onClick={()=>update({widgets:web.widgets.filter((_,k)=>k!==i)})}>✕</button></td>
    </tr>)}
   </tbody></table>
   <button disabled={!vars.length||web.widgets.length>=WEB_WIDGETS_MAX} onClick={()=>{const v=vars[0];update({widgets:[...web.widgets,{kind:v.type==='bool'?'switch':'value',label:v.name,variable:v.name}]});}}>{tr('+ Віджет')}</button>
   <h3>{tr('Секрети пристрою')}</h3>
   <p className="hint">{tr('Зберігаються лише на цьому комп’ютері й вшиваються в прошивку під час збирання. У файл проєкту не потрапляють, тож ним можна ділитися.')}</p>
   <div className="web-grid">
    {web.mode==='sta'&&<><label>{tr('Мережа Wi-Fi')}<input value={secrets.wifiSsid} maxLength={32} autoComplete="off" onChange={e=>putSecret('wifiSsid',e.target.value)}/></label>
    <label>{tr('Пароль мережі')}<input type="password" value={secrets.wifiPassword} maxLength={63} autoComplete="new-password" onChange={e=>putSecret('wifiPassword',e.target.value)}/></label></>}
    <label>{tr('Пароль точки доступу')}<input type="password" value={secrets.apPassword} maxLength={63} autoComplete="new-password" onChange={e=>putSecret('apPassword',e.target.value)}/></label>
    <label>{tr('Пароль «перегляд»')}<input type="password" value={secrets.viewPassword} maxLength={63} autoComplete="new-password" onChange={e=>putSecret('viewPassword',e.target.value)}/></label>
    <label>{tr('Пароль «керування»')}<input type="password" value={secrets.controlPassword} maxLength={63} autoComplete="new-password" onChange={e=>putSecret('controlPassword',e.target.value)}/></label>
    {web.ota&&<label>{tr('Пароль оновлення (OTA)')}<input type="password" value={secrets.otaPassword??''} maxLength={63} autoComplete="new-password" onChange={e=>putSecret('otaPassword',e.target.value)}/></label>}
   </div>
   {problem?<p role="alert" className="bad">{problem}</p>:<p className="ok">{tr('Налаштування в порядку: панель увійде в прошивку при наступному збиранні.')}</p>}
   {web.ota&&<p className="hint">{tr('Після першої прошивки через USB нові версії можна записувати по Wi-Fi: «Пристрій» → порт «Wi-Fi». Перед записом плата вимикає всі виходи. Перервана або пошкоджена передача не встановлюється — лишається стара прошивка.')}</p>}
   <p className="hint">{tr('Зв’язок іде звичайним HTTP без шифрування: пароль не передається (браузер доводить його через HMAC-SHA256 з одноразовим кодом), але сам обмін видно в мережі. Використовуйте у своїй мережі; після 5 невдалих входів панель блокується на 30 с.')}</p>
  </>}
 </div>;
}
