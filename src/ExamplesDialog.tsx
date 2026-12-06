import {useState} from 'react';
import {tr,getLang} from './i18n';
import {examples,exampleGroups,type Example} from './examples';
import {boards} from './boards';

/** «Приклади»: ready-made projects by topic; each opens with its board and test scenarios. */
export function ExamplesDialog({onOpen,onClose}:{onOpen:(e:Example)=>void;onClose:()=>void}){
 const [group,setGroup]=useState(exampleGroups[0]);
 const [query,setQuery]=useState('');
 const q=query.trim().toLowerCase();
 const shown=examples.filter(e=>q?(e.title+' '+e.en+' '+e.about).toLowerCase().includes(q):e.group===group);
 return <div className="modal-backdrop" role="presentation" onClick={onClose}>
  <div className="modal examples" role="dialog" aria-modal="true" aria-label={tr('Приклади')} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape')onClose();}}>
   <h2>{tr('Приклади')}</h2>
   <p>{tr('Кожен приклад відкривається разом із платою та сценаріями тестування: перевірте його в «Симуляторі» без заліза.')}</p>
   <input autoFocus aria-label={tr('Пошук прикладів')} placeholder={tr('Пошук…')} value={query} onChange={e=>setQuery(e.target.value)}/>
   <div className="tabs">{exampleGroups.map(g=><button key={g} className={g===group&&!q?'active':''} onClick={()=>{setGroup(g);setQuery('');}}>{tr(g)} ({examples.filter(e=>e.group===g).length})</button>)}</div>
   <ul>{shown.map(e=><li key={e.id}><div><b>{getLang()==='en'?e.en:e.title}</b> <small>{tr('{0} · блоків: {1} · сценаріїв: {2}',boards[e.board].name,e.project.blocks.length,e.project.scenarios?.length??0)}</small><p>{e.about}</p></div><button onClick={()=>onOpen(e)}>{tr('Відкрити')}</button></li>)}
    {!shown.length&&<li>{tr('Нічого не знайдено.')}</li>}</ul>
   <button onClick={onClose}>{tr('Закрити')}</button>
  </div>
 </div>;
}
