/**
 * Bench calculators for the «Калькулятори» tab: resistor for an LED, voltage divider, battery
 * runtime, power supply for an LED strip, component markings, stepper driver Vref, battery packs,
 * gears and servo arms, and the heat of a linear regulator. Plain functions: the panel only reads
 * inputs and prints what these return, the tests check them against worked examples.
 */

// ── E-series ────────────────────────────────────────────────────────────────
export const E_SERIES={
 E6:[1.0,1.5,2.2,3.3,4.7,6.8],
 E12:[1.0,1.2,1.5,1.8,2.2,2.7,3.3,3.9,4.7,5.6,6.8,8.2],
 E24:[1.0,1.1,1.2,1.3,1.5,1.6,1.8,2.0,2.2,2.4,2.7,3.0,3.3,3.6,3.9,4.3,4.7,5.1,5.6,6.2,6.8,7.5,8.2,9.1],
 E48:[1.00,1.05,1.10,1.15,1.21,1.27,1.33,1.40,1.47,1.54,1.62,1.69,1.78,1.87,1.96,2.05,2.15,2.26,2.37,2.49,2.61,2.74,2.87,3.01,3.16,3.32,3.48,3.65,3.83,4.02,4.22,4.42,4.64,4.87,5.11,5.36,5.62,5.90,6.19,6.49,6.81,7.15,7.50,7.87,8.25,8.66,9.09,9.53],
 E96:[1.00,1.02,1.05,1.07,1.10,1.13,1.15,1.18,1.21,1.24,1.27,1.30,1.33,1.37,1.40,1.43,1.47,1.50,1.54,1.58,1.62,1.65,1.69,1.74,1.78,1.82,1.87,1.91,1.96,2.00,2.05,2.10,2.15,2.21,2.26,2.32,2.37,2.43,2.49,2.55,2.61,2.67,2.74,2.80,2.87,2.94,3.01,3.09,3.16,3.24,3.32,3.40,3.48,3.57,3.65,3.74,3.83,3.92,4.02,4.12,4.22,4.32,4.42,4.53,4.64,4.75,4.87,4.99,5.11,5.23,5.36,5.49,5.62,5.76,5.90,6.04,6.19,6.34,6.49,6.65,6.81,6.98,7.15,7.32,7.50,7.68,7.87,8.06,8.25,8.45,8.66,8.87,9.09,9.31,9.53,9.76],
} as const;
export type ESeries=keyof typeof E_SERIES;
const round=(x:number,d=3)=>{const k=10**d;return Math.round(x*k)/k;};
/** Values of a series around a value, in ohms (or any unit): every mantissa × 10^n. */
function decades(r:number,series:ESeries){const d=Math.floor(Math.log10(r));return [d-1,d,d+1].flatMap(n=>E_SERIES[series].map(m=>round(m*10**n,6)));}
/** The nearest series value at or above r (the safe side for a current-limiting resistor). */
export function eUp(r:number,series:ESeries){return decades(r,series).find(v=>v>=r*0.9999)!;}
/** The nearest series value either way. */
export function eNearest(r:number,series:ESeries){return decades(r,series).reduce((a,b)=>Math.abs(Math.log(b/r))<Math.abs(Math.log(a/r))?b:a);}
/** Standard power ratings, W. */
const POWER=[0.125,0.25,0.5,1,2,3,5,10];
/** A rating with a ×2 margin over the dissipation. */
export const ratedPower=(w:number)=>POWER.find(p=>p>=w*2)??Math.ceil(w*2);

// ── LED resistor ────────────────────────────────────────────────────────────
/** Typical forward voltage by LED colour, V. */
export const LED_VF={red:2.0,yellow:2.1,green:2.2,blue:3.1,white:3.1,ir:1.3} as const;
export function ledResistor(supply:number,vf:number,mA:number,series:ESeries='E12'){
 if(!(supply>vf))throw Error('Supply must exceed the LED voltage');if(!(mA>0))throw Error('Current must be positive');
 const exact=(supply-vf)/(mA/1000),nominal=eUp(exact,series),real=(supply-vf)/nominal*1000,watts=(supply-vf)*real/1000;
 return {exact:round(exact,1),nominal,mA:round(real,2),watts:round(watts,4),rated:ratedPower(watts),bands:resistorToBands(nominal,4)};
}

