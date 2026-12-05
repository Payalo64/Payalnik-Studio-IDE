import {isSensor,sensors} from './sensors';
import {defaultPID,type PIDConfig} from './pid';
import React,{useState,useEffect,useRef,useCallback,type SetStateAction} from 'react';
import {createRoot} from 'react-dom/client';
import {ReactFlow,Background,Controls,MiniMap,SelectionMode,Handle,Position,type NodeChange,type NodePositionChange,type NodeSelectionChange,type ReactFlowInstance,type Node,type Connection} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './style.css';
import {empty,generate,ports,usesPin,inputType,outputType,type Kind,type Project,type Block} from './core';
import {boards,validateBoard,type BoardId} from './boards';
import {statefulBlocks,isStateful} from './statefulBlocks';
import {DependencyPanel} from './DependencyPanel';
import {signalBlocks,isSignal,isThreshold} from './signalBlocks';
import {version} from '../package.json';
import {extraBlocks} from './extraBlocks';
import {SimulatorPanel} from './SimulatorPanel';
import {DevicePanel} from './DevicePanel';
import {UIDesigner} from './UIDesigner';
import {newUI,type UIProject} from './uiCore';
import {useDocument,readAutosave,writeAutosave,clearAutosave,isTypingTarget} from './editorState';
import {parseProject,serializeProject,emptyDoc,FILE_EXTENSION,NOTE_TEXT_LIMIT,type EditorDoc,type Note} from './projectFile';
import {copyFragment,readFragment,pasteFragment,removeItems,newNoteId,type Fragment} from './clipboard';
import {align,distribute,snapAll,layoutByFlow,applyPositions,boxesOf,snap,GRID,BLOCK_W,type AlignMode,type Box,type Positions} from './arrange';
import {checkProject,type Issue} from './check';
import {schemeToSvg,svgToPng} from './schemeExport';
import {generateCombined,validateStudio,type StudioProject} from './combined';
const names:Record<Kind,string>={pid:'PID',counterUD:'COUNTER U/D',input:'GPIO IN',output:'GPIO OUT',constant:'CONST',not:'NOT',and:'AND',or:'OR',xor:'XOR',adc:'ADC',number:'NUMBER',add:'ADD',subtract:'SUBTRACT',multiply:'MULTIPLY',greater:'GREATER',pwm:'PWM',timer:'TON',counter:'COUNTER',uiBool:'UI SWITCH',uiNumber:'UI SLIDER',...Object.fromEntries(Object.entries(sensors).map(([k,d])=>[k,d.label])),...Object.fromEntries(Object.entries(signalBlocks).map(([k,d])=>[k,d.label])),...Object.fromEntries(Object.entries(extraBlocks).map(([k,d])=>[k,d.label])),...Object.fromEntries(Object.entries(statefulBlocks).map(([k,d])=>[k,d.label]))} as Record<Kind,string>;
function BlockView({data}:{data:Record<string,unknown>}){
 const b=data.block as Block;
 return <div className="block"><strong>{names[b.kind]}</strong><small>{b.id} {usesPin(b.kind)?'GPIO '+b.pin:b.kind==='constant'?String(b.value):''}</small>{ports(b.kind).map((p,i)=><Handle key={p} id={p} type="target" position={Position.Left} style={{top:25+i*19}}/>)}{outputType(b.kind)!==null&&<Handle id="out" type="source" position={Position.Right}/>}</div>;
}
function NoteView({data,selected}:{data:Record<string,unknown>;selected?:boolean}){
 const n=data.note as Note,onText=data.onText as (id:string,text:string)=>void;
 return <div className={'note'+(selected?' note-selected':'')} style={{width:n.w}}><textarea className="nodrag" aria-label="Коментар на схемі" placeholder="Коментар…" maxLength={NOTE_TEXT_LIMIT} value={n.text} onChange={e=>onText(n.id,e.target.value)}/></div>;
}
const nodeTypes={block:BlockView,note:NoteView};
function downloadBlob(name:string,blob:Blob){const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
function download(name:string,data:string){downloadBlob(name,new Blob([data],{type:'text/plain'}));}
const ALIGN:[AlignMode,string,string][]=[['left','⇤','Вирівняти ліворуч'],['hcenter','↔','Центр по горизонталі'],['right','⇥','Вирівняти праворуч'],['top','⤒','Вирівняти вгору'],['vcenter','↕','Центр по вертикалі'],['bottom','⤓','Вирівняти вниз']];
function App(){
 const [error,setError]=useState('');const [code,setCode]=useState('');
 const [withDisplay,setWithDisplay]=useState(false);
 const [tab,setTab]=useState<'fbd'|'ui'|'sim'|'libraries'|'hardware'>('fbd');
 const [query,setQuery]=useState('');
 const [board,setBoard]=useState<BoardId>('esp32dev');
 const D=useDocument(emptyDoc);
 const p=D.doc.logic,display=D.doc.display,notes=D.doc.notes;
 const setP=(v:SetStateAction<Project>,key?:string)=>D.update(d=>({...d,logic:typeof v==='function'?v(d.logic):v}),key);
 const setDisplay=(v:SetStateAction<UIProject>)=>D.update(d=>({...d,display:typeof v==='function'?v(d.display):v}),'ui');
 const [selection,setSelection]=useState<string[]>([]);
 const selected=selection.length===1?selection[0]:'';
 const setSelected=(id:string)=>setSelection(id?[id]:[]);
 const ids=selection;
 const [issues,setIssues]=useState<Issue[]|null>(null);
 const [fileName,setFileName]=useState('project');
 const [findText,setFindText]=useState('');const findIndex=useRef(0);
 const rf=useRef<Pick<ReactFlowInstance,'setCenter'|'screenToFlowPosition'>|null>(null);
 const clip=useRef<Fragment|null>(null);const pasteCount=useRef(0);
 const [restore,setRestore]=useState(()=>{const t=readAutosave();if(!t)return null;try{const r=parseProject(t);return r.doc.logic.blocks.length||r.doc.notes.length?r:null;}catch{return null;}});
 const label=(k:Kind)=>names[k];
 useEffect(()=>{if(restore||!D.dirty)return;const t=window.setTimeout(()=>writeAutosave(serializeProject(D.doc,board,version)),1500);return ()=>window.clearTimeout(t);},[D.doc,D.dirty,board,restore]);
 useEffect(()=>{const h=(e:BeforeUnloadEvent)=>{if(D.dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',h);return ()=>window.removeEventListener('beforeunload',h);},[D.dirty]);
 function loadDoc(doc:EditorDoc,next?:BoardId){D.reset(doc);if(next)setBoard(next);setSelection([]);setIssues(null);setCode('');setError('');}
 function newProject(){if(D.dirty&&!window.confirm('Незбережені зміни буде втрачено. Продовжити?'))return;loadDoc(emptyDoc());setFileName('project');clearAutosave();}
 function save(){download(fileName+FILE_EXTENSION,serializeProject(D.doc,board,version));D.markSaved(D.doc);clearAutosave();}
 async function openFile(f:File){if(D.dirty&&!window.confirm('Незбережені зміни буде втрачено. Відкрити інший проєкт?'))return;try{const r=parseProject(await f.text());loadDoc(r.doc,r.board);setFileName(f.name.replace(/\.(payalnik|json)$/i,'')||'project');}catch(err){setError(String(err));}}
 function focusBlock(id:string){setSelected(id);const b=p.blocks.find(b=>b.id===id);if(b)void rf.current?.setCenter(b.x+BLOCK_W/2,b.y+40,{zoom:1.2,duration:300});}
 function runCheck(){setIssues(checkProject(p,board,label));setTab('fbd');}
 async function exportScheme(kind:'svg'|'png'){try{const svg=schemeToSvg(p,notes,label,fileName);if(kind==='svg')downloadBlob(fileName+'.svg',new Blob([svg],{type:'image/svg+xml'}));else downloadBlob(fileName+'.png',await svgToPng(svg));}catch(e){setError(String(e));}}
 function removeSelection(){if(!ids.length)return;D.update(d=>({...d,...removeItems(d.logic,d.notes,ids)}));setSelection([]);}
 function insert(f:Fragment,offset:number){const r=pasteFragment(p,notes,f,{x:offset,y:offset});D.update(d=>({...d,logic:r.logic,notes:r.notes}));setSelection(r.ids);}
 async function copy(){if(!ids.length)return;const f=copyFragment(p,notes,ids);clip.current=f;pasteCount.current=0;try{await navigator.clipboard.writeText(JSON.stringify(f));}catch{/* the in-app clipboard still works */}}
 async function cut(){await copy();removeSelection();}
 async function paste(){let f=clip.current;try{f=readFragment(await navigator.clipboard.readText())??f;}catch{/* clipboard read denied: use the in-app copy */}if(!f)return;pasteCount.current++;insert(f,40*pasteCount.current);}
 function duplicate(){if(ids.length)insert(copyFragment(p,notes,ids),40);}
 function selectAll(){setSelection([...p.blocks.map(b=>b.id),...notes.map(n=>n.id)]);}
 function arrange(make:(boxes:Box[])=>Positions){const pos=make(boxesOf(p,notes,ids));if(pos.size)D.update(d=>({...d,...applyPositions(d.logic,d.notes,pos)}));}
 function addNote(){const c=rf.current?.screenToFlowPosition({x:window.innerWidth/2,y:window.innerHeight/2})??{x:80,y:80};const n:Note={id:newNoteId(),text:'',x:snap(c.x-120),y:snap(c.y-40),w:240};D.update(d=>({...d,notes:[...d.notes,n]}));setSelection([n.id]);}
 const noteText=useCallback((id:string,text:string)=>D.update(d=>({...d,notes:d.notes.map(n=>n.id===id?{...n,text}:n)}),'note:'+id),[D.update]);
 function find(){const q=findText.trim().toLowerCase();if(!q)return;const hits=p.blocks.filter(b=>(names[b.kind]+' '+b.id+(usesPin(b.kind)?' gpio '+b.pin:'')).toLowerCase().includes(q));if(!hits.length){setError('На схемі не знайдено: '+findText);return;}setError('');focusBlock(hits[findIndex.current++%hits.length].id);}
 useEffect(()=>{const h=(e:KeyboardEvent)=>{if(isTypingTarget(e.target)||!(e.ctrlKey||e.metaKey))return;const k=e.key.toLowerCase();
  if(k==='z'&&!e.shiftKey){e.preventDefault();D.undo();}
  else if(k==='y'||(k==='z'&&e.shiftKey)){e.preventDefault();D.redo();}
  else if(k==='s'){e.preventDefault();save();}
  else if(tab!=='fbd')return;
  else if(k==='c'){e.preventDefault();void copy();}
  else if(k==='x'){e.preventDefault();void cut();}
  else if(k==='v'){e.preventDefault();void paste();}
  else if(k==='d'){e.preventDefault();duplicate();}
  else if(k==='a'){e.preventDefault();selectAll();}
  else if(k==='f'){e.preventDefault();document.getElementById('scheme-find')?.focus();}
 };window.addEventListener('keydown',h);return ()=>window.removeEventListener('keydown',h);});
 useEffect(()=>{setCode('');},[p,board,display]);
 const active=p.blocks.find(b=>b.id===selected);
 function patch(v:Partial<Block>){setP(old=>({...old,blocks:old.blocks.map(b=>b.id===selected?{...b,...v}:b)}),'patch:'+selected);}
 function add(kind:Kind){const id='n'+crypto.randomUUID().replaceAll('-','');setP(old=>({...old,blocks:[...old.blocks,{id,kind,pin:boards[board].gpio.find(pin=>!old.blocks.some(b=>usesPin(b.kind)&&b.pin===pin)&&((kind!=='output'&&kind!=='pwm'&&!isSensor(kind))||!boards[board].inputOnly.includes(pin))&&(kind!=='adc'||boards[board].adc.includes(pin))&&(kind!=='pwm'||boards[board].pwm.includes(pin))&&(!(kind==='input')||!(board==='nodemcuv2'&&pin===17)&&!(board==='nanoatmega328'&&pin>=20)))??-1,value:false,number:0,interval:isSensor(kind)?sensors[kind].minInterval:1000,x:snap(80+old.blocks.length*25),y:snap(80+old.blocks.length*25)}]}));setSelected(id);}
 const nodes:Node[]=[...p.blocks.map(b=>({id:b.id,type:'block',position:{x:b.x,y:b.y},data:{block:b},selected:selection.includes(b.id)})),...notes.map(n=>({id:n.id,type:'note',position:{x:n.x,y:n.y},data:{note:n,onText:noteText},selected:selection.includes(n.id)}))];
 function change(changes:NodeChange[]){
  const sel=changes.filter((c):c is NodeSelectionChange=>c.type==='select');
  if(sel.length)setSelection(old=>{const set=new Set(old);for(const c of sel){if(c.selected)set.add(c.id);else set.delete(c.id);}return [...set];});
  const removed=changes.flatMap(c=>c.type==='remove'?[c.id]:[]);
  if(removed.length){D.update(d=>({...d,...removeItems(d.logic,d.notes,removed)}));setSelection(old=>old.filter(id=>!removed.includes(id)));}
  const moved=changes.filter((c):c is NodePositionChange=>c.type==='position'&&!!c.position);
  if(moved.length){const pos:Positions=new Map(moved.map(c=>[c.id,{x:c.position!.x,y:c.position!.y}] as [string,{x:number;y:number}]));D.update(d=>({...d,...applyPositions(d.logic,d.notes,pos)}),'drag:'+[...pos.keys()].sort().join(','));}
 }
 function connect(c:Connection){if(!c.targetHandle||c.source===c.target||p.wires.some(w=>w.target===c.target&&w.port===c.targetHandle))return;const s=p.blocks.find(b=>b.id===c.source),t=p.blocks.find(b=>b.id===c.target);if(!s||!t||outputType(s.kind)!==inputType(t.kind)){setError('Несумісні типи сигналів');return;}setError('');setP(old=>({...old,wires:[...old.wires,{source:c.source,target:c.target,port:c.targetHandle!}]}));}
 function build(){try{const warnings=validateBoard(p,board);setCode(generate(p));setError(warnings.join('; '));}catch(e){setError(String(e));setCode('');}}
 return <main><header><b>PAYALNIK STUDIO IDE</b><span>Alpha {version.replace(/-.*/,'')}</span><button onClick={()=>setTab('fbd')}>FBD</button><button onClick={()=>setTab('ui')}>UI Designer</button><button onClick={()=>setTab('sim')}>Симулятор</button><button onClick={()=>setTab('libraries')}>Бібліотеки</button><button onClick={()=>setTab('hardware')}>Обладнання</button><select aria-label="Плата" value={board} onChange={e=>{setBoard(e.target.value as BoardId);setCode('');}}>{Object.entries(boards).map(([id,b])=><option key={id} value={id}>{b.name}</option>)}</select><button onClick={newProject}>Новий</button><button onClick={save} title="Ctrl+S">Зберегти{D.dirty?' •':''}</button><label className="button">Відкрити<input hidden type="file" accept=".payalnik,.json" onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(f)await openFile(f);}}/></label><button aria-label="Скасувати" title="Скасувати (Ctrl+Z)" disabled={!D.canUndo} onClick={D.undo}>↶</button><button aria-label="Повторити" title="Повторити (Ctrl+Y)" disabled={!D.canRedo} onClick={D.redo}>↷</button><button onClick={runCheck}>Перевірити</button><button onClick={()=>void exportScheme('png')}>PNG</button><button onClick={()=>void exportScheme('svg')}>SVG</button><button onClick={build}>Генерувати FBD C++</button><button onClick={()=>{try{validateBoard(p,board);download('combined.cpp',generateCombined(p,display));setError('');}catch(e){setError(String(e));setTab('fbd');}}}>Експорт FBD + LVGL</button></header>{restore&&<div className="restore-banner" role="status">Знайдено автозбережений проєкт ({restore.doc.logic.blocks.length} блоків). <button onClick={()=>{const r=restore;D.update(()=>r.doc);if(r.board)setBoard(r.board);setRestore(null);}}>Відновити</button><button onClick={()=>{clearAutosave();setRestore(null);}}>Відкинути</button></div>}{tab==='hardware'&&<div style={{flex:1,overflow:'auto',padding:16}}><h2>{boards[board].name}</h2><p>Logic: {boards[board].voltage} V · ADC: {boards[board].adcBits} bit · PWM: 8 bit</p><p>PlatformIO: {boards[board].platform} / {boards[board].target}</p><table><thead><tr><th>GPIO</th><th>ADC</th><th>PWM</th><th>Призначення</th><th>Застереження</th></tr></thead><tbody>{boards[board].gpio.map(pin=><tr key={pin}><td>{pin}</td><td>{boards[board].adc.includes(pin)?'✓':'—'}</td><td>{boards[board].pwm.includes(pin)?'✓':'—'}</td><td>{p.blocks.filter(b=>usesPin(b.kind)&&b.pin===pin).map(b=>names[b.kind]+' '+b.id.slice(0,8)).join(', ')||'Вільний'}</td><td>{boards[board].inputOnly.includes(pin)?'Input only ':''}{boards[board].caution.includes(pin)?'Перевірити плату':''}</td></tr>)}</tbody></table><button onClick={()=>download('wiring.csv',['gpio,block,kind',...p.blocks.filter(b=>usesPin(b.kind)).map(b=>[b.pin,b.id,b.kind].join(','))].join('\n'))}>Експорт GPIO CSV</button></div>}{tab==='libraries'&&<DependencyPanel/>}{tab==='sim'&&<SimulatorPanel project={p} board={board}/>}<div style={{display:tab==='ui'?'flex':'none',flex:1,minHeight:0}}><UIDesigner p={display} setP={setDisplay} logic={p}/></div><section style={{display:tab==='fbd'?'flex':'none'}}><aside><h3>Блоки</h3><input aria-label="Пошук блоків" placeholder="Пошук…" value={query} onChange={e=>setQuery(e.target.value)}/>{(Object.keys(names) as Kind[]).filter(k=>(names[k]+' '+k).toLowerCase().includes(query.trim().toLowerCase())).map(k=><button key={k} onClick={()=>add(k)}>{names[k]}</button>)}</aside><article style={{display:'flex',flexDirection:'column'}}><div className="canvas-tools"><input id="scheme-find" aria-label="Знайти на схемі" placeholder="Знайти на схемі (Ctrl+F)" value={findText} onChange={e=>{setFindText(e.target.value);findIndex.current=0;}} onKeyDown={e=>{if(e.key==='Enter')find();}}/><button onClick={addNote}>+ Коментар</button>{ALIGN.map(([mode,icon,title])=><button key={mode} aria-label={title} title={title} disabled={ids.length<2} onClick={()=>arrange(b=>align(b,mode))}>{icon}</button>)}<button aria-label="Розподілити по горизонталі" title="Розподілити по горизонталі" disabled={ids.length<3} onClick={()=>arrange(b=>distribute(b,'x'))}>⇹</button><button aria-label="Розподілити по вертикалі" title="Розподілити по вертикалі" disabled={ids.length<3} onClick={()=>arrange(b=>distribute(b,'y'))}>⇳</button><button title="Розкласти виділене за потоком сигналу" disabled={!ids.length} onClick={()=>arrange(()=>layoutByFlow(p,ids))}>Розкласти</button><button title="Вирівняти виділене по сітці" disabled={!ids.length} onClick={()=>arrange(snapAll)}>До сітки</button></div><div style={{flex:1,minHeight:0}}><ReactFlow nodes={nodes} nodeTypes={nodeTypes} edges={p.wires.map(w=>({id:w.target+':'+w.port,source:w.source,target:w.target,targetHandle:w.port,sourceHandle:'out'}))} onNodesChange={change} onNodeClick={(e,n)=>{if(!e.shiftKey&&!e.ctrlKey&&!e.metaKey)setSelected(n.id);}} onConnect={connect} onEdgesDelete={edges=>setP(old=>{const wires=old.wires.filter(w=>!edges.some(e=>e.id===w.target+':'+w.port));return wires.length===old.wires.length?old:{...old,wires};})} onInit={i=>{rf.current={setCenter:i.setCenter,screenToFlowPosition:i.screenToFlowPosition};}} snapToGrid snapGrid={[GRID,GRID]} selectionOnDrag panOnDrag={[1,2]} selectionMode={SelectionMode.Partial} multiSelectionKeyCode={['Shift','Control','Meta']} deleteKeyCode={['Delete','Backspace']} fitView><Background gap={GRID}/><Controls/><MiniMap pannable zoomable/></ReactFlow></div></article><aside><h3>Властивості</h3>{active&&<><p>{names[active.kind]}</p>{usesPin(active.kind)&&<label>GPIO<input type="number" min="0" max={Math.max(...boards[board].gpio)} value={active.pin} onChange={e=>patch({pin:Number(e.target.value)})}/></label>}{(active.kind==='uiBool'||active.kind==='uiNumber')&&<label>Віджет<select value={active.widget??''} onChange={e=>patch({widget:e.target.value||undefined})}><option value="">Оберіть віджет</option>{display.screens.flatMap(s=>s.widgets.filter(w=>w.kind===(active.kind==='uiBool'?'switch':'slider')&&!w.signal).map(w=><option key={w.id} value={w.id}>{s.name} · {w.text} · {w.id.slice(0,8)}</option>))}</select></label>}{(isSensor(active.kind)||active.kind==='pid'||isSignal(active.kind)||active.kind==='timer'||(isStateful(active.kind)&&statefulBlocks[active.kind].timed))&&<label>{active.kind==='hysteresis'||active.kind==='deadBand'?'Поріг ± (одиниці сигналу)':active.kind==='ramp'?'Мілісекунд на одиницю':active.kind==='integrator'||active.kind==='derivative'?'Масштаб часу (мс)':'Період / затримка (мс)'}<input type="number" min={isSensor(active.kind)?sensors[active.kind].minInterval:isThreshold(active.kind)?0.001:1} step={isThreshold(active.kind)?'any':1} max="2147483647" value={active.interval??1000} onChange={e=>patch({interval:Number(e.target.value)})}/></label>}{active.kind==='pid'&&<><p>Вхід a: SP · b: PV</p>{(Object.keys(defaultPID) as (keyof PIDConfig)[]).map(k=><label key={k}>{k}<input type="number" step="any" value={(active.pid??defaultPID)[k]} onChange={e=>patch({pid:{...(active.pid??defaultPID),[k]:Number(e.target.value)}})}/></label>)}</>}{active.kind==='counterUD'&&<p>a: UP · b: DOWN · reset: RESET</p>}{active.kind==='number'&&<label>Число<input type="number" value={active.number??0} onChange={e=>patch({number:Number(e.target.value)})}/></label>}{active.kind==='constant'&&<label>TRUE <input type="checkbox" checked={active.value} onChange={e=>patch({value:e.target.checked})}/></label>}<button onClick={removeSelection}>Видалити</button></>}{ids.length>1&&<><p>Виділено елементів: {ids.length}</p><button onClick={()=>void copy()}>Копіювати</button><button onClick={duplicate}>Дублювати</button><button onClick={removeSelection}>Видалити виділене</button></>}</aside></section><footer style={{display:tab==='fbd'?'block':'none'}}><label><input type="checkbox" checked={withDisplay} onChange={e=>setWithDisplay(e.target.checked)}/> Компіляція FBD + LVGL (LCDWiki)</label><DevicePanel board={board} withDisplay={withDisplay} getSketch={()=>{const warnings=validateBoard(p,board);if(warnings.length&&!window.confirm(warnings.join('\n')))throw Error('Cancelled');if(withDisplay){if(board!=='lcdwiki-e32r40t'||display.width!==480||display.height!==320)throw Error('Select LCDWiki E32R40T and 480×320');return generateCombined(p,display);}return generate(p);}}/><div>Генератор Arduino C++ {code&&<button onClick={()=>download('sketch.ino',code)}>Експорт INO</button>}</div>{issues&&<div className="issues" role="status"><b>{issues.some(i=>i.level==='error')?'Перевірка: є помилки':'Перевірка: помилок немає'}</b> <button onClick={()=>setIssues(null)}>×</button><ul>{issues.map((i,n)=><li key={n} className={i.level}>{i.blockId?<button className="link" onClick={()=>focusBlock(i.blockId!)}>{i.message}</button>:i.message}</li>)}</ul></div>}{error&&<p role="alert">{error}</p>}<pre>{code||'Додайте блоки та з’єднайте їх. GPIO потребують перевірки для конкретної плати.'}</pre></footer></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
