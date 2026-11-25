import {boards,type BoardId} from './boards';
import type {Project} from './core';
import type {StudioProject} from './combined';
import {validateI2c} from './i2cBus';
type Config=StudioProject['i2c'];
export function I2cPanel({board,project,config,onChange}:{board:BoardId;project:Project;config:Config;onChange:(c:Config)=>void}){
 const pins=boards[board].gpio.filter(p=>!boards[board].inputOnly.includes(p));
 if(!config)return <section><h3>I²C</h3><button onClick={()=>{const pair=board==='uno'||board==='nanoatmega328'?[18,19]:board==='megaatmega2560'?[20,21]:board==='esp32dev'?[21,22]:pins;onChange({bus:{sda:pair[0],scl:pair[1],frequency:100000},devices:[]});}}>Додати шину I²C</button></section>;
 let status='Конфігурація допустима';let invalid=false;
 try{const warnings=validateI2c(board,config.bus,config.devices,project);if(warnings.length)status=warnings.join('; ');}catch(e){status=String(e);invalid=true;}
 return <section><h3>I²C — конфігурація</h3>{(['sda','scl'] as const).map(k=><label key={k}>{k.toUpperCase()} <select value={config.bus[k]} onChange={e=>onChange({...config,bus:{...config.bus,[k]:Number(e.target.value)}})}>{Array.from(new Set([config.bus[k],...pins])).map(p=><option key={p} value={p}>{p}</option>)}</select></label>)}<label>Частота <select value={config.bus.frequency} onChange={e=>onChange({...config,bus:{...config.bus,frequency:Number(e.target.value) as 100000|400000}})}><option value={100000}>100 кГц</option><option value={400000}>400 кГц</option></select></label>
 {config.devices.map((d,i)=><div key={i}><input aria-label="Назва пристрою" value={d.id} onChange={e=>onChange({...config,devices:config.devices.map((v,j)=>j===i?{...v,id:e.target.value}:v)})}/><input aria-label="Адреса I2C (decimal)" type="number" min={8} max={119} value={d.address} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))onChange({...config,devices:config.devices.map((v,j)=>j===i?{...v,address:e.target.valueAsNumber}:v)});}}/><span>0x{d.address.toString(16)}</span><button onClick={()=>onChange({...config,devices:config.devices.filter((_,j)=>j!==i)})}>Видалити</button></div>)}
 <button onClick={()=>onChange({...config,devices:[...config.devices,{id:crypto.randomUUID(),address:Math.max(8,Array.from({length:112},(_,i)=>i+8).find(a=>!config.devices.some(d=>d.address===a))??8)}]})}>Додати пристрій</button><button onClick={()=>onChange(undefined)}>Видалити шину</button><p role={invalid?'alert':'status'}>{status}</p><p>Конфігурація лише; драйвери прошивки ще не підключені.</p></section>;
}