// ── Voltage divider ─────────────────────────────────────────────────────────
export function divider(vin:number,r1:number,r2:number){
 if(!(r1>0&&r2>0))throw Error('Resistances must be positive');
 const i=vin/(r1+r2);
 return {vout:round(vin*r2/(r1+r2),4),uA:round(i*1e6,2),watts:round(vin*i,5),rout:round(r1*r2/(r1+r2),1)};
}
/** R1/R2 from a series for a wanted output, R2 fixed near `r2` (10 kΩ by default); best ratio wins. */
export function dividerFor(vin:number,vout:number,series:ESeries='E24',r2Hint=10000){
 if(!(vin>vout&&vout>0))throw Error('Output must be between 0 and the input');
 let best={r1:0,r2:0,vout:0,err:Infinity};
 for(const r2 of decades(r2Hint,series).filter(v=>v>=r2Hint/3.2&&v<=r2Hint*3.2))for(const r1 of decades(r2*(vin-vout)/vout,series)){
  const v=vin*r2/(r1+r2),err=Math.abs(v-vout);if(err<best.err-1e-12)best={r1,r2,vout:round(v,4),err};
 }
 return {r1:best.r1,r2:best.r2,vout:best.vout,error:round(best.err/vout*100,2)};
}
/** Highest voltage the ADC reads accurately (ESP32 at 11 dB attenuation ≈ 2.45 V; AVR: its 5 V reference). */
export const adcLimit=(boardVoltage:number)=>boardVoltage===5?5:2.45;

// ── Battery runtime ─────────────────────────────────────────────────────────
export const BATTERIES={'18650':2600,'LiPo 1S':1000,'2×AA':2000,CR2032:220,'2×18650':5200,'3×AA':2000,'9 В':500} as const;
/**
 * Hours on a battery: capacity × regulator efficiency over the average draw (active and sleep shares)
 * plus self-discharge spread over a month (720 h).
 */
export function batteryRuntime(mAh:number,activeMa:number,sleepUa:number,sleepShare:number,efficiency=90,selfPerMonth=3){
 const share=Math.min(100,Math.max(0,sleepShare))/100;
 const avg=activeMa*(1-share)+sleepUa/1000*share,leak=mAh*selfPerMonth/100/720;
 const hours=mAh*efficiency/100/(avg+leak);
 return {avgMa:round(avg,4),hours:round(hours,1),days:round(hours/24,2)};
}

// ── LED strip supply ────────────────────────────────────────────────────────
/** Copper resistivity, Ω·mm²/m. */
const RHO=0.0175;
export const WIRE_MM2=[0.5,0.75,1,1.5,2.5,4,6] as const;
export function stripSupply(volts:number,wPerM:number,meters:number,marginPct=20,wireM=2,wireMm2=0.75,bothEnds=false){
 const p=wPerM*meters,i=p/volts,psu=p*(1+marginPct/100);
 // There and back; fed from both ends, each pair of wires carries half the current.
 const r=RHO*2*wireM/wireMm2,drop=(bothEnds?i/2:i)*r;
 return {watts:round(p,2),amps:round(i,3),psuWatts:Math.ceil(psu),psuAmps:round(psu/volts,2),drop:round(drop,3),dropPct:round(drop/volts*100,1),atStrip:round(volts-drop,2),
  /** Thinnest standard wire that keeps the loss at or under 3 %. */
  wireFor3:WIRE_MM2.find(a=>(bothEnds?i/2:i)*RHO*2*wireM/a<=volts*0.03)??null};
}

