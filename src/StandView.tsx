import {createElement,useEffect,useRef,useState} from 'react';
import {tr} from './i18n';
import type {Project} from './core';
import type {Frame,Signal} from './simulator';
import {boards,type BoardId} from './boards';
import {standParts,sensorDefault,asBool,duty,ledColor,segments,rgbLevels,STRIP_SHOWN,type StandPart} from './stand';
import {tm1637Text,max7219Text,KEYPAD_KEYS,keypadCode} from './peripherals';
import {displayText} from './displayText';
import {glyph} from './font5x7';

/**
 * A Wokwi web component (MIT, @wokwi/elements) driven through its DOM properties and events,
 * which works the same whatever React version renders it.
 */
function WokwiPart({tag,props,events,label}:{tag:string;props?:Record<string,unknown>;events?:Record<string,(e:Event)=>void>;label:string}){
 const ref=useRef<HTMLElement>(null);
 useEffect(()=>{const el=ref.current;if(el&&props)for(const [k,v] of Object.entries(props))(el as unknown as Record<string,unknown>)[k]=v;});
 useEffect(()=>{
  const el=ref.current;if(!el||!events)return;
  const list=Object.entries(events);
  for(const [name,fn] of list)el.addEventListener(name,fn);
  return ()=>{for(const [name,fn] of list)el.removeEventListener(name,fn);};
 });
 return createElement(tag,{ref,role:'img','aria-label':label});
}

