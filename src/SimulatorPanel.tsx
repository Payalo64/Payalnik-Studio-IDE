import {isSensor,sensors} from './sensors';
import {useEffect,useRef,useState} from 'react';
import {TracePanel} from './TracePanel';
import {ScenarioPanel} from './ScenarioPanel';
import type {Scenario} from './scenarios';
import {StandView} from './StandView';
import {appendFrame,TRACE_LIMIT} from './trace';
import {Simulator,type Frame,type Signal} from './simulator';
import type {Block,Project} from './core';
import {validateBoard,type BoardId} from './boards';
import {errorMessage} from './messages';
export function SimulatorPanel({project,board,label,onScenarios}:{project:Project;board:BoardId;label:(b:Block)=>string;onScenarios:(s:Scenario[])=>void}){
 const runtime=useRef<Simulator|null>(null);
 const [inputs,setInputs]=useState<Record<string,Signal>>({});
 const inputRef=useRef(inputs);
 const [history,setHistory]=useState<Frame[]>([]);
 const [frame,setFrame]=useState<Frame|null>(null);
 const [running,setRunning]=useState(false);
 const [error,setError]=useState('');
 const [period,setPeriod]=useState(100);
 useEffect(()=>{inputRef.current=inputs;},[inputs]);
 // Editing scenarios must not restart a running simulation: only the logic resets it.
 const logicKey=JSON.stringify({...project,scenarios:undefined});
 useEffect(()=>{runtime.current=null;setRunning(false);setFrame(null);setHistory([]);setInputs({});setError('');},[logicKey,board]);
 function step(){
  try{
   if(!runtime.current){validateBoard(project,board);runtime.current=new Simulator(project);}
   const next=runtime.current.step(inputRef.current,period);setFrame(next);setHistory(h=>appendFrame(h,next));setError('');
  }catch(e){setError(errorMessage(e));setRunning(false);runtime.current=null;}
 }
 useEffect(()=>{if(!running)return;const timer=window.setInterval(step,period);return()=>window.clearInterval(timer);},[running,period,project,board]);
 const sources=project.blocks.filter(b=>isSensor(b.kind)||['input','adc','uiBool','uiNumber'].includes(b.kind));
 return <div className="sim-panel" style={{overflow:'auto',flex:1,padding:16}}>
 <h2>Симулятор FBD</h2><p>Віртуальний час. Не керує фізичним обладнанням.</p>
 <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button disabled={running} onClick={()=>{step();}}>Крок</button><button onClick={()=>setRunning(v=>!v)}>{running?'Пауза':'Запуск'}</button><button onClick={()=>{setRunning(false);runtime.current=null;setFrame(null);setHistory([]);setError('');}}>Скинути</button><select aria-label="Крок симуляції" value={period} onChange={e=>setPeriod(Number(e.target.value))}>{[20,50,100,250,500,1000].map(n=><option key={n} value={n}>{n} мс</option>)}</select></div>
 <p>Віртуальний час: {frame?.time??0} мс</p>{frame?.variables&&Object.keys(frame.variables).length>0&&<p className="sim-vars">Змінні: {Object.entries(frame.variables).map(([k,v])=><span key={k}>{k} = <b>{typeof v==='boolean'?(v?'TRUE':'FALSE'):String(Math.round(v*1000)/1000)}</b> </span>)}</p>}{error&&<p role="alert">{error}</p>}
 <h3>Віртуальний стенд</h3><StandView project={project} board={board} inputs={inputs} setInput={(id,v)=>setInputs(o=>({...o,[id]:v}))} frame={frame}/><details><summary>Входи списком</summary><h3>Віртуальні входи</h3>{sources.map(b=><div key={b.id}><label>{b.kind} {b.kind==='input'||b.kind==='adc'?'GPIO '+b.pin:b.id.slice(0,8)} {b.kind==='input'||b.kind==='uiBool'?<input type="checkbox" checked={inputs[b.id]===true} onChange={e=>setInputs(v=>({...v,[b.id]:e.target.checked}))}/>:isSensor(b.kind)?<input type="number" step="any" min={sensors[b.kind].min} max={sensors[b.kind].max} value={Number(inputs[b.id]??Math.max(0,sensors[b.kind].min))} onChange={e=>{const n=e.target.valueAsNumber;if(isSensor(b.kind)&&Number.isFinite(n)&&n>=sensors[b.kind].min&&n<=sensors[b.kind].max)setInputs(v=>({...v,[b.id]:n}));}}/>:<><input type="range" min={0} max={b.kind==='adc'?4095:100} value={Number(inputs[b.id]??0)} onChange={e=>setInputs(v=>({...v,[b.id]:Number(e.target.value)}))}/><output>{Number(inputs[b.id]??0)}</output></>}</label></div>)}</details>
 <ScenarioPanel project={project} label={label} onChange={onScenarios} onShow={frames=>{setRunning(false);runtime.current=null;setHistory(frames.slice(-TRACE_LIMIT));setFrame(frames.at(-1)??null);}}/>
 <TracePanel history={history} project={project} label={label}/><h3>Монітор сигналів</h3><table style={{width:'100%',textAlign:'left'}}><thead><tr><th>Блок</th><th>Тип</th><th>Значення</th></tr></thead><tbody>{project.blocks.map(b=>{const v=frame?.values[b.id];return <tr key={b.id}><td>{b.id.slice(0,10)}</td><td>{b.kind}</td><td>{v===undefined?'—':typeof v==='boolean'?(v?'TRUE / HIGH':'FALSE / LOW'):String(v)}</td></tr>;})}</tbody></table>
 </div>;
}