// ── Markings ────────────────────────────────────────────────────────────────
export const BAND_COLORS=['black','brown','red','orange','yellow','green','blue','violet','grey','white','gold','silver','pink','none'] as const;
export type BandColor=typeof BAND_COLORS[number];
const DIGIT:Partial<Record<BandColor,number>>={black:0,brown:1,red:2,orange:3,yellow:4,green:5,blue:6,violet:7,grey:8,white:9};
const MULT:Partial<Record<BandColor,number>>={...DIGIT,gold:-1,silver:-2,pink:-3};
const TOL:Partial<Record<BandColor,number>>={brown:1,red:2,orange:0.05,yellow:0.02,green:0.5,blue:0.25,violet:0.1,grey:0.01,gold:5,silver:10,none:20};
const TCR:Partial<Record<BandColor,number>>={black:250,brown:100,red:50,orange:15,yellow:25,green:20,blue:10,violet:5,grey:1};
export const BAND_HEX:Record<BandColor,string>={black:'#000',brown:'#7b3f00',red:'#e03131',orange:'#f76707',yellow:'#fcc419',green:'#2f9e44',blue:'#1971c2',violet:'#7048e8',grey:'#868e96',white:'#f8f9fa',gold:'#c9a227',silver:'#adb5bd',pink:'#f783ac',none:'transparent'};
/** 4, 5 or 6 bands, read from the end with the bands closest to it. */
export function resistorFromBands(bands:BandColor[]){
 if(bands.length<3||bands.length>6)throw Error('3–6 bands');
 const n=bands.length<=4?2:3,digits=bands.slice(0,n).map(c=>DIGIT[c]);
 if(digits.some(d=>d===undefined))throw Error('Not a digit colour');
 const m=MULT[bands[n]];if(m===undefined)throw Error('Not a multiplier colour');
 const tolColor=bands.length===3?'none':bands[n+1],tol=TOL[tolColor];if(tol===undefined)throw Error('Not a tolerance colour');
 const tcr=bands.length===6?TCR[bands[5]]:undefined;if(bands.length===6&&tcr===undefined)throw Error('Not a TCR colour');
 return {ohms:round(Number(digits.join(''))*10**m,6),tolerance:tol,...(tcr!==undefined?{tcr}:{})};
}
/** Colours for a value: 4 bands (2 digits, ±5 %) or 5 bands (3 digits, ±1 %). */
export function resistorToBands(ohms:number,count:4|5=4):BandColor[]{
 const n=count===4?2:3;let e=Math.floor(Math.log10(ohms))-(n-1),mant=Math.round(ohms/10**e);
 if(mant>=10**n){mant=Math.round(mant/10);e++;}
 if(e<-2||e>9)throw Error('Out of range');
 const name=(d:number)=>BAND_COLORS[d];
 const mult:BandColor=e>=0?name(e):e===-1?'gold':'silver';
 return [...String(mant).padStart(n,'0').split('').map(d=>name(Number(d))),mult,count===4?'gold':'brown'];
}
/** EIA-96 multiplier letters. */
const EIA_LETTER:Record<string,number>={Z:0.001,Y:0.01,R:0.01,X:0.1,S:0.1,A:1,B:10,H:10,C:100,D:1000,E:10000,F:100000};
/** SMD resistor code: «103», «1002», «4R7», «R100», EIA-96 «01C». Ohms. */
export function smdResistor(code:string){
 const c=code.trim().toUpperCase();
 if(/^\d{2}[ZYRXSABHCDEF]$/.test(c)){const i=Number(c.slice(0,2));if(i<1||i>96)throw Error('EIA-96 index 01–96');return {ohms:round(E_SERIES.E96[i-1]*100*EIA_LETTER[c[2]],6),system:'EIA-96' as const,tolerance:1};}
 if(/^\d*R\d*$/.test(c)&&c!=='R')return {ohms:Number(c.replace('R','.')),system:'R' as const,tolerance:c.replace('R','').length>=3?1:5};
 if(/^\d{3}$/.test(c))return {ohms:Number(c.slice(0,2))*10**Number(c[2]),system:'3' as const,tolerance:5};
 if(/^\d{4}$/.test(c))return {ohms:Number(c.slice(0,3))*10**Number(c[3]),system:'4' as const,tolerance:1};
 throw Error('Unknown SMD code');
}
const CAP_TOL:Record<string,string>={B:'±0,1 пФ',C:'±0,25 пФ',D:'±0,5 пФ',F:'±1 %',G:'±2 %',J:'±5 %',K:'±10 %',M:'±20 %',Z:'+80/−20 %'};
/** EIA voltage code letter → mantissa: «1H» = 50 V, «2A» = 100 V, «2J» = 630 V. */
const CAP_V:Record<string,number>={A:1.0,B:1.25,C:1.6,D:2.0,E:2.5,F:3.15,G:4.0,H:5.0,J:6.3,K:8.0,V:3.5,W:4.5,Z:9.0};
/** Capacitor marking: «104», «4n7», «100n», «2A104J», «104J 630V», «0.1u». Picofarads plus what else the marking says. */
export function capacitorCode(code:string){
 let c=code.trim().replace(/\s+/g,'').replace(',','.');
 let volts:number|undefined,tolerance:string|undefined;
 const v=/(\d+(?:\.\d+)?)V$/i.exec(c);if(v){volts=Number(v[1]);c=c.slice(0,-v[0].length);}
 const ev=/^(\d)([A-HJKVWZ])(?=\d)/i.exec(c);if(ev){volts=CAP_V[ev[2].toUpperCase()]*10**Number(ev[1]);c=c.slice(2);}
 const t=/^(\d{3})([BCDFGJKMZ])$/i.exec(c);if(t){tolerance=CAP_TOL[t[2].toUpperCase()];c=t[1];}
 let pf:number;
 if(/^\d{3}$/.test(c))pf=Number(c.slice(0,2))*10**Number(c[2]);
 else{const u=/^(\d*)(?:\.(\d+))?([pnuµ])(\d*)$/i.exec(c);if(!u)throw Error('Unknown capacitor code');
  const unit={p:1,n:1e3,u:1e6,µ:1e6}[u[3].toLowerCase() as 'p'|'n'|'u'|'µ'];
  const num=Number((u[1]||'0')+'.'+(u[2]??u[4]??'0'));pf=num*unit;}
 return {pf:round(pf,3),nf:round(pf/1e3,6),uf:round(pf/1e6,9),code:capacitorToCode(pf),...(volts!==undefined?{volts:round(volts,2)}:{}),...(tolerance?{tolerance}:{})};
}
/** Three-digit code for a value in pF (≥ 10 pF), e.g. 100 nF → «104». */
export function capacitorToCode(pf:number){
 if(pf<10)return String(round(pf,1)).replace('.','R');
 const e=Math.floor(Math.log10(pf))-1,m=Math.round(pf/10**e);
 return m>=100?String(Math.round(m/10))+(e+1):String(m)+e;
}

