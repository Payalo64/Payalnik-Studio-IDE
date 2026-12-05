import type {Variable} from './variables';
import {isControl,type WebWidget,type WebWidgetKind} from './webPanel';
import {tr} from './i18n';

const KINDS:WebWidgetKind[]=['switch','button','slider','value','chart'];
const KIND_LABEL:Record<WebWidgetKind,string>={switch:'Перемикач',button:'Кнопка',slider:'Повзунок',value:'Значення',chart:'Графік'};
const numberInput=(value:number|undefined,set:(v:number|undefined)=>void,aria:string)=><input type="number" step="any" style={{width:70}} aria-label={aria} value={value??''} onChange={e=>set(e.target.value===''?undefined:Number(e.target.value))}/>;

/** Widgets bound to project variables: shared by the web panel and the BLE panel. */
export function WidgetsEditor({widgets,vars,max,onChange}:{widgets:WebWidget[];vars:Variable[];max:number;onChange:(w:WebWidget[])=>void}){
 const setWidget=(i:number,w:Partial<WebWidget>)=>onChange(widgets.map((x,k)=>k===i?{...x,...w}:x));
 const fits=(k:WebWidgetKind)=>vars.filter(v=>k==='value'||((k==='switch'||k==='button')===(v.type==='bool')));
 return <>
   {!vars.length&&<p className="hint">{tr('Спершу створіть змінні проєкту: віджети працюють лише зі змінними.')}</p>}
   <table className="web-widgets"><tbody>
    {widgets.map((w,i)=><tr key={i}>
     <td><select aria-label={tr('Тип')} value={w.kind} onChange={e=>{const k=e.target.value as WebWidgetKind;const v=fits(k)[0];setWidget(i,{kind:k,variable:fits(k).some(x=>x.name===w.variable)?w.variable:v?.name??'',...(k==='slider'?{min:w.min??0,max:w.max??100}:{})});}}>{KINDS.map(k=><option key={k} value={k}>{tr(KIND_LABEL[k])}</option>)}</select></td>
     <td><input aria-label={tr('Підпис')} value={w.label} maxLength={40} onChange={e=>setWidget(i,{label:e.target.value})}/></td>
     <td><select aria-label={tr('Змінна')} value={w.variable} onChange={e=>setWidget(i,{variable:e.target.value})}>{!fits(w.kind).some(v=>v.name===w.variable)&&<option value={w.variable}>—</option>}{fits(w.kind).map(v=><option key={v.name} value={v.name}>{v.name}</option>)}</select></td>
     <td>{w.kind==='slider'&&<>{numberInput(w.min,v=>setWidget(i,{min:v}),tr('Мінімум'))} … {numberInput(w.max,v=>setWidget(i,{max:v}),tr('Максимум'))} {tr('крок')} {numberInput(w.step,v=>setWidget(i,{step:v}),tr('Крок'))}</>}
      {w.kind==='chart'&&<label>{tr('Уставка')} <select value={w.setpoint??''} onChange={e=>setWidget(i,{setpoint:e.target.value||undefined})}><option value="">—</option>{vars.filter(v=>v.type!=='bool').map(v=><option key={v.name} value={v.name}>{v.name}</option>)}</select></label>}
      {(w.kind==='slider'||w.kind==='value'||w.kind==='chart')&&<input aria-label={tr('Одиниці')} placeholder={tr('од.')} style={{width:50}} maxLength={8} value={w.unit??''} onChange={e=>setWidget(i,{unit:e.target.value||undefined})}/>}
      {isControl(w.kind)&&<small> · {tr('керування')}</small>}</td>
     <td><button aria-label={tr('Вище')} disabled={i===0} onClick={()=>{const a=[...widgets];[a[i-1],a[i]]=[a[i],a[i-1]];onChange(a);}}>↑</button><button aria-label={tr('Видалити')} onClick={()=>onChange(widgets.filter((_,k)=>k!==i))}>✕</button></td>
    </tr>)}
   </tbody></table>
   <button disabled={!vars.length||widgets.length>=max} onClick={()=>{const v=vars[0];onChange([...widgets,{kind:v.type==='bool'?'switch':'value',label:v.name,variable:v.name}]);}}>{tr('+ Віджет')}</button>
 </>;
}
