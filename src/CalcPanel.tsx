import {useState,type ReactNode} from 'react';
import {tr} from './i18n';
import {A4988_MICROSTEP,adcLimit,armTorque,BAND_COLORS,BAND_HEX,BATTERIES,batteryPack,batteryRuntime,capacitorCode,CELLS,divider,dividerFor,E_SERIES,gears,LED_VF,
 ledResistor,PACKAGES,regulatorHeat,resistorFromBands,resistorToBands,SERVOS,smdResistor,STEPPER_DRIVERS,stepperVref,stripSupply,wheelSpeed,WIRE_MM2,
 type BandColor,type ESeries,type StepperDriver} from './calc';
import {I2C_REFERENCE,hex} from './i2cAddresses';

/** «Калькулятори»: bench calculations next to the project, so nothing has to be looked up elsewhere. */
type CalcId='led'|'divider'|'runtime'|'strip'|'bands'|'smd'|'cap'|'stepper'|'pack'|'gears'|'arm'|'wheel'|'ldo'|'i2c'|'eseries';
const CALCS:{id:CalcId;title:string;group:string}[]=[
 {id:'led',title:'Резистор для світлодіода',group:'Електроніка'},{id:'divider',title:'Дільник напруги',group:'Електроніка'},
 {id:'ldo',title:'Нагрів стабілізатора',group:'Живлення'},{id:'runtime',title:'Час роботи від батареї',group:'Живлення'},
 {id:'strip',title:'Блок живлення для LED-стрічки',group:'Живлення'},{id:'pack',title:'Акумуляторна збірка S×P',group:'Живлення'},
 {id:'bands',title:'Кольорові смуги резистора',group:'Маркування'},{id:'smd',title:'SMD-резистор',group:'Маркування'},
 {id:'cap',title:'Конденсатор: код і пФ/нФ/мкФ',group:'Маркування'},{id:'eseries',title:'Ряди E6–E96',group:'Маркування'},
 {id:'i2c',title:'I²C-адреси модулів',group:'Маркування'},
 {id:'stepper',title:'Vref драйвера крокового двигуна',group:'Роботи'},{id:'gears',title:'Шестерні',group:'Роботи'},
 {id:'arm',title:'Момент серво-руки',group:'Роботи'},{id:'wheel',title:'Швидкість колеса',group:'Роботи'},
];
const fmt=(x:number,d=3)=>Number.isFinite(x)?x.toLocaleString(undefined,{maximumFractionDigits:d}):'—';
const ohm=(r:number)=>r>=1e6?fmt(r/1e6)+' '+tr('МОм'):r>=1e3?fmt(r/1e3)+' '+tr('кОм'):fmt(r)+' '+tr('Ом');
/** Parses «4,7», «4.7», «1 000»; empty or junk is NaN. */
const num=(s:string)=>Number(s.replace(/\s/g,'').replace(',','.'));

function Num({label,value,onChange,unit,step}:{label:string;value:string;onChange:(v:string)=>void;unit?:string;step?:number}){
 return <label className="calc-field">{tr(label)}<span><input inputMode="decimal" value={value} step={step} onChange={e=>onChange(e.target.value)}/>{unit&&<em>{tr(unit)}</em>}</span></label>;
}
function Pick<T extends string>({label,value,onChange,options}:{label:string;value:T;onChange:(v:T)=>void;options:readonly T[]|{value:T;label:string}[]}){
 return <label className="calc-field">{tr(label)}<select value={value} onChange={e=>onChange(e.target.value as T)}>{options.map(o=>typeof o==='string'?<option key={o} value={o}>{tr(o)}</option>:<option key={o.value} value={o.value}>{tr(o.label)}</option>)}</select></label>;
}
function Out({rows,note,warn}:{rows:[string,ReactNode][];note?:string;warn?:string|false}){
 return <div className="calc-out"><dl>{rows.map(([k,v])=><div key={k}><dt>{tr(k)}</dt><dd>{v}</dd></div>)}</dl>{warn&&<p className="calc-warn">⚠ {warn}</p>}{note&&<p className="calc-note">{note}</p>}</div>;
}
function Bands({colors}:{colors:BandColor[]}){
 return <svg className="calc-bands" width="180" height="40" viewBox="0 0 180 40" aria-hidden="true"><line x1="0" y1="20" x2="180" y2="20" stroke="#adb5bd" strokeWidth="3"/><rect x="30" y="6" width="120" height="28" rx="12" fill="#e9d8a6"/>
  {colors.map((c,i)=><rect key={i} x={44+i*(i===colors.length-1?22:16)+(i===colors.length-1?6:0)} y="6" width="8" height="28" fill={BAND_HEX[c]} stroke={c==='white'?'#ced4da':'none'}/>)}</svg>;
}
/** Wraps a computation: a bad input shows its reason instead of a result. */
function safe(f:()=>ReactNode):ReactNode{try{return f();}catch(e){return <p className="calc-warn">{tr('Перевірте значення')}: {e instanceof Error?e.message:String(e)}</p>;}}