// ── Stepper driver current ──────────────────────────────────────────────────
export const STEPPER_DRIVERS={A4988:{k:8,rsense:0.068,rms:false,max:1},DRV8825:{k:5,rsense:0.1,rms:false,max:1.5},TMC2208:{k:0,rsense:0.11,rms:true,max:1.2},TMC2209:{k:0,rsense:0.11,rms:true,max:1.7}} as const;
export type StepperDriver=keyof typeof STEPPER_DRIVERS;
/**
 * Vref for a motor's rated phase current with a margin (80 % by default).
 * A4988: I = Vref / (8·Rs); DRV8825: I = Vref / (5·Rs) — both peak current.
 * TMC2208/2209: Irms = 0.325 / (Rs + 0.02) · 1/√2 · Vref / 2.5 — RMS current.
 */
export function stepperVref(driver:StepperDriver,motorA:number,marginPct=80,rsense?:number){
 const d=STEPPER_DRIVERS[driver],rs=rsense??d.rsense,amps=motorA*marginPct/100;
 const vref=d.rms?amps*2.5*Math.SQRT2*(rs+0.02)/0.325:amps*d.k*rs;
 return {amps:round(amps,3),vref:round(vref,3),rsense:rs,rms:d.rms,overLimit:amps>d.max,limit:d.max};
}
/** A4988 microstep pins MS1 MS2 MS3 for a divider. */
export const A4988_MICROSTEP:Record<number,[0|1,0|1,0|1]>={1:[0,0,0],2:[1,0,0],4:[0,1,0],8:[1,1,0],16:[1,1,1]};

