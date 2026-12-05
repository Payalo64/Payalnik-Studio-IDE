import {useState} from 'react';
import {examples,exampleGroups,type Example} from './examples';
import {boards} from './boards';

/** «Приклади»: ready-made projects by topic; each opens with its board and test scenarios. */
export function ExamplesDialog({onOpen,onClose}:{onOpen:(e:Example)=>void;onClose:()=>void}){
 const [group,setGroup]=useState(exampleGroups[0]);
 const [query,setQuery]=useState('');
 const q=query.trim().toLowerCase();
 const shown=examples.filter(e=>q?(e.title+' '+e.en+' '+e.about).toLowerCase().includes(q):e.group===group);
 return <div className="modal-backdrop" role="presentation" onClick={onClose}>
  <div className="modal examples" role="dialog" aria-modal="true" aria-label="Приклади" onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape')onClose();}}>
   <h2>Приклади</h2>
   <p>Кожен приклад відкривається разом із платою та сценаріями тестування: перевірте його в «Симуляторі» без заліза.</p>
   <input autoFocus aria-label="Пошук прикладів" placeholder="Пошук…" value={query} onChange={e=>setQuery(e.target.value)}/>
   <div className="tabs">{exampleGroups.map(g=><button key={g} className={g===group&&!q?'active':''} onClick={()=>{setGroup(g);setQuery('');}}>{g} ({examples.filter(e=>e.group===g).length})</button>)}</div>
   <ul>{shown.map(e=><li key={e.id}><div><b>{e.title}</b> <small>{boards[e.board].name} · блоків: {e.project.blocks.length} · сценаріїв: {e.project.scenarios?.length??0}</small><p>{e.about}</p></div><button onClick={()=>onOpen(e)}>Відкрити</button></li>)}
    {!shown.length&&<li>Нічого не знайдено.</li>}</ul>
   <button onClick={onClose}>Закрити</button>
  </div>
 </div>;
}
