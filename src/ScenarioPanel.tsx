import {useState} from 'react';
import {tr} from './i18n';
import {outputType,type Block,type Kind,type Project} from './core';
import {runScenario,settable,settableBool,SCENARIO_LIMIT,SCENARIO_STEPS,SCENARIO_WAIT_MAX,type Scenario,type ScenarioResult,type ScenarioStep} from './scenarios';
import {useConfirm} from './ConfirmDialog';
import {localize,errorMessage} from './messages';
import type {Frame} from './simulator';
import {scenarioChannels} from './trace';

/** Type a scenario expects from a block: its output, or the level it drives on a GPIO/PWM pin. */
export function expectType(kind:Kind):'bool'|'number'|null{return kind==='output'?'bool':kind==='pwm'?'number':outputType(kind);}

type Props={project:Project;label:(b:Block)=>string;onChange:(s:Scenario[])=>void;onShow:(frames:Frame[],channels:string[])=>void};
/** Editor and runner for «set → wait → expect» scenarios stored in the project. */
export function ScenarioPanel({project,label,onChange,onShow}:Props){
 const list=project.scenarios??[];
 const [open,setOpen]=useState(0);
 const [results,setResults]=useState<Record<string,ScenarioResult>>({});
 const [error,setError]=useState('');
 const [ask,confirmDialog]=useConfirm();
 const current=list[Math.min(open,list.length-1)];
 const index=list.indexOf(current!);
 const inputs=project.blocks.filter(b=>settable(b.kind));
 const outputs=project.blocks.filter(b=>expectType(b.kind)!==null);
 const vars=project.variables??[];
 const update=(steps:ScenarioStep[],name=current!.name)=>{onChange(list.map((s,i)=>i===index?{name,steps}:s));setResults({});};
 const setStep=(k:number,t:ScenarioStep)=>update(current!.steps.map((s,i)=>i===k?t:s));
 function addScenario(){
  if(list.length>=SCENARIO_LIMIT)return;
  let n=list.length+1;while(list.some(s=>s.name===tr('Сценарій ')+n))n++;
  onChange([...list,{name:tr('Сценарій ')+n,steps:[]}]);setOpen(list.length);setResults({});
 }
 function newStep(op:ScenarioStep['op']):ScenarioStep{
  if(op==='wait')return {op,ms:1000};
  if(op==='set'){const b=inputs[0];return {op,block:b?.id??'',value:b&&settableBool(b.kind)?true:0};}
  const b=outputs[0];return b?{op,block:b.id,value:expectType(b.kind)==='bool'?true:0}:vars[0]?{op,variable:vars[0].name,value:0}:{op,block:'',value:true};
 }
 function run(which:Scenario[]){
  try{const r=Object.fromEntries(which.map(s=>[s.name,runScenario(project,s)]));setResults(o=>({...o,...r}));setError('');}
  catch(e){setError(errorMessage(e));}
 }
 const target=(t:ScenarioStep&{op:'expect'})=>t.block!==undefined?'b:'+t.block:'v:'+t.variable;
 const targetType=(t:ScenarioStep&{op:'expect'}):'bool'|'number'=>{if(t.block!==undefined){const b=project.blocks.find(x=>x.id===t.block);return b&&expectType(b.kind)==='bool'?'bool':'number';}return vars.find(v=>v.name===t.variable)?.type==='bool'?'bool':'number';};
 const valueInput=(kind:'bool'|'number',v:boolean|number|undefined,set:(x:boolean|number)=>void,aria:string)=>kind==='bool'
  ?<select aria-label={aria} value={v===true?'1':'0'} onChange={e=>set(e.target.value==='1')}><option value="1">TRUE</option><option value="0">FALSE</option></select>
  :<input aria-label={aria} type="number" step="any" style={{width:90}} value={typeof v==='number'?v:0} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n))set(n);}}/>;
 const passed=Object.values(results).filter(r=>r.passed).length,ran=Object.keys(results).length;
 return <section className="scenario-panel" style={{display:'block',padding:12,border:'1px solid #475569',margin:'12px 0'}}>
  {confirmDialog}
  <h3>{tr('Сценарії тестування')}</h3>
  <p>{tr('«Встанови вхід → почекай → перевір вихід». Запускаються на симуляторі з нуля, зберігаються у файлі проєкту і проходять у CI.')}</p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
   {list.map((s,i)=>{const r=results[s.name];return <button key={i} className={i===index?'active':''} onClick={()=>setOpen(i)}>{r?(r.passed?'✓ ':'✗ '):''}{s.name}</button>;})}
   <button onClick={addScenario} disabled={list.length>=SCENARIO_LIMIT}>{tr('+ Сценарій')}</button>
   {list.length>0&&<button onClick={()=>run(list)}>{tr('Запустити всі')}</button>}
   {ran>0&&<span className={passed===ran?'ok':'bad'}>{tr('Пройшли {0} з {1}',passed,ran)}</span>}
  </div>
  {error&&<p role="alert">{error}</p>}
  {current&&<div className="scenario">
   <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginTop:8}}>
    <input aria-label={tr('Назва сценарію')} value={current.name} maxLength={80} onChange={e=>{const name=e.target.value;if(name.trim()&&!list.some((s,i)=>i!==index&&s.name===name))update(current.steps,name);}}/>
    <button onClick={()=>run([current])}>{tr('Запустити')}</button>
    {results[current.name]&&<button onClick={()=>onShow(results[current.name].frames,scenarioChannels(current.steps,results[current.name].frames))}>{tr('Показати в осцилографі')}</button>}
    <button onClick={async()=>{if(await ask(tr('Видалити сценарій «')+current.name+'»?',tr('Видалити'))){onChange(list.filter((_,i)=>i!==index));setOpen(Math.max(0,index-1));setResults({});}}}>{tr('Видалити')}</button>
   </div>
   <ol>{current.steps.map((t,k)=>{const fail=results[current.name]?.failures.find(f=>f.step===k+1);return <li key={k} className={fail?'bad':''}>
    <select aria-label={tr('Дія')} value={t.op} onChange={e=>setStep(k,newStep(e.target.value as ScenarioStep['op']))}><option value="set">{tr('Встановити')}</option><option value="wait">{tr('Почекати')}</option><option value="expect">{tr('Перевірити')}</option></select>{' '}
    {t.op==='set'&&<>
     <select aria-label={tr('Вхід')} value={t.block} onChange={e=>{const b=inputs.find(x=>x.id===e.target.value);if(b)setStep(k,{op:'set',block:b.id,value:settableBool(b.kind)?Boolean(t.value):Number(t.value)||0});}}>{!inputs.some(b=>b.id===t.block)&&<option value={t.block}>{tr('— оберіть вхід —')}</option>}{inputs.map(b=><option key={b.id} value={b.id}>{label(b)}</option>)}</select>{' = '}
     {valueInput(settableBool(inputs.find(b=>b.id===t.block)?.kind??'input')?'bool':'number',t.value,v=>setStep(k,{...t,value:v}),tr('Значення входу'))}</>}
    {t.op==='wait'&&<><input aria-label={tr('Мілісекунди')} type="number" min={1} max={SCENARIO_WAIT_MAX} step={1} style={{width:90}} value={t.ms} onChange={e=>{const ms=Math.trunc(Number(e.target.value));if(ms>0&&ms<=SCENARIO_WAIT_MAX)setStep(k,{op:'wait',ms});}}/> {tr('мс')}</>}
    {t.op==='expect'&&<>
     <select aria-label={tr('Що перевірити')} value={target(t)} onChange={e=>{const [kind,id]=[e.target.value.slice(0,2),e.target.value.slice(2)];const next:ScenarioStep&{op:'expect'}=kind==='b:'?{op:'expect',block:id}:{op:'expect',variable:id};const ty=targetType(next);setStep(k,{...next,value:ty==='bool'?true:0});}}>
      {outputs.map(b=><option key={b.id} value={'b:'+b.id}>{label(b)}</option>)}{vars.map(v=><option key={v.name} value={'v:'+v.name}>{tr('змінна {0}',v.name)}</option>)}
      {t.block!==undefined&&!outputs.some(b=>b.id===t.block)&&<option value={target(t)}>{tr('— оберіть блок —')}</option>}
     </select>{' '}
     {targetType(t)==='number'&&<select aria-label={tr('Умова')} value={t.value!==undefined?'eq':'range'} onChange={e=>setStep(k,e.target.value==='eq'?{op:'expect',block:t.block,variable:t.variable,value:0}:{op:'expect',block:t.block,variable:t.variable,min:0,max:1})}><option value="eq">=</option><option value="range">{tr('у межах')}</option></select>}{' '}
     {t.value!==undefined||targetType(t)==='bool'?valueInput(targetType(t),t.value,v=>setStep(k,{op:'expect',block:t.block,variable:t.variable,value:v}),tr('Очікуване значення'))
      :<>{valueInput('number',t.min,v=>setStep(k,{...t,min:Math.min(Number(v),t.max??Infinity)}),tr('Мінімум'))} … {valueInput('number',t.max,v=>setStep(k,{...t,max:Math.max(Number(v),t.min??-Infinity)}),tr('Максимум'))}</>}</>}
    {' '}<button aria-label={tr('Вище')} disabled={k===0} onClick={()=>{const s=[...current.steps];[s[k-1],s[k]]=[s[k],s[k-1]];update(s);}}>↑</button>
    <button aria-label={tr('Нижче')} disabled={k===current.steps.length-1} onClick={()=>{const s=[...current.steps];[s[k],s[k+1]]=[s[k+1],s[k]];update(s);}}>↓</button>
    <button aria-label={tr('Видалити крок')} onClick={()=>update(current.steps.filter((_,i)=>i!==k))}>✕</button>
    {fail&&<div role="alert">✗ {localize(fail.message)}</div>}
   </li>;})}</ol>
   <div style={{display:'flex',gap:8}}>{(['set','wait','expect'] as const).map(op=><button key={op} disabled={current.steps.length>=SCENARIO_STEPS} onClick={()=>update([...current.steps,newStep(op)])}>+ {op==='set'?tr('Встановити'):op==='wait'?tr('Почекати'):tr('Перевірити')}</button>)}</div>
   {results[current.name]&&<p className={results[current.name].passed?'ok':'bad'}>{results[current.name].passed?tr('✓ Сценарій пройдено'):tr('✗ Помилок: {0}',results[current.name].failures.length)} · {tr('віртуальний час {0} мс',results[current.name].time)}</p>}
  </div>}
 </section>;
}
