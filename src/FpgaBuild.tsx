import {useEffect,useState} from 'react';
import {invoke,isTauri} from '@tauri-apps/api/core';
import type {Project} from './core';
import {boardOf,fpgaBuildFiles,parseNextpnrLog,parseNextpnrReport,type FpgaConfig,type FpgaReport} from './fpga';
import {tr} from './i18n';
import {useConfirm} from './ConfirmDialog';
import {errorMessage} from './messages';

type ToolsStatus={installed:string|null;release:string;download_bytes:number|null;archive_bytes:number|null;can_install:boolean;docker:string|null};
type BuildResult={ok:boolean;step:string;log:string;report:string|null;report_kind:string;loaded:boolean};
const mb=(n:number)=>Math.round(n/1e6);

/**
 * Desktop: the open FPGA toolchain (OSS CAD Suite, installed by the studio) and the one-click
 * build: Yosys → nextpnr → gowin_pack, then openFPGALoader writes the board's SRAM.
 */
export function FpgaBuild({project,cfg,ready}:{project:Project;cfg:FpgaConfig;ready:boolean}){
 const [tools,setTools]=useState<ToolsStatus|null>(null);
 const [busy,setBusy]=useState('');
 const [status,setStatus]=useState('');
 const [report,setReport]=useState<FpgaReport|null>(null);
 const [log,setLog]=useState('');
 const [ask,confirmDialog]=useConfirm();
 const refresh=()=>invoke<ToolsStatus>('fpga_tools_status').then(setTools).catch(()=>{});
 useEffect(()=>{void refresh();},[]);
 // While the suite downloads, show how much has arrived.
 useEffect(()=>{if(busy!=='install')return;const t=window.setInterval(()=>void refresh(),1500);return ()=>window.clearInterval(t);},[busy]);
 if(!isTauri())return <p className="hint">{tr('Збирання однією кнопкою працює в програмі для комп’ютера; тут — архів для збирання вручну.')}</p>;
 async function install(){
  if(!tools?.archive_bytes||!await ask(tr('Завантажити OSS CAD Suite {0} (близько {1} МБ, після розпакування кілька ГБ) з GitHub у папку інструментів студії? Архів перевіряється за SHA-256.',tools.release,mb(tools.archive_bytes)),tr('Завантажити')))return;
  setBusy('install');setStatus(tr('Завантаження OSS CAD Suite…'));
  try{const v=await invoke<string>('install_fpga_tools');setStatus(tr('Встановлено: {0}',v));}
  catch(e){setStatus(errorMessage(e));}
  finally{setBusy('');void refresh();}
 }
 async function build(load:boolean){
  setBusy(load?'load':'build');setStatus(load?tr('Збирання і прошивка…'):tr('Збирання…'));setLog('');setReport(null);
  try{
   const c=cfg.custom,custom=cfg.board==='zynq_custom'&&c?{part:c.part,mhz:Math.round(c.clockHz/1e6),cable:c.cable}:null;
   const r=await invoke<BuildResult>('fpga_build',{board:cfg.board,files:fpgaBuildFiles(project,cfg),load,custom});
   setLog(r.log);setReport(r.report_kind==='log'?parseNextpnrLog(r.report):parseNextpnrReport(r.report));
   setStatus(r.ok?(r.loaded?tr('Прошито в ПЛІС (до вимкнення живлення)'):tr('Зібрано')):tr('Помилка на кроці {0}',r.step));
  }catch(e){setStatus(errorMessage(e));}
  finally{setBusy('');}
 }
 const board=boardOf(cfg),zynq=board.vendor==='xilinx';
 const canBuild=zynq?!!tools?.docker:!!tools?.installed,canLoad=!!tools?.installed;
 // The clock with the least margin: on Zynq the logic clock, not the divider on the board clock.
 const fmax=report?.fmax.length?report.fmax.reduce((a,b)=>b.achieved/b.constraint<a.achieved/a.constraint?b:a):undefined;
 return <div className="fpga-build">{confirmDialog}
  <h3>{tr('Збирання на цьому комп’ютері')}</h3>
  {tools?.installed?<p className="hint">{tr('OSS CAD Suite {0} встановлено.',tools.installed)}</p>
   :tools?.can_install?<p><button disabled={!!busy} onClick={()=>void install()}>{tr('Встановити OSS CAD Suite')}</button>{busy==='install'&&tools.download_bytes!=null&&tools.archive_bytes?<> {mb(tools.download_bytes)} / {mb(tools.archive_bytes)} {tr('МБ')}</>:null}</p>
   :<p className="hint">{tr('Для цієї системи студія не встановлює OSS CAD Suite: встановіть його вручну й збирайте з архіву.')}</p>}
  {zynq&&<p className="hint">{tools?.docker?tr('Zynq збирається відкритим інструментарієм openXC7 у Docker ({0}); перше збирання для кристала будує його базу (кілька хвилин). Для прошивки потрібен ще OSS CAD Suite (openFPGALoader).',tools.docker):tr('Для Zynq потрібен Docker (Docker Desktop на Windows і macOS): у ньому працює відкритий інструментарій openXC7. Або зберіть архів у AMD Vivado скриптом build_vivado.tcl.')}</p>}
  {canBuild&&<p>
   <button disabled={!!busy||!ready} onClick={()=>void build(false)}>{tr('Зібрати')}</button>
   <button disabled={!!busy||!ready||!canLoad} title={board.flash?tr('Запис у флеш-пам\'ять: схема лишається після вимкнення живлення'):tr('Запис у SRAM: схема працює до вимкнення живлення')} onClick={()=>void build(true)}>{tr('Зібрати й прошити {0}',board.name)}</button>
  </p>}
  {status&&<p role="status">{status}</p>}
  {report&&<table className="fpga-report"><tbody>
   {report.utilization.map(u=><tr key={u.name}><td>{u.name}</td><td>{u.used} / {u.available}</td><td><span className="bar"><span style={{width:Math.min(100,100*u.used/u.available)+'%'}}/></span> {(100*u.used/u.available).toFixed(1)} %</td></tr>)}
   {fmax&&<tr><td>{tr('Макс. частота')}</td><td>{fmax.achieved.toFixed(1)} {tr('МГц')}</td><td className={fmax.achieved>=fmax.constraint?'ok':'bad'}>{fmax.achieved>=fmax.constraint?tr(zynq?'такт логіки {0} МГц — із запасом':'кварц {0} МГц — із запасом',+fmax.constraint.toFixed(1)):tr(zynq?'не встигає за тактом логіки {0} МГц':'не встигає за кварцом {0} МГц',+fmax.constraint.toFixed(1))}</td></tr>}
  </tbody></table>}
  {log&&<details><summary>{tr('Журнал збирання')}</summary><pre className="fpga-log">{log}</pre></details>}
 </div>;
}
