import type {Project} from './core';
import {FPGA_DEBOUNCE_MS,fpgaAutoPins,fpgaBoards,fpgaFiles,fpgaUnsupported,type FpgaBoardId,type FpgaConfig} from './fpga';
import {expandMacros} from './macros';
import {zipStore} from './zip';
import {FpgaBuild} from './FpgaBuild';
import {tr} from './i18n';
import {errorMessage} from './messages';

function saveBlob(blob:Blob,name:string){const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}

/** «FPGA»: the board, FPGA pins of inputs and outputs, and the Verilog package for the open toolchain. */
export function FpgaPanel({project,fileName,label,onChange,onFocus}:{project:Project;fileName:string;label:(id:string)=>string;onChange:(c:FpgaConfig|undefined)=>void;onFocus:(id:string)=>void}){
 const cfg=project.fpga;
 const unsupported=fpgaUnsupported(project);
 let io:{id:string;kind:string}[]=[];
 try{io=expandMacros(project).blocks.filter(b=>b.kind==='input'||b.kind==='output').map(b=>({id:b.id,kind:b.kind}));}catch{io=[];}
 let problem='',warnings:string[]=[];
 if(cfg&&!unsupported.length){try{warnings=fpgaFiles(project,cfg).warnings;}catch(e){problem=errorMessage(e);}}
 const board=cfg?fpgaBoards[cfg.board]:undefined;
 function enable(on:boolean){if(!on){onChange(undefined);return;}const c:FpgaConfig={board:'tangnano9k',pins:{}};onChange({...c,pins:fpgaAutoPins(project,c)});}
 function download(){
  if(!cfg)return;
  try{const {files}=fpgaFiles(project,cfg);saveBlob(new Blob([zipStore(files).buffer as ArrayBuffer],{type:'application/zip'}),(fileName||'project')+'-'+cfg.board+'.zip');}
  catch(e){window.alert(errorMessage(e));}
 }
 return <div className="fpga-panel">
  <h2>{tr('FPGA (етап 7, попередня версія)')}</h2>
  <p className="hint">{tr('Та сама схема як Verilog для ПЛІС Gowin: усі блоки працюють паралельно, BOOL — провід, NUM — ціле число зі знаком (32 біти), час — лічильник мілісекунд від кварцу. Входи проходять синхронізацію та антидребезк.')}</p>
  <label><input type="checkbox" checked={!!cfg} onChange={e=>enable(e.target.checked)}/> {tr('Збирати для FPGA')}</label>
  {unsupported.length>0&&<div className="hint bad"><p>{tr('Цих блоків на FPGA поки немає:')}</p><ul>{unsupported.map(b=><li key={b.id}><button className="link-button" onClick={()=>onFocus(b.id.split('_')[0])}>{label(b.id)}</button></li>)}</ul></div>}
  {cfg&&board&&<>
   <div className="fpga-row">
    <label>{tr('Плата')} <select value={cfg.board} onChange={e=>{const c={...cfg,board:e.target.value as FpgaBoardId,pins:{}};onChange({...c,pins:fpgaAutoPins(project,c)});}}>{(Object.keys(fpgaBoards) as FpgaBoardId[]).map(id=><option key={id} value={id}>{fpgaBoards[id].name}</option>)}</select></label>
    <label>{tr('Антидребезк, мс')} <input type="number" min={0} max={1000} value={cfg.debounceMs??FPGA_DEBOUNCE_MS} onChange={e=>onChange({...cfg,debounceMs:Math.max(0,Math.min(1000,Math.round(Number(e.target.value)||0)))})}/></label>
    <button onClick={()=>onChange({...cfg,pins:fpgaAutoPins(project,{...cfg,pins:{}})})}>{tr('Розставити піни автоматично')}</button>
   </div>
   <p className="hint">{board.device} · {board.luts} LUT4 · {tr('кварц')} {board.clockHz/1e6} {tr('МГц, пін')} {board.clockPin}</p>
   <table className="fpga-pins"><thead><tr><th>{tr('Блок')}</th><th>{tr('Пін ПЛІС')}</th><th title={tr('Без антидребезку: для частотоміра, енкодера й інших швидких сигналів')}>{tr('Швидкий')}</th></tr></thead><tbody>
    {io.map(b=><tr key={b.id}><td>{label(b.id)}</td><td><select value={cfg.pins[b.id]??''} onChange={e=>onChange({...cfg,pins:{...cfg.pins,[b.id]:Number(e.target.value)}})}>
     <option value="">—</option>
     {board.pins.filter(x=>b.kind==='input'?x.kind!=='led':x.kind!=='button').map(x=><option key={x.pin} value={x.pin}>{tr(x.name)}{x.kind==='io'?'':' · '+x.pin}{x.activeLow?' · '+tr('активний 0'):''}</option>)}
    </select></td><td>{b.kind==='input'&&<input type="checkbox" aria-label={tr('Швидкий')} checked={cfg.fast?.includes(b.id)??false} onChange={e=>{const rest=(cfg.fast??[]).filter(x=>x!==b.id);onChange({...cfg,fast:e.target.checked?[...rest,b.id]:rest.length?rest:undefined});}}/>}</td></tr>)}
   </tbody></table>
   {problem?<p role="alert" className="hint bad">{problem}</p>:<p className="hint">{tr('Готово до збирання.')}</p>}
   {warnings.map(w=><p key={w} className="hint">{errorMessage(w)}</p>)}
   <button disabled={!!problem||unsupported.length>0} onClick={download}>{tr('Завантажити проєкт FPGA (.zip)')}</button>
   <FpgaBuild project={project} cfg={cfg} ready={!problem&&unsupported.length===0}/>
   <p className="hint">{tr('В архіві: Verilog, обмеження .cst, скрипти build.sh / build.bat для відкритого інструментарію (OSS CAD Suite: Yosys → nextpnr → gowin_pack → openFPGALoader) і тести сценаріїв для Icarus Verilog.')}</p>
  </>}
 </div>;
}
