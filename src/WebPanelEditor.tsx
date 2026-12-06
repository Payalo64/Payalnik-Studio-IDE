import {useState} from 'react';
import type {Project} from './core';
import {boards,type BoardId} from './boards';
import {defaultWebPanel,validateWeb,validateWebSecrets,WEB_WIDGETS_MAX,type WebPanel,type WebSecrets} from './webPanel';
import {WidgetsEditor} from './WidgetsEditor';
import {loadWebSecrets,saveWebSecrets} from './webSecrets';
import {tr} from './i18n';
import {errorMessage} from './messages';


/** «Веб-панель»: page widgets bound to variables, Wi-Fi mode, and device secrets kept off the project. */
export function WebPanelEditor({project,board,onChange}:{project:Project;board:BoardId;onChange:(w:WebPanel|undefined)=>void}){
 const web=project.web,vars=project.variables??[];
 const [secrets,setSecrets]=useState<WebSecrets>(loadWebSecrets);
 const esp=boards[board].platform==='espressif32'||boards[board].platform==='espressif8266';
 const update=(w:Partial<WebPanel>)=>onChange({...web!,...w});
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
   <WidgetsEditor widgets={web.widgets} vars={vars} max={WEB_WIDGETS_MAX} onChange={widgets=>update({widgets})}/>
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
   {web.ota&&<p className="hint">{tr('ESP32: нова прошивка спершу «на перевірці». Якщо за 2 хвилини вона не вийде в мережу або плата перезапуститься через збій, ESP32 сама повернеться до попередньої версії. Після 20 с роботи в мережі нова прошивка приймається остаточно.')}</p>}
   <p className="hint">{tr('Зв’язок іде звичайним HTTP без шифрування: пароль не передається (браузер доводить його через HMAC-SHA256 з одноразовим кодом), але сам обмін видно в мережі. Використовуйте у своїй мережі; після 5 невдалих входів панель блокується на 30 с.')}</p>
  </>}
 </div>;
}
