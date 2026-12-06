import {boards,digitalPins,type BoardId} from './boards';
import {tr} from './i18n';
import type {Project} from './core';
import {tftSuggestPins} from './pinMap';
import {spiPins} from './spiBus';
import {tftModels,tftGeometry,TFT_LIMIT,isTftModel,type TftDisplay} from './tftDisplays';

/** Colour SPI displays (ILI9341, ST7789, ST7796S, GC9A01) of the scheme, in the sidebar. */
export function TftPanel({board,project,onChange,onText}:{board:BoardId;project:Project;onChange:(d:TftDisplay[]|undefined)=>void;onText:(device:string)=>void}){
 const list=project.displays??[];
 const b=boards[board];
 const pins=digitalPins(b).filter(x=>!b.inputOnly.includes(x));
 const bound=(id:string)=>project.blocks.some(x=>x.kind==='i2cText'&&x.device===id);
 const patch=(i:number,v:Partial<TftDisplay>)=>onChange(list.map((d,j)=>j===i?{...d,...v}:d));
 const suggestion=spiPins[board]?tftSuggestPins(board,project):null;
 return <div className="i2c tft-panel"><h3>{tr('Кольорові дисплеї (SPI)')}</h3>
  {!spiPins[board]&&<p className="i2c-status">{tr('На цій платі немає вільної шини SPI.')}</p>}
  {list.map((d,i)=>{const g=tftGeometry(d);return <div key={d.id} className="i2c-device">
   <select aria-label={tr('Модель дисплея')} value={d.model} disabled={bound(d.id)} onChange={e=>{if(isTftModel(e.target.value))patch(i,{model:e.target.value});}}>{(Object.keys(tftModels) as (keyof typeof tftModels)[]).map(m=><option key={m} value={m}>{tftModels[m].label}</option>)}</select>
   <button aria-label={tr('Видалити дисплей')} title={bound(d.id)?tr('Спершу видаліть текстові поля цього дисплея'):tr('Видалити дисплей')} disabled={bound(d.id)} onClick={()=>{const next=list.filter((_,j)=>j!==i);onChange(next.length?next:undefined);}}>×</button>
   <div className="i2c-bus">{(['cs','dc','rst'] as const).map(r=><label key={r}>{r.toUpperCase()}<select value={d.pins[r]} onChange={e=>patch(i,{pins:{...d.pins,[r]:Number(e.target.value)}})}>{Array.from(new Set([d.pins[r],...pins])).map(x=><option key={x} value={x}>{x}</option>)}</select></label>)}
    <label>{tr('Поворот')}<select value={d.rotation} onChange={e=>patch(i,{rotation:Number(e.target.value) as TftDisplay['rotation']})}>{[0,1,2,3].map(r=><option key={r} value={r}>{r*90}°</option>)}</select></label></div>
   <div className="i2c-reads"><button title={tr('Додати текстове поле: підпис і число')} onClick={()=>onText(d.id)}>{tr('◂ Текст на дисплей')}</button><small className="i2c-status">{tr('{0}×{1} символів (шрифт ×2)',g.cols,g.rows)}</small></div>
  </div>;})}
  <button disabled={list.length>=TFT_LIMIT||!suggestion} title={suggestion?tr('Додати кольоровий SPI-дисплей: ILI9341, ST7789, ST7796S або GC9A01'):tr('Немає вільних пінів CS/DC/RST або шини SPI')} onClick={()=>{if(!suggestion)return;onChange([...list,{id:'t'+crypto.randomUUID().replaceAll('-','').slice(0,12),model:'ILI9341',rotation:1,pins:suggestion}]);}}>{tr('Додати дисплей')}</button>
 </div>;
}
