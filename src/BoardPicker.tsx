import {useState} from 'react';
import {tr} from './i18n';
import {boards,type BoardId} from './boards';
import {boardArt,boardFeatures,boardFamily,BOARD_FAMILIES} from './boardArt';

/** Board picker with pictures, grouped by family, with search by name and features. */
export function BoardPicker({current,onPick,onClose}:{current:BoardId;onPick:(id:BoardId)=>void;onClose:()=>void}){
 const [query,setQuery]=useState('');
 const q=query.trim().toLowerCase();
 const ids=(Object.keys(boards) as BoardId[]).filter(id=>!q||(boards[id].name+' '+id+' '+boardFeatures(id).join(' ')).toLowerCase().includes(q));
 return <div className="modal-backdrop" role="presentation" onClick={onClose}>
  <div className="modal boards" role="dialog" aria-modal="true" aria-label={tr('Вибір плати')} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape')onClose();}}>
   <h2>{tr('Плата')}</h2>
   <input autoFocus aria-label={tr('Пошук плати')} placeholder={tr('Пошук: Nano, Wi-Fi, 3,3 В…')} value={query} onChange={e=>setQuery(e.target.value)}/>
   <div className="board-list">{BOARD_FAMILIES.map(f=>{const list=ids.filter(id=>boardFamily(id)===f);return list.length?<section key={f} className="board-family"><h3>{tr(f)}</h3><div className="board-grid">
    {list.map(id=><button key={id} className={'board-card'+(id===current?' active':'')} aria-pressed={id===current} onClick={()=>onPick(id)}>
     <span className="board-art" dangerouslySetInnerHTML={{__html:boardArt(id)}}/>
     <b>{boards[id].name}</b>
     <small>{boardFeatures(id).join(' · ')}</small>
    </button>)}</div></section>:null;})}
    {!ids.length&&<p>{tr('Нічого не знайдено.')}</p>}</div>
   <button onClick={onClose}>{tr('Закрити')}</button>
  </div>
 </div>;
}
