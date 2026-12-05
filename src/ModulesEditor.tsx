import type {Project} from './core';
import {exampleModule,moduleProblems,MODULE_LIMIT,MODULE_PARAMS,MODULE_PINS,MODULE_SIGNALS,type CustomModule,type ModulePin} from './customModules';
import {tr} from './i18n';
import {localize} from './messages';

const freeId=(p:Project)=>{for(let n=1;;n++){const id='mod'+n;if(!(p.modules??[]).some(m=>m.id===id))return id;}};
const blocksOf=(p:Project,id:string)=>p.blocks.filter(b=>(b.kind==='modRead'||b.kind==='modWrite')&&b.device===id);
function download(name:string,text:string){const u=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}

/**
 * «Власні модулі»: describe a sensor or device the studio has no block for — pins, parameters,
 * values for the scheme, commands from it, headers, PlatformIO libraries and C++ templates.
 */
export function ModulesEditor({project,onChange,onAdd}:{project:Project;onChange:(m:CustomModule[]|undefined)=>void;onAdd:(kind:'modRead'|'modWrite',module:string,signal:string)=>void}){
 const mods=project.modules??[];
 const put=(list:CustomModule[])=>onChange(list.length?list:undefined);
 const set=(i:number,m:Partial<CustomModule>)=>put(mods.map((x,k)=>k===i?{...x,...m}:x));
 async function importFile(f:File){
  try{
   const m=JSON.parse(await f.text()) as CustomModule;
   const problems=moduleProblems(m);if(problems.length)throw Error(problems[0]);
   put([...mods,{...m,id:mods.some(x=>x.id===m.id)?freeId(project):m.id}]);
  }catch(e){window.alert(localize(e instanceof Error?e.message:String(e)));}
 }
 return <div className="modules-editor">
  <h2>{tr('Власні модулі')}</h2>
  <p className="hint">{tr('Датчик чи пристрій, для якого в студії немає блока: опишіть його піни, параметри, значення для схеми й команди від неї, а також код C++ для globals, setup() і loop(). На схемі блок «МОДУЛЬ ▸» читає значення, «МОДУЛЬ ◂» задає команду.')}</p>
  <p className="hint">{tr('Підстановки в коді: {{pin.роль}} — GPIO, {{param.назва}} — параметр, {{value.назва}} — змінна double для значення, {{command.назва}} — команда від схеми, {{id}} — ідентифікатор модуля для унікальних імен. Рядків з # бути не може: заголовки — у списку «Заголовки».')}</p>
  {mods.map((m,i)=>{
   const problems=moduleProblems(m),used=blocksOf(project,m.id).length;
   const list=<K extends 'pins'|'params'|'values'|'commands'>(k:K,v:CustomModule[K])=>set(i,{[k]:v} as Partial<CustomModule>);
   return <details key={m.id} className="module-card" open={problems.length>0||i===mods.length-1}>
    <summary><b>{m.name}</b> <small>{m.id}{used?' · '+tr('блоків: {0}',used):''}</small>{problems.length>0&&<span className="bad"> ⚠</span>}</summary>
    <div className="module-grid">
     <label>{tr('Назва')}<input value={m.name} maxLength={32} onChange={e=>set(i,{name:e.target.value})}/></label>
     <label>{tr('Заголовки')}<input value={m.includes.join(', ')} placeholder="Wire.h, DHT.h" onChange={e=>set(i,{includes:e.target.value.split(/[,\s]+/).filter(Boolean)})}/></label>
     <label>{tr('Бібліотеки PlatformIO')}<input value={m.libs.join(', ')} placeholder="adafruit/DHT sensor library@1.4.6" onChange={e=>set(i,{libs:e.target.value.split(',').map(x=>x.trim()).filter(Boolean)})}/></label>
    </div>
    <h4>{tr('Піни')}</h4>
    {m.pins.map((p,k)=><div key={k} className="module-row">
     <input aria-label={tr('Роль')} value={p.role} maxLength={16} onChange={e=>list('pins',m.pins.map((x,j)=>j===k?{...x,role:e.target.value}:x))}/>
     <input aria-label={tr('Підпис')} value={p.label} maxLength={32} onChange={e=>list('pins',m.pins.map((x,j)=>j===k?{...x,label:e.target.value}:x))}/>
     <select aria-label={tr('Напрям')} value={p.mode} onChange={e=>list('pins',m.pins.map((x,j)=>j===k?{...x,mode:e.target.value as ModulePin['mode']}:x))}><option value="in">{tr('вхід')}</option><option value="out">{tr('вихід')}</option><option value="io">{tr('код сам')}</option></select>
     <label>GPIO <input type="number" min={0} max={69} value={p.gpio} onChange={e=>list('pins',m.pins.map((x,j)=>j===k?{...x,gpio:Number(e.target.value)}:x))}/></label>
     <button aria-label={tr('Видалити')} onClick={()=>list('pins',m.pins.filter((_,j)=>j!==k))}>✕</button>
    </div>)}
    <button disabled={m.pins.length>=MODULE_PINS} onClick={()=>list('pins',[...m.pins,{role:'pin'+(m.pins.length+1),label:'PIN',mode:'in',gpio:0}])}>{tr('+ Пін')}</button>
    <h4>{tr('Параметри')}</h4>
    {m.params.map((p,k)=><div key={k} className="module-row">
     <input aria-label={tr('Назва')} value={p.name} maxLength={16} onChange={e=>list('params',m.params.map((x,j)=>j===k?{...x,name:e.target.value}:x))}/>
     <input type="number" step="any" aria-label={tr('Значення')} value={p.value} onChange={e=>list('params',m.params.map((x,j)=>j===k?{...x,value:Number(e.target.value)}:x))}/>
     <button aria-label={tr('Видалити')} onClick={()=>list('params',m.params.filter((_,j)=>j!==k))}>✕</button>
    </div>)}
    <button disabled={m.params.length>=MODULE_PARAMS} onClick={()=>list('params',[...m.params,{name:'param'+(m.params.length+1),value:0}])}>{tr('+ Параметр')}</button>
    {(['values','commands'] as const).map(k=><div key={k}>
     <h4>{k==='values'?tr('Значення для схеми'):tr('Команди від схеми')}</h4>
     {m[k].map((s,j)=><div key={j} className="module-row">
      <input aria-label={tr('Назва')} value={s.name} maxLength={16} onChange={e=>list(k,m[k].map((x,q)=>q===j?{...x,name:e.target.value}:x))}/>
      {k==='values'&&<label>{tr('для симуляції')} <input type="number" step="any" value={s.sim??0} onChange={e=>list(k,m[k].map((x,q)=>q===j?{...x,sim:Number(e.target.value)}:x))}/></label>}
      <button title={tr('Додати блок на схему FBD')} onClick={()=>onAdd(k==='values'?'modRead':'modWrite',m.id,s.name)}>{k==='values'?'▸ '+tr('блок'):'◂ '+tr('блок')}</button>
      <button aria-label={tr('Видалити')} onClick={()=>list(k,m[k].filter((_,q)=>q!==j))}>✕</button>
     </div>)}
     <button disabled={m[k].length>=MODULE_SIGNALS} onClick={()=>list(k,[...m[k],{name:(k==='values'?'value':'command')+(m[k].length+1)}])}>{k==='values'?tr('+ Значення'):tr('+ Команда')}</button>
    </div>)}
    {(['globals','setup','loop'] as const).map(k=><label key={k} className="module-code">{k==='globals'?tr('Глобальні оголошення'):k==='setup'?'setup()':'loop()'}
     <textarea spellCheck={false} rows={k==='loop'?8:3} value={m.code[k]} onChange={e=>set(i,{code:{...m.code,[k]:e.target.value}})}/></label>)}
    {problems.length?<ul className="bad">{problems.map(x=><li key={x}>{localize(x)}</li>)}</ul>:<p className="ok">{tr('Опис модуля в порядку.')}</p>}
    <div className="module-row">
     <button onClick={()=>download(m.id+'.payalnik-module.json',JSON.stringify(m,null,1))}>{tr('Експорт модуля')}</button>
     <button disabled={mods.length>=MODULE_LIMIT} onClick={()=>put([...mods,{...structuredClone(m),id:freeId(project),name:(m.name+' 2').slice(0,32)}])}>{tr('Копія')}</button>
     <button disabled={used>0} title={used?tr('Спершу видаліть блоки цього модуля зі схеми'):''} onClick={()=>put(mods.filter((_,k)=>k!==i))}>{tr('Видалити модуль')}</button>
    </div>
   </details>;
  })}
  <div className="module-row">
   <button disabled={mods.length>=MODULE_LIMIT} onClick={()=>put([...mods,exampleModule(freeId(project))])}>{tr('+ Модуль (зразок: ультразвуковий далекомір)')}</button>
   <label className="button">{tr('Імпорт модуля')}<input hidden type="file" accept=".json" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void importFile(f);}}/></label>
  </div>
  <p className="hint">{tr('Код модуля потрапляє у прошивку як є: перевіряйте модулі з чужих проєктів. Бібліотеки PlatformIO завантажуються з реєстру під час збирання; перед цим студія спитає.')}</p>
 </div>;
}
