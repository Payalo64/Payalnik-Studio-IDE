import {useEffect,useState} from 'react';
import {tr} from './i18n';
import type {Frame} from './simulator';
import type {Block,Project} from './core';
import {samples,statistics,traceCSV,traceVCD,pulseMeasurements,triggeredWindow,type Edge} from './trace';
const colors=['#34d399','#38bdf8','#fbbf24','#e879f9'];
export function TracePanel({history,project,label,preset,live}:{history:Frame[];project:Project;label?:(b:Block)=>string;preset?:{ids:string[]}|null;live?:boolean}){
 const [selected,setSelected]=useState<string[]>([]);
 useEffect(()=>{if(preset)setSelected(preset.ids.slice(0,4));},[preset]);
 const [mode,setMode]=useState<'scope'|'logic'>('scope');
 const [windowMs,setWindowMs]=useState(10000);
 const [triggerMode,setTriggerMode]=useState<'auto'|Edge>('auto');
 const [triggerId,setTriggerId]=useState('');
 const [level,setLevel]=useState(0.5);
 const ids=selected.filter(id=>project.blocks.some(b=>b.id===id));
 const trigger=triggerMode==='auto'?null:triggeredWindow(history,ids.includes(triggerId)?triggerId:ids[0]??'',level,triggerMode,windowMs);
 const latest=history.at(-1)?.time??0;
 const start=trigger?.start??Math.max(0,latest-windowMs);
 const end=start+windowMs;
 const visible=history.filter(f=>f.time>=start&&f.time<=end);
 const x=(t:number)=>80+740*(t-start)/Math.max(1,windowMs);
 const tracks=ids.map(id=>samples(visible,id));
 const all=tracks.flatMap(t=>t.map(p=>p.value));const lo=Math.min(0,...all),hi=Math.max(1,...all);
 const y=(v:number,i:number)=>mode==='logic'?35+i*60+(v!==0?0:35):250-220*(v-lo)/(hi-lo);
 function exportCSV(){
  const url=URL.createObjectURL(new Blob([traceCSV(history,ids)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='fbd-trace.csv';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 /** PulseView / GTKWave: channels named «label_id», time in ms. */
 function exportVCD(){
  const name=(id:string)=>{const b=project.blocks.find(x=>x.id===id);return (b&&label?label(b):'')+'_'+id.slice(0,8);};
  const url=URL.createObjectURL(new Blob([traceVCD(history,ids,name)],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='fbd-trace.vcd';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section style={{display:'block',padding:12,border:'1px solid #475569'}}>
 <h3>{live?tr('Вимірювання з плати'):tr('Віртуальні вимірювання')}</h3><p>{(live?tr('До 4 каналів · 1000 останніх кадрів · значення з плати, час — за приходом кадрів по USB'):tr('До 4 каналів · 1000 останніх кадрів · віртуальний час, не фізичні вимірювання'))}</p>
 <div style={{display:'flex',flexWrap:'wrap',gap:12}}>{project.blocks.map(b=><label key={b.id}><input type="checkbox" checked={ids.includes(b.id)} disabled={!ids.includes(b.id)&&ids.length>=4} onChange={e=>setSelected(old=>e.target.checked?[...old.filter(id=>project.blocks.some(b=>b.id===id)),b.id]:old.filter(id=>id!==b.id))}/>{b.kind} {b.id.slice(0,7)}</label>)}</div>
 <button onClick={()=>setMode('scope')}>{tr('Осцилограф')}</button><button onClick={()=>setMode('logic')}>{tr('Логічний аналізатор')}</button>
 <select aria-label={tr('Часове вікно')} value={windowMs} onChange={e=>setWindowMs(Number(e.target.value))}>{[1000,5000,10000,30000,60000].map(n=><option key={n} value={n}>{tr('{0} с',n/1000)}</option>)}</select>
 <label>{tr('Тригер')} <select value={triggerMode} onChange={e=>setTriggerMode(e.target.value as 'auto'|Edge)}><option value="auto">AUTO</option><option value="rising">Rising</option><option value="falling">Falling</option></select></label><label>{tr('Канал')} <select value={ids.includes(triggerId)?triggerId:ids[0]??''} onChange={e=>setTriggerId(e.target.value)}>{ids.map((id,i)=><option key={id} value={id}>CH{i+1}</option>)}</select></label><label>{tr('Рівень')} <input type="number" step="any" value={level} onChange={e=>setLevel(Number(e.target.value))}/></label><p>{triggerMode==='auto'?'AUTO':trigger?tr('Синхронізовано'):tr('Очікування повного кадру; показано останні дані')}</p><button disabled={!ids.length||!history.length} onClick={exportCSV}>{tr('Експорт CSV')}</button><button disabled={!ids.length||!history.length} title={tr('Value Change Dump для PulseView або GTKWave')} onClick={exportVCD}>{tr('Експорт VCD')}</button>
 <svg viewBox="0 0 840 290" style={{width:'100%',maxHeight:340,background:'#111827'}}>
 {Array.from({length:11},(_,i)=><g key={i}><line x1={80+i*74} y1={20} x2={80+i*74} y2={260} stroke="#334155"/><text x={80+i*74} y={280} fill="#cbd5e1" fontSize="10" textAnchor="middle">{((start+i*windowMs/10)/1000).toFixed(1)}s</text></g>)}
 {trigger&&<line x1={x(trigger.trigger)} x2={x(trigger.trigger)} y1={20} y2={260} stroke="#f97316" strokeDasharray="5 3"/>}
 {tracks.map((points,i)=><g key={ids[i]}><text x={4} y={35+i*60} fill={colors[i]} fontSize="11">CH{i+1}</text><path fill="none" stroke={colors[i]} strokeWidth="2" d={points.map((p,j)=>j===0?'M '+x(p.time)+' '+y(p.value,i):' H '+x(p.time)+' V '+y(p.value,i)).join('')}/></g>)}
 </svg>
 {mode==='scope'&&<p>{tr('Шкала: {0} … {1} (значення FBD)',lo.toPrecision(4),hi.toPrecision(4))}</p>}
 {mode==='logic'&&<p>{tr('Логічний режим: нуль = LOW, інше = HIGH.')}</p>}
 <table><thead><tr><th>{tr('Канал')}</th><th>Min</th><th>Max</th><th>Mean</th><th>Pk–Pk</th><th>Hz</th><th>Period ms</th><th>Duty %</th></tr></thead><tbody>{ids.map((id,i)=>{const s=statistics(visible,id);const m=pulseMeasurements(samples(visible,id),level);return <tr key={id}><td style={{color:colors[i]}}>CH{i+1}</td>{[s?.min,s?.max,s?.mean,s?.peakToPeak,m?.frequencyHz,m?.periodMs,m?.dutyPercent].map((v,j)=><td key={j}>{v===undefined?'—':v.toFixed(3)}</td>)}</tr>;})}</tbody></table><p>{(live?tr('Частота та Duty Cycle оцінюються за повними циклами на заданому порозі. Точність обмежена періодом опитування плати.'):tr('Частота та Duty Cycle оцінюються за повними циклами на заданому порозі. Точність обмежена кроком симуляції.'))}</p>
 </section>;
}
