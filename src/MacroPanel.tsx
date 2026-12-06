import {useState} from 'react';
import type {Project} from './core';
import {addPort,deleteMacro,macroUses,removePort,renameMacro,renamePort,setPortType,type MacroDef} from './macros';
import {tr} from './i18n';
import {errorMessage} from './messages';

type Dir='inputs'|'outputs';
/**
 * «Макроси» in the palette: the project's macro library (place, open in a tab, delete) and, while a
 * macro is open, its inputs and outputs.
 */
export function MacroPanel({project,editing,selected,onFromSelection,onNew,onOpen,onPlace,onPortBlock,onChange}:{
 project:Project;editing?:MacroDef;selected:number;onFromSelection:()=>void;onNew:()=>void;onOpen:(id:string)=>void;onPlace:(id:string)=>void;
 onPortBlock:(dir:Dir,name:string)=>void;onChange:(f:(p:Project)=>Project)=>void}){
 const [problem,setProblem]=useState('');
 const macros=project.macros??[];
 const apply=(f:(p:Project)=>Project)=>{try{f(project);setProblem('');onChange(f);}catch(e){setProblem(errorMessage(e));}};
 // A macro block may not contain itself or a macro that contains it.
 const usable=(m:MacroDef)=>{if(!editing)return true;const seen=new Set<string>();const uses=(id:string):boolean=>{if(id===editing.id)return true;if(seen.has(id))return false;seen.add(id);return macros.find(x=>x.id===id)?.blocks.some(b=>b.kind==='macro'&&!!b.macro&&uses(b.macro))??false;};return !uses(m.id);};
 const ports=(dir:Dir)=>editing&&<div className="macro-ports"><b>{dir==='inputs'?tr('Входи'):tr('Виходи')}</b>
  {editing[dir].map(x=><div key={x.name} className="macro-port">
   <input aria-label={tr('Назва порту')} defaultValue={x.name} maxLength={12} onBlur={e=>{const to=e.target.value.trim();if(to!==x.name)apply(p=>renamePort(p,editing.id,dir,x.name,to));}}/>
   <select aria-label={tr('Тип')} value={x.type} onChange={e=>apply(p=>setPortType(p,editing.id,dir,x.name,e.target.value as 'bool'|'number'))}><option value="bool">BOOL</option><option value="number">NUM</option></select>
   <button title={tr('Додати на схему ще один такий блок')} aria-label={tr('Блок порту')} onClick={()=>onPortBlock(dir,x.name)}>+</button>
   <button aria-label={tr('Видалити')} onClick={()=>apply(p=>removePort(p,editing.id,dir,x.name))}>✕</button>
  </div>)}
  <button onClick={()=>apply(p=>addPort(p,editing.id,dir,'bool'))}>{dir==='inputs'?tr('+ Вхід'):tr('+ Вихід')}</button>
 </div>;
 return <details className="palette-group macro-panel" open={!!editing||macros.length>0}>
  <summary>{tr('Макроси')} <small>{macros.length}</small></summary>
  <button disabled={!selected} title={tr('Виділені блоки стануть одним блоком; зовнішні з’єднання — його входами й виходами')} onClick={onFromSelection}>{tr('Макрос з виділеного')}</button>
  <button onClick={onNew}>{tr('+ Порожній макрос')}</button>
  {macros.map(m=><div key={m.id} className={'macro-row'+(editing?.id===m.id?' current':'')}>
   <button title={tr('Додати на схему')} disabled={!usable(m)} onClick={()=>onPlace(m.id)}>{m.name}</button>
   <button aria-label={tr('Редагувати макрос')} title={tr('Редагувати макрос')} onClick={()=>onOpen(m.id)}>✎</button>
   <button aria-label={tr('Видалити макрос')} title={macroUses(project,m.id).length?tr('Макрос використовується'):tr('Видалити макрос')} onClick={()=>apply(p=>deleteMacro(p,m.id))}>✕</button>
  </div>)}
  {editing&&<>
   <label>{tr('Назва макросу')}<input key={editing.id} defaultValue={editing.name} maxLength={24} onBlur={e=>{const n=e.target.value.trim();if(n!==editing.name)apply(p=>renameMacro(p,editing.id,n));}}/></label>
   {ports('inputs')}{ports('outputs')}
  </>}
  {problem&&<p role="alert" className="hint bad">{problem}</p>}
 </details>;
}
