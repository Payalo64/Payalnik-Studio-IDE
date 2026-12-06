import {i2cCatalog,isI2cModel,isI2cWritable,displayOf,type I2cModel} from './i2cCatalog';
import {tr} from './i18n';
import {boards,type BoardId} from './boards';
import type {Project} from './core';
import {validateI2c,i2cSuggestPins,I2C_DEVICE_LIMIT,type I2cConfig,type I2cDevice} from './i2cBus';
import {localize,errorMessage} from './messages';
import {addressHelp} from './i2cAddresses';

/** I²C bus and devices of the scheme (sidebar section; started in #15). */
export function I2cPanel({board,project,onChange,onRead,onWrite,onText}:{board:BoardId;project:Project;onChange:(c:I2cConfig|undefined)=>void;onRead:(device:string,measurement:string)=>void;onWrite:(device:string)=>void;onText:(device:string)=>void}){
 const config=project.i2c;
 const b=boards[board];
 const pins=b.gpio.filter(p=>!b.inputOnly.includes(p)&&!b.analogOnly.includes(p));
 if(!config)return <div className="i2c"><h3>I²C</h3><button onClick={()=>{const [sda,scl]=i2cSuggestPins(board,project);onChange({bus:{sda,scl,frequency:100000},devices:[]});}}>{tr('Додати шину I²C')}</button></div>;
 let status=tr('Шина в порядку'),invalid=false;
 try{const w=validateI2c(board,config.bus,config.devices,project);if(w.length)status=w.map(localize).join('; ');}catch(e){status=errorMessage(e);invalid=true;}
 const bound=(id:string)=>project.blocks.some(x=>(x.kind==='i2cRead'||x.kind==='i2cPort'||x.kind==='i2cText')&&x.device===id);
 const patchDevice=(i:number,v:Partial<I2cDevice>)=>onChange({...config,devices:config.devices.map((d,j)=>j===i?{...d,...v}:d)});
 const freeAddress=(model:I2cModel,self:number)=>i2cCatalog[model].addresses.find(a=>!config.devices.some((d,k)=>k!==self&&d.address===a));
 return <div className="i2c"><h3>I²C</h3>
  <div className="i2c-bus">{(['sda','scl'] as const).map(k=><label key={k}>{k.toUpperCase()}<select value={config.bus[k]} onChange={e=>onChange({...config,bus:{...config.bus,[k]:Number(e.target.value)}})}>{Array.from(new Set([config.bus[k],...pins])).map(p=><option key={p} value={p}>{p}</option>)}</select></label>)}
   <label>{tr('Частота')}<select value={config.bus.frequency} onChange={e=>onChange({...config,bus:{...config.bus,frequency:Number(e.target.value)===400000?400000:100000}})}><option value={100000}>{tr('100 кГц')}</option><option value={400000}>{tr('400 кГц')}</option></select></label></div>
  {config.devices.map((d,i)=><div key={d.id} className="i2c-device">
   <select aria-label={tr('Модель I²C')} value={d.model??''} onChange={e=>{const model=e.target.value;if(!isI2cModel(model)){patchDevice(i,{model:undefined});return;}const address=i2cCatalog[model].addresses.includes(d.address)&&!config.devices.some((o,k)=>k!==i&&o.address===d.address)?d.address:freeAddress(model,i);if(address!==undefined)patchDevice(i,{model,address});}} disabled={bound(d.id)}>
    <option value="">{tr('— модель —')}</option>{(Object.keys(i2cCatalog) as I2cModel[]).map(m=><option key={m} value={m} disabled={freeAddress(m,i)===undefined&&!i2cCatalog[m].addresses.includes(d.address)}>{m}</option>)}</select>
   <select aria-label={tr('Адреса I²C')} title={d.model?addressHelp(d.model):undefined} value={d.address} onChange={e=>patchDevice(i,{address:Number(e.target.value)})}>{(d.model?i2cCatalog[d.model].addresses:[d.address]).map(a=><option key={a} value={a} disabled={config.devices.some((o,k)=>k!==i&&o.address===a)}>0x{a.toString(16)}</option>)}</select>
   <button aria-label={tr('Видалити пристрій')} title={bound(d.id)?tr('Спершу видаліть блоки, що читають цей пристрій'):tr('Видалити пристрій')} disabled={bound(d.id)} onClick={()=>onChange({...config,devices:config.devices.filter((_,k)=>k!==i)})}>×</button>
   {d.model&&invalid&&config.devices.some((o,k)=>k!==i&&o.address===d.address)&&addressHelp(d.model)&&<p className="i2c-help">{tr('Як змінити адресу: ')}{addressHelp(d.model)}</p>}
   {d.model&&<div className="i2c-reads">{Object.entries(i2cCatalog[d.model].measurements).map(([k,m])=><button key={k} title={tr('Додати блок: ')+m.label+', '+m.unit} onClick={()=>onRead(d.id,k)}>▸ {m.label}</button>)}{displayOf(d.model)&&<button title={tr('Додати текстове поле: підпис і число')} onClick={()=>onText(d.id)}>{tr('◂ Текст на дисплей')}</button>}{isI2cWritable(d.model)&&<button title={tr('Додати блок виходів P0–P7')} disabled={project.blocks.some(x=>x.kind==='i2cPort'&&x.device===d.id)} onClick={()=>onWrite(d.id)}>{tr('◂ Виходи P0–P7')}</button>}</div>}
  </div>)}
  <button disabled={config.devices.length>=I2C_DEVICE_LIMIT} onClick={()=>{const used=new Set(config.devices.map(d=>d.address));const model=(Object.keys(i2cCatalog) as I2cModel[]).find(m=>i2cCatalog[m].addresses.some(a=>!used.has(a)))!;onChange({...config,devices:[...config.devices,{id:'d'+crypto.randomUUID().replaceAll('-','').slice(0,12),model,address:i2cCatalog[model].addresses.find(a=>!used.has(a))!}]});}}>{tr('Додати пристрій')}</button>
  <button disabled={config.devices.some(d=>bound(d.id))} title={tr('Видалити шину')} onClick={()=>onChange(undefined)}>{tr('Видалити шину')}</button>
  <p className={invalid?'i2c-status error':'i2c-status'} role={invalid?'alert':'status'}>{status}</p>
 </div>;
}
