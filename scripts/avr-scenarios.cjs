// Runs the test scenarios of every Uno example on its compiled firmware in the avr8js emulator
// (ATmega328P at 16 MHz) and compares the pins with what the FBD simulator expects.
// Usage: node scripts/avr-scenarios.cjs   (after `npm run test:core` and the PlatformIO builds of
// build/hardware-smoke/uno-example-*). Exits 1 if any checked step fails.
//
// What is observable on hardware: digital outputs (pin level) and PWM outputs (OCR register of the
// pin's timer, or 0/255 when analogWrite falls back to digitalWrite). Scenario steps that check an
// internal block or a variable are counted as «not observable». Scenarios that drive inputs the
// emulator has no model for (sensors, I²C, encoder, keypad, HC-SR04) are skipped, as are scenarios
// longer than MAX_MS of virtual time. Firmware timing comes from Timer0 (millis() steps 1.024 ms),
// so a failing check is re-tried for up to TOLERANCE_MS: outputs may change a little later than in
// the simulator, never earlier.
const fs=require('fs'),path=require('path');
const avr=require(process.env.AVR8JS||'avr8js');
const {examples}=require('../build/core-check/examples');

const F_CPU=16e6, CYCLES_PER_MS=F_CPU/1000, BOOT_MS=50, SETTLE_MS=1, TOLERANCE_MS=20, MAX_MS=60000;
// ATmega328P (Uno/Nano): D0–D7 = PORTD, D8–D13 = PORTB, A0–A5 (14–19) = PORTC, ADC0–5.
const portOf=pin=>pin<8?['D',pin]:pin<14?['B',pin-8]:['C',pin-14];
// analogWrite on the Uno: timer control register, COM bit, OCR register (data-space addresses).
const PWM={3:[0xB0,5,0xB4],5:[0x44,5,0x48],6:[0x44,7,0x47],9:[0x80,7,0x88],10:[0x80,5,0x8A],11:[0xB0,7,0xB3]};

function loadHex(file){
 const flash=new Uint8Array(0x8000);
 for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){
  if(!line.startsWith(':'))continue;
  const n=parseInt(line.slice(1,3),16),addr=parseInt(line.slice(3,7),16),type=parseInt(line.slice(7,9),16);
  if(type===0)for(let i=0;i<n;i++)flash[addr+i]=parseInt(line.slice(9+2*i,11+2*i),16);
 }
 return new Uint16Array(flash.buffer);
}

class Uno{
 constructor(hex){
  this.cpu=new avr.CPU(loadHex(hex));
  this.timers=[avr.timer0Config,avr.timer1Config,avr.timer2Config].map(c=>new avr.AVRTimer(this.cpu,c));
  this.ports={B:new avr.AVRIOPort(this.cpu,avr.portBConfig),C:new avr.AVRIOPort(this.cpu,avr.portCConfig),D:new avr.AVRIOPort(this.cpu,avr.portDConfig)};
  this.adc=new avr.AVRADC(this.cpu,avr.adcConfig);
 }
 run(ms){const end=this.cpu.cycles+Math.round(ms*CYCLES_PER_MS);while(this.cpu.cycles<end){avr.avrInstruction(this.cpu);this.cpu.tick();}}
 setDigital(pin,high){const [p,i]=portOf(pin);this.ports[p].setPin(i,high);}
 /** Scenario ADC values are on the IDE's 0–4095 scale; the Uno reads 10 bits of 5 V. */
 setAnalog(pin,value){this.adc.channelValues[pin-14]=Math.max(0,Math.min(4095,value))/4095*5;}
 digital(pin){const [p,i]=portOf(pin);return this.ports[p].pinState(i)===avr.PinState.High;}
 pwm(pin){const r=PWM[pin];if(!r)return this.digital(pin)?255:0;const d=this.cpu.data;return d[r[0]]&1<<r[1]?d[r[2]]:this.digital(pin)?255:0;}
}

/** How a scenario reaches a block on real pins, or why it cannot. */
function driver(b){
 if(b.kind==='input')return {set:(u,v)=>u.setDigital(b.pin,Boolean(v))};
 if(b.kind==='adc')return {set:(u,v)=>u.setAnalog(b.pin,Number(v))};
 if(b.kind==='pir')return {set:(u,v)=>u.setDigital(b.pins.out,Boolean(v))};
 return null;
}
function probe(b){
 if(b.kind==='output')return u=>u.digital(b.pin);
 if(b.kind==='pwm')return u=>u.pwm(b.pin);
 return null;
}
const scenarioTime=s=>s.steps.reduce((t,x)=>t+(x.op==='wait'?x.ms:0),0);
const matches=(got,t)=>t.value!==undefined?(typeof t.value==='boolean'?got===t.value:Math.abs(Number(got)-t.value)<=1):(t.min===undefined||got>=t.min-1)&&(t.max===undefined||got<=t.max+1);

let failed=0,checked=0,passedScenarios=0,skipped=[];
for(const e of examples.filter(x=>x.board==='uno')){
 const hex=path.join('build','hardware-smoke','uno-example-'+e.id,'.pio','build','target','firmware.hex');
 if(!fs.existsSync(hex)){console.log('✗ '+e.id+': no firmware.hex (build the smoke projects first)');failed++;continue;}
 const blocks=new Map(e.project.blocks.map(b=>[b.id,b]));
 for(const s of e.project.scenarios){
  const label=e.id+' / '+s.name;
  const missing=s.steps.find(t=>t.op==='set'&&!driver(blocks.get(t.block)));
  if(missing){skipped.push(label+' (input '+blocks.get(missing.block).kind+' has no emulator model)');continue;}
  if(scenarioTime(s)>MAX_MS){skipped.push(label+' (longer than '+MAX_MS/1000+' s)');continue;}
  const u=new Uno(hex);u.run(BOOT_MS);
  let ok=true,observed=0;const notes=[];
  s.steps.forEach((t,i)=>{
   if(!ok)return;
   if(t.op==='set'){driver(blocks.get(t.block)).set(u,t.value);u.run(SETTLE_MS);}
   else if(t.op==='wait')u.run(t.ms);
   else{
    const b=t.block!==undefined?blocks.get(t.block):null,read=b&&probe(b);
    if(!read)return;
    observed++;checked++;
    let got=read(u),extra=0;
    while(!matches(got,t)&&extra<TOLERANCE_MS){u.run(1);extra++;got=read(u);}
    if(!matches(got,t)){ok=false;notes.push('step '+(i+1)+': '+t.block+' = '+got+', expected '+(t.value!==undefined?t.value:t.min+'…'+t.max));}
    else if(extra)notes.push('step '+(i+1)+' +'+extra+' ms');
   }
  });
  if(!observed){skipped.push(label+' (checks only internal blocks or variables)');continue;}
  if(ok){passedScenarios++;console.log('✓ '+label+' — '+observed+' pin checks'+(notes.length?' ('+notes.join(', ')+')':''));}
  else{failed++;console.log('✗ '+label+': '+notes.join('; '));}
 }
}
console.log('\n'+passedScenarios+' scenarios passed on the emulated ATmega328P, '+checked+' pin checks, '+failed+' failed');
if(skipped.length)console.log('Skipped:\n  '+skipped.join('\n  '));
process.exit(failed?1:0);
