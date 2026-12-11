import {useMemo,useState} from 'react';
import {tr} from './i18n';
import type {Kind,Project} from './core';
import type {BoardId} from './boards';
import {wiringModel,wiringSvg,jpegPdf} from './wiring';
import {boardViewModel,boardViewSvg,connectionsCsv,kicadNetlist} from './boardView';
import {Bench3D} from './Bench3D';
import {breadboardSvg} from './breadboard';
import {errorMessage,localize} from './messages';
import {generate} from './core';
import {inoSketch} from './inoExport';
import {wokwiFiles,wokwiSupported} from './wokwi';
import {zipStore} from './zip';
import depsText from '../src-tauri/firmware/sensor_deps.txt?raw';
import boardsTxt from '../src-tauri/firmware/boards.txt?raw';

/** Arduino CLI FQBN of the board from boards.txt (id|platform|version|PlatformIO board|FQBN). */
const fqbnOf=(board:BoardId)=>boardsTxt.split(/\r?\n/).map(l=>l.split('|')).find(f=>f[0]===board)?.[4]?.trim()??'';

function saveBlob(blob:Blob,name:string){
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
/** Draws the SVG on a canvas at 2× for PNG and PDF export. */
async function raster(svg:string):Promise<{canvas:HTMLCanvasElement;w:number;h:number}>{
 const w=Number(/width="(\d+)"/.exec(svg)![1]),h=Number(/height="(\d+)"/.exec(svg)![1]);
 const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
 try{
  const img=new Image();img.decoding='sync';
  await new Promise<void>((ok,fail)=>{img.onload=()=>ok();img.onerror=()=>fail(Error('SVG render failed'));img.src=url;});
  const canvas=document.createElement('canvas');canvas.width=w*2;canvas.height=h*2;
  const g=canvas.getContext('2d')!;g.fillStyle='#ffffff';g.fillRect(0,0,canvas.width,canvas.height);g.scale(2,2);g.drawImage(img,0,0,w,h);
  return {canvas,w,h};
 }finally{URL.revokeObjectURL(url);}
}

/** «Схема підключення»: board, module cards and wires generated from the project. */
export function WiringPanel({project,board,label,fileName}:{project:Project;board:BoardId;label:(k:Kind)=>string;fileName:string}){
 const [error,setError]=useState('');
 const svg=useMemo(()=>wiringSvg(wiringModel(project,board,label),board,tr('Схема підключення — ')+fileName),[project,board,label,fileName]);
 const [view,setView]=useState<'board'|'bench'|'bread'|'scheme'>('board'),[wire,setWire]=useState(-1);
 const bv=useMemo(()=>{try{return boardViewModel(project,board,label);}catch{return null;}},[project,board,label]);
 const bvSvg=useMemo(()=>bv?boardViewSvg(bv,wire):'',[bv,wire]);
 const bb=useMemo(()=>{if(view!=='bread'||!bv)return null;try{return breadboardSvg(bv,board);}catch{return null;}},[view,bv,board]);
 /** A click on a wire selects it (its description shows under the view); elsewhere clears. */
 function pick(e:{target:EventTarget}){const g=(e.target as Element).closest('[data-wire]');setWire(g?Number(g.getAttribute('data-wire')):-1);}
 const base=(fileName||'project')+'-wiring';
 const [wokwiNotes,setWokwiNotes]=useState<string[]|null>(null);
 function wokwi(){
  try{
   // The web panel needs Wi-Fi and panel passwords; the Wokwi sketch never contains them.
   const logic={...project,web:undefined};
   const {files,warnings}=wokwiFiles(project,board,generate(logic),depsText,fqbnOf(board),inoSketch);
   saveBlob(new Blob([zipStore(files).buffer as ArrayBuffer],{type:'application/zip'}),(fileName||'project')+'-wokwi.zip');
   setWokwiNotes(warnings);setError('');
  }catch(e){setError(errorMessage(e));setWokwiNotes(null);}
 }
 async function png(){try{const {canvas}=await raster(svg);canvas.toBlob(b=>{if(b)saveBlob(b,base+'.png');},'image/png');setError('');}catch(e){setError(errorMessage(e));}}
 async function pdf(){
  try{
   const {canvas,w,h}=await raster(svg);
   const jpeg=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',0.92).split(',')[1]),c=>c.charCodeAt(0));
   saveBlob(new Blob([jpegPdf(jpeg,canvas.width,canvas.height,w,h).buffer as ArrayBuffer],{type:'application/pdf'}),base+'.pdf');setError('');
  }catch(e){setError(errorMessage(e));}
 }
 return <section className="wiring-panel" style={{display:'block'}}>
  <h3>{tr('Схема підключення')}</h3>
  <p>{tr('Будується з проєкту. «Вид плати» і «3D-стіл» — плата згори з модулями, дротами сигналів, живлення й GND; «Макетка» — як зібрати це на макетній платі; «Схема для друку» — картки модулів на світлому тлі. Колір дроту — напрямок сигналу. Перед підключенням звірте живлення кожного модуля.')}</p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <button onClick={()=>saveBlob(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}),base+'.svg')}>SVG</button>
   <button onClick={()=>void png()}>PNG</button>
   <button onClick={()=>void pdf()}>PDF</button>
   <button onClick={wokwi} disabled={!wokwiSupported(board)} title={wokwiSupported(board)?tr('Проєкт для симулятора Wokwi: diagram.json, sketch.ino, libraries.txt, wokwi.toml'):tr('Wokwi не моделює цю плату')}>{tr('Wokwi (.zip)')}</button>
  </div>
  {wokwiNotes&&<div className="wokwi-notes" role="status"><p>{tr('Архів для Wokwi збережено. Завантажте файли в новий проєкт на wokwi.com або відкрийте теку в VS Code з розширенням Wokwi (інструкція в README.txt).')}</p>{wokwiNotes.length>0&&<><p>{tr('Не змодельовано:')}</p><ul>{wokwiNotes.map((w,i)=><li key={i}>{localize(w)}</li>)}</ul></>}<button onClick={()=>setWokwiNotes(null)}>×</button></div>}
  {error&&<p role="alert">{error}</p>}
  <div className="seg" role="tablist">
   <button role="tab" aria-selected={view==='board'} className={view==='board'?'active':''} onClick={()=>setView('board')}>{tr('Вид плати')}</button>
   <button role="tab" aria-selected={view==='bench'} className={view==='bench'?'active':''} onClick={()=>setView('bench')}>{tr('3D-стіл')}</button>
   <button role="tab" aria-selected={view==='bread'} className={view==='bread'?'active':''} onClick={()=>setView('bread')}>{tr('Макетка')}</button>
   <button role="tab" aria-selected={view==='scheme'} className={view==='scheme'?'active':''} onClick={()=>setView('scheme')}>{tr('Схема для друку')}</button>
  </div>
  {(view==='board'||view==='bench')&&bv&&<>
   <p className="bv-info" role="status">{wire>=0&&bv.wires[wire]?bv.wires[wire].info:tr('Клацніть дріт, щоб побачити, звідки й куди він іде; «!» — що варто перевірити (наведіть курсор).')}</p>
   {bv.notes.map((n,i)=><p key={i} className="bv-note">⚠ {n}</p>)}
   {view==='bench'?<Bench3D vm={bv} selected={wire} onPick={pick}/>:<div className="wiring-view board-view" onClick={pick} dangerouslySetInnerHTML={{__html:bvSvg}}/>}
   <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}>
    <button onClick={()=>saveBlob(new Blob([bvSvg],{type:'image/svg+xml;charset=utf-8'}),base+'-board.svg')}>{tr('Вид плати SVG')}</button>
    <button title={tr('Netlist для KiCad: «Імпорт netlist» у редакторі плати або як довідник з\'єднань')} onClick={()=>saveBlob(new Blob([kicadNetlist(bv,fileName||'project')],{type:'text/plain;charset=utf-8'}),(fileName||'project')+'.net')}>KiCad (.net)</button>
    <button title={tr('Таблиця з\'єднань: мережа, пін плати, модуль, пін модуля')} onClick={()=>saveBlob(new Blob(['\ufeff'+connectionsCsv(bv)],{type:'text/csv;charset=utf-8'}),(fileName||'project')+'-connections.csv')}>{tr('З\'єднання CSV')}</button>
   </div>
  </>}
  {view==='bread'&&bb&&bv&&<>
   <p className="bv-info" role="status">{wire>=0&&bv.wires[wire]?bv.wires[wire].info:tr('Як зібрати на макетній платі: модулі вставлено в ряд a (або j), перемички йдуть від вільного отвору тієї ж п’ятірки. Клацніть перемичку, щоб прочитати, куди вона йде.')}</p>
   {[...bv.notes,...bb.notes].map((n,i)=><p key={i} className="bv-note">⚠ {n}</p>)}
   <div className="wiring-view board-view" onClick={pick} dangerouslySetInnerHTML={{__html:bb.svg}}/>
   <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}><button onClick={()=>saveBlob(new Blob([bb.svg],{type:'image/svg+xml;charset=utf-8'}),base+'-breadboard.svg')}>{tr('Макетка SVG')}</button></div>
  </>}
  {view==='scheme'&&<div className="wiring-view" dangerouslySetInnerHTML={{__html:svg}}/>}
 </section>;
}