// ── Battery pack ────────────────────────────────────────────────────────────
export type Cell={mAh:number;maxA:number;chem:'li-ion'|'lifepo4'|'lipo';grams:number};
export const CELLS:Record<string,Cell>={
 '18650 Samsung 35E':{mAh:3450,maxA:8,chem:'li-ion',grams:50},'18650 LG MJ1':{mAh:3500,maxA:10,chem:'li-ion',grams:49},
 '18650 Samsung 30Q':{mAh:3000,maxA:15,chem:'li-ion',grams:48},'18650 Molicel P28A':{mAh:2800,maxA:35,chem:'li-ion',grams:47},
 '21700 Samsung 50E':{mAh:4900,maxA:9.8,chem:'li-ion',grams:69},'21700 Samsung 40T':{mAh:4000,maxA:35,chem:'li-ion',grams:67},
 '21700 Molicel P42A':{mAh:4200,maxA:45,chem:'li-ion',grams:70},'LiPo 5000 мА·год 10C':{mAh:5000,maxA:50,chem:'lipo',grams:105},
 'LiFePO4 18650':{mAh:1500,maxA:4.5,chem:'lifepo4',grams:41},'LiFePO4 32700':{mAh:6000,maxA:18,chem:'lifepo4',grams:143},
};
const CHEM={'li-ion':{nominal:3.6,full:4.2,empty:2.65},lipo:{nominal:3.7,full:4.2,empty:3.3},lifepo4:{nominal:3.2,full:3.65,empty:2.5}};
export function batteryPack(cell:Cell,volts:number,ah:number,loadA:number){
 const c=CHEM[cell.chem],s=Math.max(1,Math.round(volts/c.nominal));
 const byCap=Math.ceil(ah*1000/cell.mAh-1e-9),byCurrent=Math.ceil(loadA/cell.maxA-1e-9),p=Math.max(1,byCap,byCurrent);
 const packAh=p*cell.mAh/1000;
 return {s,p,cells:s*p,limitedBy:byCurrent>byCap?'current' as const:'capacity' as const,
  nominal:round(s*c.nominal,2),full:round(s*c.full,2),empty:round(s*c.empty,2),ah:round(packAh,2),wh:round(packAh*s*c.nominal,1),maxA:round(p*cell.maxA,1),
  grams:s*p*cell.grams,bmsA:Math.ceil(loadA*1.25/5-1e-9)*5,chargerV:round(s*c.full,2),chargerA:round(packAh*0.5,2)};
}

// ── Robots ──────────────────────────────────────────────────────────────────
/** Gear train: each stage is driver → driven teeth. Torque in kgf·cm. */
export function gears(stages:{driver:number;driven:number}[],rpm:number,torque:number,efficiencyPct=95){
 const ratio=stages.reduce((r,s)=>r*s.driven/s.driver,1),eff=(efficiencyPct/100)**stages.length;
 const out=torque*ratio*eff;
 return {ratio:round(ratio,4),rpm:round(rpm/ratio,2),torque:round(out,3),nm:round(out*0.0980665,4),efficiency:round(eff*100,1),reversed:stages.length%2===1,
  undercut:stages.some(s=>s.driver<17||s.driven<17)};
}
/** Holding torque at the shoulder of a horizontal arm, kgf·cm: links act at their middle, the elbow servo at the first link's end, the load at the tip. */
export function armTorque(links:{cm:number;g:number}[],servoG:number,loadG:number,factor=2){
 let x=0,gcm=0;
 links.forEach((l,i)=>{gcm+=l.g*(x+l.cm/2);x+=l.cm;if(i<links.length-1)gcm+=servoG*x;});
 gcm+=loadG*x;
 return {torque:round(gcm/1000,3),withFactor:round(gcm/1000*factor,3)};
}
/** Linear speed of a wheel: v = π·D·n / 60. */
export function wheelSpeed(diameterMm:number,rpm:number){const v=Math.PI*diameterMm/1000*rpm/60;return {ms:round(v,3),kmh:round(v*3.6,2)};}
/** Hobby servo catalogue: stall torque at 4.8 V / 6 V (kgf·cm), weight (g). */
export const SERVOS={SG90:{t48:1.8,t6:null,g:9},MG90S:{t48:1.8,t6:2.2,g:13.4},MG996R:{t48:9.4,t6:11,g:55},MG995:{t48:8.5,t6:10,g:55}} as const;

// ── Linear regulator ────────────────────────────────────────────────────────
/** Package thermal resistance junction → air, °C/W (small copper area). */
export const PACKAGES={'SOT-223':90,'TO-220':50,'TO-92':200,'SOT-23':250,'DPAK':80} as const;
export function regulatorHeat(vin:number,vout:number,mA:number,thetaJA=90,ambient=25,maxMa=1000){
 const w=Math.max(0,vin-vout)*mA/1000,t=ambient+w*thetaJA;
 return {watts:round(w,3),celsius:round(t,1),hot:t>=125,overCurrent:mA>maxMa,dropout:vin-vout<1.1,
  /** Current at which the junction reaches 125 °C. */
  maxMaForHeat:vin>vout?Math.floor((125-ambient)/thetaJA/(vin-vout)*1000):Infinity};
}