export function CalcPanel({boardVoltage}:{boardVoltage:number}){
 const [id,setId]=useState<CalcId>('led');
 const [v,setV]=useState<Record<string,string>>({});
 const f=(k:string,d:string)=>[v[k]??d,(x:string)=>setV(o=>({...o,[k]:x}))] as const;
 const field=(k:string,label:string,d:string,unit?:string)=>{const [val,set]=f(k,d);return <Num label={label} value={val} onChange={set} unit={unit}/>;};
 const n=(k:string,d:string)=>num(v[k]??d);
 const groups=[...new Set(CALCS.map(c=>c.group))];
 let body:ReactNode=null;
 switch(id){
  case 'led':{const [color,setColor]=f('ledColor','red'),[series,setSeries]=f('ledSeries','E12');
   body=<><div className="calc-in">{field('ledV','Напруга живлення','5','В')}
    <Pick label="Колір" value={color} onChange={x=>{setColor(x);if(x!=='custom')setV(o=>({...o,ledVf:String(LED_VF[x as keyof typeof LED_VF])}));}} options={[{value:'red',label:'червоний'},{value:'yellow',label:'жовтий'},{value:'green',label:'зелений'},{value:'blue',label:'синій'},{value:'white',label:'білий'},{value:'ir',label:'ІЧ'},{value:'custom',label:'своє Vf'}]}/>
    {field('ledVf','Пряма напруга Vf',String(LED_VF[color as keyof typeof LED_VF]??2),'В')}{field('ledMa','Струм','20','мА')}
    <Pick label="Ряд номіналів" value={series as ESeries} onChange={setSeries} options={['E12','E24','E96']}/></div>
    {safe(()=>{const r=ledResistor(n('ledV','5'),n('ledVf','2'),n('ledMa','20'),series as ESeries);
     return <Out rows={[['Розрахунок',ohm(r.exact)],['Номінал (більший найближчий)',<b>{ohm(r.nominal)}</b>],['Струм із ним',fmt(r.mA,1)+' '+tr('мА')],['Потужність на резисторі',fmt(r.watts,3)+' '+tr('Вт')],['Резистор на',fmt(r.rated)+' '+tr('Вт')],['Смуги',<Bands colors={r.bands}/>]]}
      note={tr('Беремо більший номінал — струм трохи менший за заданий, світлодіоду це на користь.')}/>;})}</>;break;}
  case 'divider':{const [mode,setMode]=f('divMode','out');
   body=<><div className="calc-in"><Pick label="Що рахувати" value={mode} onChange={setMode} options={[{value:'out',label:'вихід за R1 і R2'},{value:'pick',label:'підібрати R1 і R2'}]}/>{field('divVin','Вхідна напруга','5','В')}
    {mode==='out'?<>{field('divR1','R1 (верхній)','10000','Ом')}{field('divR2','R2 (нижній)','15000','Ом')}</>:<>{field('divVout','Потрібна на виході','3.3','В')}{field('divR2h','R2 приблизно','10000','Ом')}</>}</div>
    {safe(()=>{const lim=adcLimit(boardVoltage);
     if(mode==='pick'){const d=dividerFor(n('divVin','5'),n('divVout','3.3'),'E24',n('divR2h','10000'));return <Out rows={[['R1 (E24)',<b>{ohm(d.r1)}</b>],['R2 (E24)',<b>{ohm(d.r2)}</b>],['Вихід',fmt(d.vout,3)+' '+tr('В')],['Похибка',fmt(d.error,2)+' %']]} warn={d.vout>lim&&tr('Вище {0} В АЦП цієї плати міряє неточно.',fmt(lim,2))}/>;}
     const d=divider(n('divVin','5'),n('divR1','10000'),n('divR2','15000'));
     return <Out rows={[['Вихід',<b>{fmt(d.vout,3)+' '+tr('В')}</b>],['Струм дільника',fmt(d.uA,1)+' '+tr('мкА')],['Гріється',fmt(d.watts,4)+' '+tr('Вт')],['Вихідний опір',ohm(d.rout)],['R1',<Bands colors={resistorToBands(n('divR1','10000'))}/>],['R2',<Bands colors={resistorToBands(n('divR2','15000'))}/>]]}
      warn={d.vout>boardVoltage?tr('Вихід вищий за напругу плати ({0} В) — пін може згоріти.',boardVoltage):d.vout>lim&&tr('Пін витримає, але АЦП цієї плати точно міряє лише до {0} В.',fmt(lim,2))}
      note={tr('Вихідний опір понад ~10 кОм погано дружить з АЦП ESP32: додайте 100 нФ від виходу до GND.')}/>;})}</>;break;}
  case 'runtime':{const [kind,setKind]=f('batKind','18650');
   body=<><div className="calc-in"><Pick label="Батарея" value={kind} onChange={x=>{setKind(x);if(x in BATTERIES)setV(o=>({...o,batMah:String(BATTERIES[x as keyof typeof BATTERIES])}));}} options={[...Object.keys(BATTERIES),'своя']}/>
    {field('batMah','Ємність','2600','мА·год')}{field('batOn','Струм у роботі','80','мА')}{field('batSleep','Струм у сні','10','мкА')}{field('batShare','Частка часу у сні','0','%')}{field('batEff','ККД стабілізатора','90','%')}{field('batSelf','Саморозряд за місяць','3','%')}</div>
    {safe(()=>{const r=batteryRuntime(n('batMah','2600'),n('batOn','80'),n('batSleep','10'),n('batShare','0'),n('batEff','90'),n('batSelf','3'));
     return <Out rows={[['Середній струм',fmt(r.avgMa,3)+' '+tr('мА')],['Час роботи',<b>{fmt(r.hours,1)+' '+tr('год')}</b>],['Це',fmt(r.days,1)+' '+tr('діб')]]}
      note={tr('Ємність на етикетці міряють малим струмом: при сотнях мА і на морозі батарея віддає помітно менше.')}/>;})}</>;break;}
  case 'strip':{const [wire,setWire]=f('stWire','0.75'),[ends,setEnds]=f('stEnds','one');
   body=<><div className="calc-in">{field('stV','Напруга стрічки','12','В')}{field('stW','Потужність на метр','14.4','Вт/м')}{field('stLen','Довжина','5','м')}{field('stMargin','Запас блока','20','%')}{field('stWireLen','Провід від блока до стрічки','2','м')}
    <Pick label="Переріз проводу, мм²" value={wire} onChange={setWire} options={WIRE_MM2.map(String)}/><Pick label="Живлення" value={ends} onChange={setEnds} options={[{value:'one',label:'з одного кінця'},{value:'both',label:'з двох кінців'}]}/></div>
    {safe(()=>{const s=stripSupply(n('stV','12'),n('stW','14.4'),n('stLen','5'),n('stMargin','20'),n('stWireLen','2'),Number(wire),ends==='both');
     return <Out rows={[['Потужність стрічки',fmt(s.watts,1)+' '+tr('Вт')],['Струм',fmt(s.amps,2)+' '+tr('А')],['Блок живлення не менше',<b>{s.psuWatts+' '+tr('Вт')+' / '+fmt(s.psuAmps,1)+' '+tr('А')}</b>],['Падіння на проводах',fmt(s.drop,2)+' '+tr('В')+' ('+fmt(s.dropPct,1)+' %)'],['Напруга на стрічці',fmt(s.atStrip,2)+' '+tr('В')]]}
      warn={s.dropPct>3&&tr('Втрати понад 3 %: потрібен провід від {0} мм² або живлення з двох кінців.',s.wireFor3??'6+')}
      note={tr('WS2812B «18 Вт/м» — це білий на повній яскравості; кольорові ефекти беруть менше. Для адресних стрічок GND блока з’єднайте з GND плати.')}/>;})}</>;break;}
  case 'bands':{const [count,setCount]=f('bnCount','4'),c=Number(count);
   const cols=Array.from({length:c},(_,i)=>(v['bn'+c+'_'+i]??(c===4?['yellow','violet','red','gold']:c===5?['brown','black','black','red','brown']:['brown','black','black','red','brown','red'])[i]) as BandColor);
   const DIG:BandColor[]=['black','brown','red','orange','yellow','green','blue','violet','grey','white'],digits=c===4?2:3;
   const opts=(i:number):BandColor[]=>i<digits?DIG:i===digits?[...DIG,'gold','silver','pink']:i===digits+1?['brown','red','orange','yellow','green','blue','violet','grey','gold','silver','none']:DIG.slice(0,9);
   const names:Record<BandColor,string>={black:'чорний',brown:'коричневий',red:'червоний',orange:'помаранчевий',yellow:'жовтий',green:'зелений',blue:'синій',violet:'фіолетовий',grey:'сірий',white:'білий',gold:'золотий',silver:'срібний',pink:'рожевий',none:'немає'};
   body=<><div className="calc-in"><Pick label="Смуг" value={count} onChange={setCount} options={['4','5','6']}/>
    {cols.map((col,i)=><Pick key={c+'_'+i} label={tr('Смуга {0}',i+1)} value={col} onChange={x=>setV(o=>({...o,['bn'+c+'_'+i]:x}))} options={opts(i).map(x=>({value:x,label:names[x]}))}/>)}</div>
    {safe(()=>{const r=resistorFromBands(cols);return <Out rows={[['Смуги',<Bands colors={cols}/>],['Опір',<b>{ohm(r.ohms)}</b>],['Допуск','±'+fmt(r.tolerance,2)+' %'],...(r.tcr!==undefined?[['ТКО',r.tcr+' ppm/K'] as [string,ReactNode]]:[])]}
     note={tr('Читайте з того кінця, до якого смуги ближче; смуга допуску зазвичай відсунута або ширша.')}/>;})}
    <div className="calc-in">{field('bnFind','Знайти смуги для опору','4700','Ом')}</div>
    {safe(()=>{const r=n('bnFind','4700');return <Out rows={[['4 смуги (±5 %)',<Bands colors={resistorToBands(r,4)}/>],['5 смуг (±1 %)',<Bands colors={resistorToBands(r,5)}/>]]}/>;})}</>;break;}
  case 'smd':{const [code,setCode]=f('smdCode','103');
   body=<><div className="calc-in"><Num label="Код на корпусі" value={code} onChange={setCode}/></div>
    {safe(()=>{const r=smdResistor(code);return <Out rows={[['Опір',<b>{ohm(r.ohms)}</b>],['Система',r.system==='EIA-96'?'EIA-96 (±1 %)':r.system==='R'?tr('«R» — десяткова кома'):r.system==='4'?tr('4 цифри (±1 %)'):tr('3 цифри (±5 %)')]]}
     note={tr('103 = 10 кОм; 1002 = 10 кОм; 4R7 = 4,7 Ом; R100 = 0,1 Ом; 01C = 10 кОм (EIA-96: номер у ряді E96 і буква-множник).')}/>;})}</>;break;}
  case 'cap':{const [code,setCode]=f('capCode','104');
   body=<><div className="calc-in"><Num label="Код або значення (104, 4n7, 2A104J, 0.1u)" value={code} onChange={setCode}/></div>
    {safe(()=>{const r=capacitorCode(code);return <Out rows={[['пФ',fmt(r.pf,2)],['нФ',<b>{fmt(r.nf,4)}</b>],['мкФ',fmt(r.uf,6)],['Код на кераміці',r.code],...(r.volts!==undefined?[['Напруга',r.volts+' '+tr('В')] as [string,ReactNode]]:[]),...(r.tolerance?[['Допуск',tr(r.tolerance)] as [string,ReactNode]]:[])]}
     note={tr('Три цифри: дві значущі й кількість нулів у пікофарадах. 104 = 10·10⁴ пФ = 100 нФ = 0,1 мкФ. Цифра з буквою на початку — напруга (1H = 50 В, 2A = 100 В, 2J = 630 В); буква в кінці — допуск (J ±5 %, K ±10 %, M ±20 %).')}/>;})}</>;break;}
  case 'eseries':body=<div className="calc-out">{(Object.keys(E_SERIES) as ESeries[]).map(s=><p key={s}><b>{s}</b> ({({E6:'±20 %',E12:'±10 %',E24:'±5 %',E48:'±2 %',E96:'±1 %'})[s]}): {E_SERIES[s].map(x=>fmt(x,2)).join(' · ')}</p>)}<p className="calc-note">{tr('Значення на декаду: множте на 10, 100, 1000…')}</p></div>;break;
  case 'i2c':{const [q,setQ]=f('i2cQ','');const qq=q.trim().toLowerCase().replace(/^0x/,'');
   const rows=I2C_REFERENCE.filter(r=>!qq||r.name.toLowerCase().includes(qq)||tr(r.name).toLowerCase().includes(qq)||r.addresses.some(a=>a.toString(16)===qq));
   body=<><div className="calc-in"><Num label="Пошук: модуль або адреса (3c, 0x68)" value={q} onChange={setQ}/></div>
    <table className="calc-table"><thead><tr><th>{tr('Модуль')}</th><th>{tr('Адреси')}</th><th>{tr('Як змінити')}</th></tr></thead><tbody>{rows.map(r=><tr key={r.name}><td>{tr(r.name)}</td><td>{r.addresses.length>4?hex(r.addresses[0])+'–'+hex(r.addresses.at(-1)!):r.addresses.map(hex).join(', ')}{r.fixed?' 🔒':''}</td><td>{tr(r.how)}</td></tr>)}</tbody></table>
    <p className="calc-note">{tr('Якщо два модулі мають однакову незмінну адресу — розведіть їх через мультиплексор TCA9548A або на другу шину I²C.')}</p></>;break;}
  case 'stepper':{const [drv,setDrv]=f('spDrv','A4988');const d=STEPPER_DRIVERS[drv as StepperDriver];
   body=<><div className="calc-in"><Pick label="Драйвер" value={drv as StepperDriver} onChange={x=>{setDrv(x);setV(o=>({...o,spRs:String(STEPPER_DRIVERS[x].rsense)}));}} options={Object.keys(STEPPER_DRIVERS) as StepperDriver[]}/>
    {field('spRs','Rsense (напис на резисторі: R100 = 0,1)',String(d.rsense),'Ом')}{field('spA','Номінальний струм двигуна','1.7','А')}{field('spMargin','Запас','80','%')}</div>
    {safe(()=>{const r=stepperVref(drv as StepperDriver,n('spA','1.7'),n('spMargin','80'),n('spRs',String(d.rsense)));
     return <Out rows={[['Струм фази',fmt(r.amps,2)+' '+tr('А')+(r.rms?' RMS':' '+tr('піковий'))],['Vref',<b>{fmt(r.vref,3)+' '+tr('В')}</b>],['Формула',drv==='A4988'?'I = Vref / (8·Rs)':drv==='DRV8825'?'I = Vref / (5·Rs)':'Irms = 0,325 / (Rs + 0,02) · Vref / (2,5·√2)']]}
      warn={r.overLimit&&tr('Понад ~{0} А драйверу потрібні радіатор і обдув, інакше він перегрівається й пропускає кроки.',r.limit)}
      note={tr('Міряйте Vref між повзунком потенціометра і GND, крутіть пластиковою викруткою. Не від’єднуйте двигун під живленням — драйвер згорить. DRV8825 показує Vref лише з живленням VMOT і високими RST/SLP. Мікрокрок A4988 (MS1 MS2 MS3): ')+Object.entries(A4988_MICROSTEP).map(([k,m])=>'1/'+k+' = '+m.join('')).join(', ')}/>;})}</>;break;}
  case 'pack':{const [cell,setCell]=f('pkCell','18650 Samsung 35E');
   body=<><div className="calc-in"><Pick label="Комірка" value={cell} onChange={setCell} options={Object.keys(CELLS)}/>{field('pkV','Потрібна напруга','36','В')}{field('pkAh','Потрібна ємність','10','А·год')}{field('pkA','Струм навантаження','15','А')}</div>
    {safe(()=>{const c=CELLS[cell];if(!c)throw Error('cell');const b=batteryPack(c,n('pkV','36'),n('pkAh','10'),n('pkA','15'));
     return <><Out rows={[['Схема',<b>{b.s+'S'+b.p+'P · '+b.cells+' '+tr('шт.')}</b>],['Напруга: номінал / повна / розряджена',fmt(b.nominal,1)+' / '+fmt(b.full,1)+' / '+fmt(b.empty,1)+' '+tr('В')],['Ємність',fmt(b.ah,2)+' '+tr('А·год')+' · '+fmt(b.wh,0)+' '+tr('Вт·год')],['Тривалий струм до',fmt(b.maxA,1)+' '+tr('А')],['Вага комірок',b.grams+' '+tr('г')+' (+10–15 %)'],['BMS',b.s+'S, '+b.bmsA+' '+tr('А')],['Зарядний пристрій',fmt(b.chargerV,1)+' '+tr('В')+', '+tr('до')+' '+fmt(b.chargerA,2)+' '+tr('А')]]}
      note={tr('P визначає {0}. Комірки однієї моделі й партії, перед паралеленням вирівняйте напругу до 0,05 В. Нікелеву стрічку — точковим зварюванням, не паяльником по корпусу.',b.limitedBy==='current'?tr('струм'):tr('ємність'))}/>
      <svg className="calc-pack" width={Math.min(520,b.s*34+20)} viewBox={'0 0 '+(b.s*34+20)+' '+(b.p*34+20)} aria-label={tr('Вид згори: стовпці — послідовні групи, рядки — паралельні комірки')}>{Array.from({length:b.s*b.p},(_,k)=>{const sx=k%b.s,py=Math.floor(k/b.s);return <circle key={k} cx={26+sx*34} cy={26+py*34} r={14} fill={sx%2?'#1971c2':'#2f9e44'} stroke="#12171e"/>;})}</svg></>;})}</>;break;}
  case 'gears':{const [stages,setStages]=f('grN','1');const k=Math.max(1,Math.min(3,Number(stages)||1));
   body=<><div className="calc-in"><Pick label="Ступенів" value={String(k)} onChange={setStages} options={['1','2','3']}/>
    {Array.from({length:k},(_,i)=><span key={i} className="calc-pair">{field('grA'+i,tr('Ступінь {0}: ведуча',i+1),'12','зуб.')}{field('grB'+i,'ведена','36','зуб.')}</span>)}
    {field('grRpm','Оберти двигуна','3000','об/хв')}{field('grT','Момент двигуна','0.5','кгс·см')}{field('grEff','ККД ступеня','95','%')}</div>
    {safe(()=>{const g=gears(Array.from({length:k},(_,i)=>({driver:n('grA'+i,'12'),driven:n('grB'+i,'36')})),n('grRpm','3000'),n('grT','0.5'),n('grEff','95'));
     return <Out rows={[['Передатне число',<b>{fmt(g.ratio,3)}</b>],['Оберти на виході',fmt(g.rpm,1)+' '+tr('об/хв')],['Момент на виході',fmt(g.torque,2)+' '+tr('кгс·см')+' = '+fmt(g.nm,3)+' '+tr('Н·м')],['Загальний ККД',fmt(g.efficiency,1)+' %'],['Напрям',g.reversed?tr('протилежний'):tr('той самий')]]}
      warn={g.undercut&&tr('Шестерня з менш ніж 17 зубами (кут 20°, без зміщення) має підрізану ніжку зуба — слабша.')} note={tr('Прямозубі пари — 95–98 %, черв’ячні — 40–80 %. 1 кгс·см = 0,098 Н·м.')}/>;})}</>;break;}
  case 'arm':body=<><div className="calc-in">{field('arL1','Плече 1, довжина','12','см')}{field('arM1','Плече 1, маса','40','г')}{field('arL2','Плече 2, довжина','10','см')}{field('arM2','Плече 2, маса','30','г')}{field('arS','Серво в лікті','55','г')}{field('arP','Вантаж на кінці','100','г')}{field('arK','Запас','2','×')}</div>
   {safe(()=>{const a=armTorque([{cm:n('arL1','12'),g:n('arM1','40')},{cm:n('arL2','10'),g:n('arM2','30')}],n('arS','55'),n('arP','100'),n('arK','2'));
    const fit=Object.entries(SERVOS).filter(([,s])=>(s.t6??s.t48)>=a.withFactor).map(([k])=>k);
    return <Out rows={[['Момент у плечовому суглобі',fmt(a.torque,2)+' '+tr('кгс·см')],['З запасом',<b>{fmt(a.withFactor,2)+' '+tr('кгс·см')}</b>],['Підійде',fit.length?fit.join(', '):tr('жоден із SG90, MG90S, MG995, MG996R')]]}
     note={tr('Рука горизонтально — найгірший випадок. Момент у паспорті серво — це момент заклинення (межа утримання), тому запас обов’язковий; не забувайте масу самих плечей.')}/>;})}</>;break;
  case 'wheel':body=<><div className="calc-in">{field('whD','Діаметр колеса','65','мм')}{field('whRpm','Оберти двигуна','200','об/хв')}</div>
   {safe(()=>{const w=wheelSpeed(n('whD','65'),n('whRpm','200'));return <Out rows={[['Швидкість',<b>{fmt(w.ms,2)+' '+tr('м/с')}</b>],['',fmt(w.kmh,2)+' '+tr('км/год')]]} note={tr('Під навантаженням двигун крутиться повільніше за паспортні оберти — реальна швидкість менша.')}/>;})}</>;break;
  case 'ldo':{const [pkg,setPkg]=f('ldPkg','SOT-223');
   body=<><div className="calc-in">{field('ldVin','Вхід','5','В')}{field('ldVout','Вихід','3.3','В')}{field('ldMa','Струм навантаження','111','мА')}<Pick label="Корпус" value={pkg as keyof typeof PACKAGES} onChange={setPkg} options={Object.keys(PACKAGES) as (keyof typeof PACKAGES)[]}/>{field('ldAmb','Температура повітря','25','°C')}</div>
    {safe(()=>{const th=PACKAGES[pkg as keyof typeof PACKAGES],r=regulatorHeat(n('ldVin','5'),n('ldVout','3.3'),n('ldMa','111'),th,n('ldAmb','25'));
     return <Out rows={[['Розсіюється',fmt(r.watts,3)+' '+tr('Вт')],['Температура кристала',<b>{'≈ '+fmt(r.celsius,0)+' °C'}</b>],['Межа за нагрівом',r.maxMaForHeat===Infinity?'—':r.maxMaForHeat+' '+tr('мА')],['θJA',th+' °C/'+tr('Вт')]]}
      warn={r.hot?tr('Понад 125 °C — стабілізатор перегріється і вимкнеться або згорить. Знизьте вхідну напругу або поставте імпульсний (buck) перетворювач.'):r.dropout&&tr('Різниця вхід−вихід менша за ~1,1 В: AMS1117 вже не тримає вихід.')}
      note={tr('P = (Vвх − Vвих)·I, T ≈ Tповітря + P·θJA. Від 12 В лінійний стабілізатор на 3,3 В гріється вже при ~130 мА.')}/>;})}</>;break;}
 }
 return <div className="calc">
  <nav className="calc-list">{groups.map(g=><div key={g}><h4>{tr(g)}</h4>{CALCS.filter(c=>c.group===g).map(c=><button key={c.id} className={c.id===id?'active':''} onClick={()=>setId(c.id)}>{tr(c.title)}</button>)}</div>)}</nav>
  <section className="calc-body"><h3>{tr(CALCS.find(c=>c.id===id)!.title)}</h3>{body}</section>
 </div>;
}