export function StandView({project,board,inputs,setInput,frame}:{project:Project;board:BoardId;inputs:Record<string,Signal>;setInput:(id:string,v:Signal)=>void;frame:Frame|null}){
 const {inputs:ins,outputs:outs}=standParts(project);
 const [latched,setLatched]=useState<Record<string,boolean>>({});
 const [loadError,setLoadError]=useState('');
 useEffect(()=>{import('@wokwi/elements').catch(e=>setLoadError(tr('Графіка деталей недоступна: ')+String(e)));},[]);
 useEffect(()=>{
  for(const part of ins)if(part.kind==='sensor')for(const c of part.channels)if(inputs[c.blockId]===undefined)setInput(c.blockId,sensorDefault(c));
 },[project]);// eslint-disable-line react-hooks/exhaustive-deps -- seed once per scheme change
 if(!ins.length&&!outs.length)return <p className="stand-empty">{tr('Додайте на схему входи, виходи або датчики — вони з\'являться на стенді.')}</p>;
 const value=(id:string)=>frame?.values[id];
 const input=(part:StandPart)=>{
  switch(part.kind){
   case 'button':return <>
    <WokwiPart tag="wokwi-pushbutton" label={tr('Кнопка GPIO ')+part.pin} props={{color:'red',pressed:asBool(inputs[part.blockId])}} events={{'button-press':()=>setInput(part.blockId,true),'button-release':()=>{if(!latched[part.id])setInput(part.blockId,false);}}}/>
    <label className="stand-latch"><input type="checkbox" checked={!!latched[part.id]} onChange={e=>{setLatched(l=>({...l,[part.id]:e.target.checked}));setInput(part.blockId,e.target.checked);}}/> {tr('фіксувати')}</label>
    <span className={'stand-state'+(asBool(inputs[part.blockId])?' on':'')}>{asBool(inputs[part.blockId])?tr('натиснуто'):tr('відпущено')}</span></>;
   case 'pot':{const v=Number(inputs[part.blockId]??0);return <>
    <WokwiPart tag="wokwi-potentiometer" label={tr('Потенціометр GPIO ')+part.pin} props={{min:0,max:part.max,value:v}} events={{input:e=>{const n=Number((e.target as unknown as {value?:unknown}).value);if(Number.isFinite(n))setInput(part.blockId,Math.round(n));}}}/>
    <input type="range" aria-label={tr('Потенціометр GPIO ')+part.pin} min={0} max={part.max} value={v} onChange={e=>setInput(part.blockId,Number(e.target.value))}/><span className="stand-state mono">{v}</span></>;}
   case 'sensor':return <>
    <WokwiPart tag={part.element} label={part.model+' GPIO '+part.pin}/>
    {part.channels.map(c=>{const v=Number(inputs[c.blockId]??sensorDefault(c));return <label key={c.blockId} className="stand-slider">{c.quantity==='humidity'?tr('Вологість'):tr('Температура')} <b className="mono">{v} {c.unit}</b>
     <input type="range" min={c.min} max={c.max} step={0.5} value={v} onChange={e=>setInput(c.blockId,Number(e.target.value))}/></label>;})}</>;
   case 'distance':{const v=Number(inputs[part.blockId]??100);return <>
    <WokwiPart tag="wokwi-hc-sr04" label={'HC-SR04 GPIO '+part.pin}/>
    <label className="stand-slider">{tr('Відстань')} <b className="mono">{tr('{0} см',v)}</b><input type="range" min={part.min} max={part.max} value={v} onChange={e=>setInput(part.blockId,Number(e.target.value))}/></label></>;}
   case 'encoder':{const v=Number(inputs[part.blockId]??0);return <>
    <WokwiPart tag="wokwi-ky-040" label={tr('Енкодер GPIO ')+part.pin}/>
    <button aria-label={tr('Повернути проти годинникової стрілки')} onClick={()=>setInput(part.blockId,v-1)}>⟲</button><button aria-label={tr('Повернути за годинниковою стрілкою')} onClick={()=>setInput(part.blockId,v+1)}>⟳</button><span className="stand-state mono">{Number(value(part.blockId)??0)}</span></>;}
   case 'i2c':return <>
    {part.element?<WokwiPart tag={part.element} label={part.model+' 0x'+part.address.toString(16)}/>:<span className="stand-chip mono">{part.model}</span>}
    <span className="stand-state mono">I²C 0x{part.address.toString(16)}</span>
    {part.channels.map(c=>{const v=Number(inputs[c.blockIds[0]]??c.initial);return <label key={c.measurement} className="stand-slider">{c.label} <b className="mono">{v} {c.unit}</b>
     <input type="range" min={c.min} max={c.max} step={c.step} value={v} onChange={e=>{for(const id of c.blockIds)setInput(id,Number(e.target.value));}}/></label>;})}</>;
   case 'rfid':{const uid=Number(inputs[part.blockId]??0);return <RfidCard pin={part.pin} uid={uid} out={Number(value(part.blockId)??0)} set={v=>setInput(part.blockId,v)}/>;}
   case 'sd':{const ok=inputs[part.blockId]!==false;return <>
    <WokwiPart tag="wokwi-microsd-card" label={'microSD CS GPIO '+part.pin}/>
    <label className="stand-latch"><input type="checkbox" checked={ok} onChange={e=>setInput(part.blockId,e.target.checked)}/> {tr('картка вставлена')}</label>
    <span className={'stand-state'+(ok?' on':'')}>{ok?tr('запис у /LOG.CSV'):tr('немає картки')}</span></>;}
   case 'motion':{const on=asBool(inputs[part.blockId]);return <>
    <WokwiPart tag="wokwi-pir-motion-sensor" label={'PIR GPIO '+part.pin}/>
    <label className="stand-latch"><input type="checkbox" checked={on} onChange={e=>setInput(part.blockId,e.target.checked)}/> {tr('рух')}</label>
    <span className={'stand-state'+(on?' on':'')}>{on?tr('є рух'):tr('спокій')}</span></>;}
   case 'scale':{const v=Number(inputs[part.blockId]??0);return <>
    <WokwiPart tag="wokwi-hx711" label={'HX711 GPIO '+part.pin} props={{type:'5kg'}}/>
    <label className="stand-slider">{tr('Навантаження')} <b className="mono">{v}</b><input type="range" min={0} max={part.max} value={v} onChange={e=>setInput(part.blockId,Number(e.target.value))}/></label>
    <span className="stand-state mono">{Number(value(part.blockId)??0).toFixed(1)}</span></>;}
   case 'keypad':{const held=Number(inputs[part.blockId]??-1),out=Number(value(part.blockId)??-1);return <>
    <span className="stand-keypad" role="group" aria-label={tr('Клавіатура 4×4 GPIO ')+part.pin}>{KEYPAD_KEYS.map(k=>{const code=keypadCode(k);return <button key={k} className={held===code?'on':''} aria-pressed={held===code} onPointerDown={()=>setInput(part.blockId,code)} onPointerUp={()=>setInput(part.blockId,-1)} onPointerLeave={()=>{if(held===code)setInput(part.blockId,-1);}} onKeyDown={e=>{if(e.key===' '||e.key==='Enter')setInput(part.blockId,code);}} onKeyUp={()=>setInput(part.blockId,-1)}>{k}</button>;})}</span>
    <span className={'stand-state mono'+(out>=0?' on':'')}>{out>=0?tr('код ')+out:'—'}</span></>;}
   case 'switches':{const v=Number(inputs[part.blockId]??0);return <>
    <span className="stand-switches" role="group" aria-label={'74HC165 GPIO '+part.pin}>{Array.from({length:part.count},(_,k)=><label key={k} title={tr('Регістр ')+(Math.floor(k/8)+1)+', D'+(k%8)}><input type="checkbox" checked={Boolean(v>>>k&1)} onChange={e=>setInput(part.blockId,(e.target.checked?v|1<<k:v&~(1<<k))>>>0)}/>{k}</label>)}</span>
    <span className="stand-state mono">{Number(value(part.blockId)??0)}</span></>;}
   case 'linkIn':{if(part.alive){const on=asBool(inputs[part.blockId]);return <><label className="stand-latch"><input type="checkbox" checked={on} onChange={e=>setInput(part.blockId,e.target.checked)}/> {tr('інша плата на зв\'язку')}</label><span className={'stand-state'+(on?' on':'')}>{on?tr('зв\'язок є'):tr('немає зв\'язку')}</span></>;}
    const v=Number(inputs[part.blockId]??0);return <><label className="stand-slider">{tr('Отримано')}<input type="number" step="any" value={v} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n))setInput(part.blockId,n);}}/></label><span className="stand-state mono">{v}</span></>;}
   default:return null;
  }
 };
 const output=(part:StandPart,i:number)=>{
  if(part.kind==='led'){const on=asBool(value(part.blockId));return <><WokwiPart tag="wokwi-led" label={tr('Світлодіод GPIO ')+part.pin+(on?tr(' увімкнено'):tr(' вимкнено'))} props={{color:ledColor(i),value:on}}/><span className={'stand-state'+(on?' on':'')}>{on?tr('УВІМК'):tr('ВИМК')}</span></>;}
  if(part.kind==='buzzer'){const on=asBool(value(part.blockId));return <><WokwiPart tag="wokwi-buzzer" label={tr('Зумер GPIO ')+part.pin+(on?tr(' звучить'):tr(' тихо'))} props={{hasSignal:on}}/><span className={'stand-state'+(on?' on':'')}>{on?tr('звучить'):tr('тихо')}</span></>;}
  if(part.kind==='stepper'){return <><WokwiPart tag="wokwi-stepper-motor" label={tr('Кроковий двигун GPIO ')+part.pin}/><span className="stand-state mono">{tr('позиція {0} кроків',Number(value(part.blockId)??0))}</span></>;}
  if(part.kind==='screen')return <TextScreen part={part} value={value}/>;
  if(part.kind==='player'){const on=value(part.blockId)===true,t=part.trackFrom?Number(value(part.trackFrom)??0):0,track=Number.isFinite(t)?Math.max(0,Math.round(t)):0;return <><WokwiPart tag="wokwi-buzzer" label={'DFPlayer TX GPIO '+part.pin} props={{hasSignal:on}}/><span className={'stand-state mono'+(on?' on':'')}>{on?tr('▶ трек ')+track+tr(' · гучність ')+part.volume:track?tr('очікує запуску'):tr('■ стоп')}</span></>;}
  if(part.kind==='shift'){const v=Number(value(part.blockId)??0);return <><span className="stand-strip" role="img" aria-label={part.label+': '+v.toString(2).padStart(8,'0')}>
   {[0,1,2,3,4,5,6,7].map(k=><WokwiPart key={k} tag="wokwi-led" label={'Q'+k} props={{color:ledColor(k),value:Boolean(v>>k&1)}}/>)}</span><span className="stand-state mono">Q7…Q0 {v.toString(2).padStart(8,'0')}</span></>;}
  if(part.kind==='servo'){const a=Number(value(part.blockId)??0);return <><WokwiPart tag="wokwi-servo" label={tr('Серво GPIO ')+part.pin+' '+Math.round(a)+'°'} props={{angle:a}}/><span className="stand-state mono">{Math.round(a)}°</span></>;}
  if(part.kind==='strip'){
   const lit=Number(value(part.blockId)??0),c=rgbLevels(part.color),off={r:0,g:0,b:0};
   return <><span className="stand-strip" role="img" aria-label={tr('Стрічка WS2812 GPIO ')+part.pin+tr(': світиться ')+lit+tr(' з ')+part.count}>
    {Array.from({length:Math.min(part.count,STRIP_SHOWN)},(_,k)=><WokwiPart key={k} tag="wokwi-neopixel" label={tr('Піксель ')+(k+1)} props={k<lit?c:off}/>)}</span>
    <span className="stand-state mono">{lit} / {part.count}</span></>;
  }
  if(part.kind==='digits'){
   const v=Number(value(part.blockId)??0),text=part.model==='TM1637'?tm1637Text(v):max7219Text(v,part.decimals),segs=segments(text);
   const groups=Array.from({length:part.digits/4},(_,g)=>segs.slice(g*4,g*4+4).flat());
   return <><span className="stand-digits" role="img" aria-label={part.model+' GPIO '+part.pin+': '+text.trim()}>
    {groups.map((values,g)=><WokwiPart key={g} tag="wokwi-7segment" label={part.model} props={{digits:4,color:'red',values}}/>)}</span>
    <span className="stand-state mono">{part.model}</span></>;
  }
  if(part.kind==='linkOut'){const v=Number(value(part.blockId)??0);return <><span className="stand-chip mono">{tr('Надсилає')}</span><span className="stand-state mono">{Number.isFinite(v)?Math.round(v*1000)/1000:0}</span></>;}
  if(part.kind==='pwm'){const d=duty(value(part.blockId));return <><WokwiPart tag="wokwi-led" label={tr('ШІМ GPIO ')+part.pin+' '+Math.round(d*100)+'%'} props={{color:ledColor(i),value:d>0,brightness:d}}/><span className="stand-state mono">{tr('ШІМ {0} %',Math.round(d*100))}</span></>;}
  return null;
 };
 return <div className="stand">
  {loadError&&<p role="alert">{loadError}</p>}
  <div className="stand-col">{ins.map(part=><div key={part.id} className="stand-part"><span className="stand-pin">{part.pin>=0?'GPIO '+part.pin:'label' in part&&part.label?part.label:tr('канал ')+('channel' in part?part.channel:'')}</span>{input(part)}</div>)}</div>
  <div className="stand-board" aria-label={tr('Плата ')+boards[board].name}><b>{boards[board].name}</b><span>{tr('{0} входів · {1} виходів',ins.length,outs.length)}</span></div>
  <div className="stand-col">{outs.map((part,i)=><div key={part.id} className="stand-part"><span className="stand-pin">{part.pin>=0?'GPIO '+part.pin:'label' in part&&part.label?part.label:tr('канал ')+('channel' in part?part.channel:'')}</span>{output(part,i)}</div>)}</div>
 </div>;
}

