import {useState} from 'react';
import type {Frame} from './simulator';
import type {Project} from './core';
import {samples,statistics,traceCSV} from './trace';
const colors=['#34d399','#38bdf8','#fbbf24','#e879f9'];
export function TracePanel({history,project}:{history:Frame[];project:Project}){
 const [selected,setSelected]=useState<string[]>([]);
 const [mode,setMode]=useState<'scope'|'logic'>('scope');
 const [windowMs,setWindowMs]=useState(10000);
 const ids=selected.filter(id=>project.blocks.some(b=>b.id===id));
 const end=history.at(-1)?.time??0,start=Math.max(0,end-windowMs);
 const visible=history.filter(f=>f.time>=start);
 const x=(t:number)=>80+740*(t-start)/Math.max(1,windowMs);
 const tracks=ids.map(id=>samples(visible,id));
 const all=tracks.flatMap(t=>t.map(p=>p.value));const lo=Math.min(0,...all),hi=Math.max(1,...all);
 const y=(v:number,i:number)=>mode==='logic'?35+i*60+(v!==0?0:35):250-220*(v-lo)/(hi-lo);
 function exportCSV(){
  const url=URL.createObjectURL(new Blob([traceCSV(history,ids)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='fbd-trace.csv';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section style={{display:'block',padding:12,border:'1px solid #475569'}}>
 <h3>Віртуальні вимірювання</h3><p>До 4 каналів · 1000 останніх кадрів · віртуальний час, не фізичні вимірювання</p>
 <div style={{display:'flex',flexWrap:'wrap',gap:12}}>{project.blocks.map(b=><label key={b.id}><input type="checkbox" checked={ids.includes(b.id)} disabled={!ids.includes(b.id)&&ids.length>=4} onChange={e=>setSelected(old=>e.target.checked?[...old.filter(id=>project.blocks.some(b=>b.id===id)),b.id]:old.filter(id=>id!==b.id))}/>{b.kind} {b.id.slice(0,7)}</label>)}</div>
 <button onClick={()=>setMode('scope')}>Осцилограф</button><button onClick={()=>setMode('logic')}>Логічний аналізатор</button>
 <select aria-label="Часове вікно" value={windowMs} onChange={e=>setWindowMs(Number(e.target.value))}>{[1000,5000,10000,30000,60000].map(n=><option key={n} value={n}>{n/1000} с</option>)}</select>
 <button disabled={!ids.length||!history.length} onClick={exportCSV}>Експорт CSV</button>
 <svg viewBox="0 0 840 290" style={{width:'100%',maxHeight:340,background:'#111827'}}>
 {Array.from({length:11},(_,i)=><g key={i}><line x1={80+i*74} y1={20} x2={80+i*74} y2={260} stroke="#334155"/><text x={80+i*74} y={280} fill="#cbd5e1" fontSize="10" textAnchor="middle">{((start+i*windowMs/10)/1000).toFixed(1)}s</text></g>)}
 {tracks.map((points,i)=><g key={ids[i]}><text x={4} y={35+i*60} fill={colors[i]} fontSize="11">CH{i+1}</text><path fill="none" stroke={colors[i]} strokeWidth="2" d={points.map((p,j)=>j===0?'M '+x(p.time)+' '+y(p.value,i):' H '+x(p.time)+' V '+y(p.value,i)).join('')}/></g>)}
 </svg>
 {mode==='scope'&&<p>Шкала: {lo.toPrecision(4)} … {hi.toPrecision(4)} (значення FBD)</p>}
 {mode==='logic'&&<p>Логічний режим: нуль = LOW, інше = HIGH.</p>}
 <table><thead><tr><th>Канал</th><th>Min</th><th>Max</th><th>Mean</th><th>Pk–Pk</th></tr></thead><tbody>{ids.map((id,i)=>{const s=statistics(visible,id);return <tr key={id}><td style={{color:colors[i]}}>CH{i+1}</td>{[s?.min,s?.max,s?.mean,s?.peakToPeak].map((v,j)=><td key={j}>{v===undefined?'—':v.toFixed(3)}</td>)}</tr>;})}</tbody></table>
 </section>;
}
