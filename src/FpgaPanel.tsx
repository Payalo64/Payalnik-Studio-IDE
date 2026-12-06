import type {Project} from './core';
import {fpgaEstimate,type FpgaEstimate} from './fpgaCost';
import {FPGA_DEBOUNCE_MS,ZYNQ_PARTS,boardOf,fpgaIo,fpgaClockDiv,fpgaLogicHz,fpgaAutoPins,fpgaBoards,fpgaFiles,fpgaUnsupported,type FpgaBoardId,type FpgaConfig,type FpgaCustom,type ZynqPart} from './fpga';
import {expandMacros} from './macros';
import {isLinkKind} from './link';
import {zipStore} from './zip';
import {FpgaBuild} from './FpgaBuild';
import {tr} from './i18n';
import {errorMessage} from './messages';

function saveBlob(blob:Blob,name:string){const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}

/** «FPGA»: the board, FPGA pins of inputs and outputs, and the Verilog package for the open toolchain. */
export function FpgaPanel({project,fileName,label,onChange,onFocus}:{project:Project;fileName:string;label:(id:string)=>string;onChange:(c:FpgaConfig|undefined)=>void;onFocus:(id:string)=>void}){
 const cfg=project.fpga;
 const unsupported=fpgaUnsupported(project);
 let io:{id:string;kind:string;link:boolean}[]=[];
 try{io=fpgaIo(expandMacros(project)).map(x=>({id:x.key,kind:x.dir==='in'?'input':'output',link:x.link}));}catch{io=[];}
 const link=project.link,hasLink=io.some(x=>x.link);
 const ioName=(b:{id:string;link:boolean})=>b.link?(b.id==='link_rx'?tr('ЗВ\'ЯЗОК: RX ПЛІС ← TX плати'):tr('ЗВ\'ЯЗОК: TX ПЛІС → RX плати')):label(b.id);
 let problem='',warnings:string[]=[];
 if(cfg&&!unsupported.length){try{warnings=fpgaFiles(project,cfg).warnings;}catch(e){problem=errorMessage(e);}}
 const board=cfg?boardOf(cfg):undefined;
 const custom:FpgaCustom=cfg?.custom??{part:'xc7z020clg400-1',clockPin:'',clockHz:50_000_000,ioStandard:'LVCMOS33',cable:'digilent'};
 const setCustom=(c:Partial<FpgaCustom>)=>cfg&&onChange({...cfg,custom:{...custom,...c}});
 const ids=Object.keys(fpgaBoards) as FpgaBoardId[];
 let est:FpgaEstimate|undefined;
 if(board&&!unsupported.length){try{est=fpgaEstimate(project,board);}catch{est=undefined;}}
 const pct=(x:number)=>Math.round(x*100)+' %';
 function enable(on:boolean){if(!on){onChange(undefined);return;}const c:FpgaConfig={board:'tangnano9k',pins:{}};onChange({...c,pins:fpgaAutoPins(project,c)});}
 function download(){
  if(!cfg)return;
  try{const {files}=fpgaFiles(project,cfg);saveBlob(new Blob([zipStore(files).buffer as ArrayBuffer],{type:'application/zip'}),(fileName||'project')+'-'+cfg.board+'.zip');}
  catch(e){window.alert(errorMessage(e));}
 }
 return <div className="fpga-panel">
  <h2>{tr('FPGA (етап 7, попередня версія)')}</h2>
  <p className="hint">{tr('Та сама схема як Verilog для ПЛІС Gowin (Tang Nano) або програмованої логіки Xilinx Zynq-7010/7020: усі блоки працюють паралельно, BOOL — провід, NUM — ціле число зі знаком (32 біти), час — лічильник мілісекунд від кварцу. Входи проходять синхронізацію та антидребезк.')}</p>
  <label><input type="checkbox" checked={!!cfg} onChange={e=>enable(e.target.checked)}/> {tr('Збирати для FPGA')}</label>
  {unsupported.length>0&&<div className="hint bad"><p>{unsupported.some(b=>isLinkKind(b.kind))?tr('Блоки «ЗВ\'ЯЗОК» працюють на FPGA лише через UART: виберіть UART на вкладці «Зв\'язок». Цих блоків на FPGA поки немає:'):tr('Цих блоків на FPGA поки немає:')}</p><ul>{unsupported.map(b=><li key={b.id}><button className="link-button" onClick={()=>onFocus(b.id.split('_')[0])}>{label(b.id)}</button></li>)}</ul></div>}
  {cfg&&board&&<>
   <div className="fpga-row">
    <label>{tr('Плата')} <select value={cfg.board} onChange={e=>{const id=e.target.value as FpgaBoardId,c:FpgaConfig={...cfg,board:id,pins:{},custom:id==='zynq_custom'?custom:undefined};onChange({...c,pins:fpgaAutoPins(project,c)});}}><optgroup label="Gowin">{ids.filter(id=>fpgaBoards[id].vendor==='gowin').map(id=><option key={id} value={id}>{fpgaBoards[id].name}</option>)}</optgroup><optgroup label="Lattice iCE40 / ECP5">{ids.filter(id=>fpgaBoards[id].vendor==='lattice').map(id=><option key={id} value={id}>{fpgaBoards[id].name}</option>)}</optgroup><optgroup label="Xilinx Zynq-7000">{ids.filter(id=>fpgaBoards[id].vendor==='xilinx').map(id=><option key={id} value={id}>{tr(fpgaBoards[id].name)}</option>)}</optgroup></select></label>
    <label>{tr('Антидребезк, мс')} <input type="number" min={0} max={1000} value={cfg.debounceMs??FPGA_DEBOUNCE_MS} onChange={e=>onChange({...cfg,debounceMs:Math.max(0,Math.min(1000,Math.round(Number(e.target.value)||0)))})}/></label>
    <button onClick={()=>onChange({...cfg,pins:fpgaAutoPins(project,{...cfg,pins:{}})})}>{tr('Розставити піни автоматично')}</button>
   </div>
   {cfg.board==='zynq_custom'&&<div className="fpga-row">
    <label>{tr('Кристал')} <select value={custom.part} onChange={e=>setCustom({part:e.target.value as ZynqPart})}>{(Object.keys(ZYNQ_PARTS) as ZynqPart[]).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
    <label>{tr('Пін тактового сигналу PL')} <input value={custom.clockPin} placeholder="H16" maxLength={4} style={{width:60}} onChange={e=>setCustom({clockPin:e.target.value.toUpperCase().trim()})}/></label>
    <label>{tr('Частота, МГц')} <input type="number" min={1} max={450} value={custom.clockHz/1e6} onChange={e=>setCustom({clockHz:Math.round(Number(e.target.value)*1e6)||1_000_000})}/></label>
    <label>{tr('Стандарт входів/виходів')} <select value={custom.ioStandard} onChange={e=>setCustom({ioStandard:e.target.value as FpgaCustom['ioStandard']})}>{['LVCMOS33','LVCMOS25','LVCMOS18'].map(x=><option key={x}>{x}</option>)}</select></label>
    <label>{tr('Кабель openFPGALoader')} <input value={custom.cable} maxLength={24} style={{width:110}} onChange={e=>setCustom({cable:e.target.value.toLowerCase().replace(/[^a-z0-9_]/g,'')})}/></label>
   </div>}
   <p className="hint">{board.device} · {board.luts} LUT{board.vendor==='xilinx'?'6':'4'} · {tr('кварц')} {board.clockHz/1e6} {tr('МГц, пін')} {board.clockPin||'—'}{fpgaClockDiv(board)>1&&<> · {tr('логіка на {0} МГц (кварц / {1})',fpgaLogicHz(board)/1e6,fpgaClockDiv(board))}</>}</p>
   {board.vendor==='xilinx'&&<p className="hint">{tr('Zynq: схема займає лише програмовану логіку (PL), процесор не використовується. Завантаження через JTAG; перемичку режиму завантаження поставте на JTAG. Піни роз’ємів (Pmod тощо) можна вписати вручну — звірте їх зі схемою плати.')}</p>}
   <table className="fpga-pins"><thead><tr><th>{tr('Блок')}</th><th>{tr('Пін ПЛІС')}</th><th title={tr('Без антидребезку: для частотоміра, енкодера й інших швидких сигналів')}>{tr('Швидкий')}</th></tr></thead><tbody>
    {io.map(b=><tr key={b.id}><td>{ioName(b)}</td><td>{board.freePins?<><input list={'fpga-pins-'+b.kind} value={String(cfg.pins[b.id]??'')} placeholder="R14" maxLength={4} style={{width:70}} onChange={e=>onChange({...cfg,pins:{...cfg.pins,[b.id]:e.target.value.toUpperCase().trim()}})}/>{(()=>{const r=board.pins.find(x=>x.pin===cfg.pins[b.id]);return r?<small> {r.name}</small>:null;})()}</>:<select value={cfg.pins[b.id]??''} onChange={e=>onChange({...cfg,pins:{...cfg.pins,[b.id]:Number(e.target.value)}})}>
     <option value="">—</option>
     {board.pins.filter(x=>b.link?x.kind==='io':b.kind==='input'?x.kind!=='led':x.kind!=='button').map(x=><option key={x.pin} value={x.pin}>{tr(x.name)}{x.kind==='io'?'':' · '+x.pin}{x.activeLow?' · '+tr('активний 0'):''}</option>)}
    </select>}</td><td>{b.kind==='input'&&!b.link&&<input type="checkbox" aria-label={tr('Швидкий')} checked={cfg.fast?.includes(b.id)??false} onChange={e=>{const rest=(cfg.fast??[]).filter(x=>x!==b.id);onChange({...cfg,fast:e.target.checked?[...rest,b.id]:rest.length?rest:undefined});}}/>}</td></tr>)}
   </tbody></table>
   {hasLink&&link?.uart&&<p className="hint">{tr('Зв\'язок із платою (ESP32 тощо): UART {0} бод, мережа {1}, ті самі блоки «ЗВ\'ЯЗОК» і канали. З\'єднайте TX плати з RX ПЛІС, TX ПЛІС з RX плати і спільну землю; рівні 3,3 В. Числа на ПЛІС цілі: дробова частина прийнятого числа відкидається.',link.uart.baud,link.network)}</p>}
   {board.freePins&&(['input','output'] as const).map(k=><datalist key={k} id={'fpga-pins-'+k}>{board.pins.filter(x=>k==='input'?x.kind!=='led':x.kind!=='button').map(x=><option key={String(x.pin)} value={String(x.pin)}>{x.name}</option>)}</datalist>)}
   {est&&<details className="fpga-usage" open={!est.fits||est.use.lut>0.7}>
    <summary>{tr('Оцінка ресурсів')}: {est.total.lut} LUT · {est.total.ff} {tr('регістрів')}{est.total.dsp?' · '+est.total.dsp+' DSP':''} — <span className={est.fits?(est.use.lut>0.85?'warn':'ok'):'bad'}>{pct(Math.max(est.use.lut,est.use.ff))} {tr('плати')}</span></summary>
    {!est.fits&&<p role="alert" className="hint bad">{tr('Схема, ймовірно, не вміститься в {0}: найбільше займають блоки нижче. Спростіть їх або виберіть більшу ПЛІС.',board.name)}</p>}
    <p className="hint">{tr('Оцінка до синтезу за таблицею, яку CI звіряє з Yosys; точні числа — у звіті після збирання.')}</p>
    <table className="fpga-pins"><thead><tr><th>{tr('Блок')}</th><th>LUT</th><th>{tr('Регістри')}</th><th>{tr('Частка LUT')}</th></tr></thead><tbody>
     {est.blocks.slice(0,10).map(r=><tr key={r.id}><td><button className="link-button" onClick={()=>onFocus(r.id)}>{label(r.id)}</button></td><td>{r.cost.lut}</td><td>{r.cost.ff}</td><td><span className="fpga-bar" style={{width:Math.max(2,Math.round(60*r.cost.lut/Math.max(1,est!.total.lut)))}}/> {pct(r.cost.lut/Math.max(1,est!.total.lut))}</td></tr>)}
    </tbody></table>
    {est.blocks.length>10&&<p className="hint">{tr('Ще блоків: {0}',est.blocks.length-10)}</p>}
   </details>}
   {problem?<p role="alert" className="hint bad">{problem}</p>:<p className="hint">{tr('Готово до збирання.')}</p>}
   {warnings.map(w=><p key={w} className="hint">{errorMessage(w)}</p>)}
   <button disabled={!!problem||unsupported.length>0} onClick={download}>{tr('Завантажити проєкт FPGA (.zip)')}</button>
   <FpgaBuild project={project} cfg={cfg} ready={!problem&&unsupported.length===0}/>
   <p className="hint">{board.vendor==='xilinx'?tr('В архіві: Verilog, обмеження .xdc, скрипти build.sh / build.bat для відкритого інструментарію openXC7 у Docker (Yosys → nextpnr-xilinx → Project X-Ray), скрипт build_vivado.tcl для AMD Vivado і тести сценаріїв для Icarus Verilog.'):board.vendor==='lattice'?tr('В архіві: Verilog, обмеження {0}, скрипти build.sh / build.bat для відкритого інструментарію (OSS CAD Suite: Yosys → nextpnr → {1} → openFPGALoader) і тести сценаріїв для Icarus Verilog.',board.family==='ice40'?'.pcf':'.lpf',board.family==='ice40'?'icepack':'ecppack'):tr('В архіві: Verilog, обмеження .cst, скрипти build.sh / build.bat для відкритого інструментарію (OSS CAD Suite: Yosys → nextpnr → gowin_pack → openFPGALoader) і тести сценаріїв для Icarus Verilog.')}</p>
  </>}
 </div>;
}