/** RFID reader on the stand: type a UID (decimal or 0x…) and hold the card to the reader. */
function RfidCard({pin,uid,out,set}:{pin:number;uid:number;out:number;set:(v:number)=>void}){
 const [text,setText]=useState('0x12345678');
 const parsed=(()=>{const t=text.trim();const n=/^0x[0-9a-f]{1,8}$/i.test(t)?parseInt(t,16):/^\d{1,10}$/.test(t)?Number(t):NaN;return Number.isInteger(n)&&n>0&&n<=0xffffffff?n:0;})();
 return <>
  <span className="stand-chip mono">MFRC522 · CS {pin}</span>
  <label className="stand-slider">{tr('UID картки')}<input className="mono" value={text} onChange={e=>setText(e.target.value)} aria-invalid={!parsed}/></label>
  <label className="stand-latch"><input type="checkbox" checked={uid>0} disabled={!parsed} onChange={e=>set(e.target.checked?parsed:0)}/> {tr('картка на зчитувачі')}</label>
  <span className={'stand-state mono'+(out?' on':'')}>{out?'0x'+out.toString(16).toUpperCase().padStart(8,'0'):'—'}</span></>;
}

/** LCD1602/2004, SSD1306 or colour TFT preview: the characters the generated firmware would print. */
function TextScreen({part,value}:{part:Extract<StandPart,{kind:'screen'}>;value:(id:string)=>Signal|undefined}){
 const {cols,rows,kind}=part.geometry;
 const grid=Array.from({length:rows},()=>Array<string>(cols).fill(' '));
 const colours=Array.from({length:rows},()=>Array<string>(cols).fill('#ffffff'));
 for(const f of part.fields){const t=displayText(f.screen,Number(value(f.blockId)??0));for(let i=0;i<t.length;i++){grid[f.screen.row][f.screen.col+i]=t[i];colours[f.screen.row][f.screen.col+i]=f.screen.color??'#ffffff';}}
 const lines=grid.map(r=>r.join(''));
 const canvas=useRef<HTMLCanvasElement>(null);
 const w=kind==='tft'?part.size!.w:128,h=kind==='tft'?part.size!.h:64,scale=kind==='tft'?2:1,cw=kind==='tft'?12:6,ch=kind==='tft'?16:8;
 useEffect(()=>{
  const c=canvas.current?.getContext('2d');if(!c)return;
  c.fillStyle=kind==='tft'?'#000':'#02060a';c.fillRect(0,0,w,h);
  lines.forEach((line,r)=>[...line].forEach((chr,i)=>{c.fillStyle=kind==='tft'?colours[r][i]:'#7fe7ff';glyph(chr).forEach((col,x)=>{for(let y=0;y<8;y++)if(col>>y&1)c.fillRect(i*cw+x*scale,r*ch+y*scale,scale,scale);});}));
 });
 const label=part.model+(part.address>=0?' 0x'+part.address.toString(16):' · CS '+part.pin);
 const aria=label+': '+lines.join(' / ').trim();
 if(kind==='lcd')return <><span className="stand-chip mono">{label}</span><pre className="stand-lcd" role="img" aria-label={aria}>{lines.join('\n')}</pre></>;
 return <><span className="stand-chip mono">{label}</span><canvas ref={canvas} width={w} height={h} className={kind==='tft'?'stand-tft'+(part.round?' round':''):'stand-oled'} role="img" aria-label={aria}/></>;
}
