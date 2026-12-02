// Runs the scenarios of every Uno example on its compiled firmware.hex in the avr8js emulator
// (src/avrEmulator.ts, the same runner as the device panel) and fails on any pin mismatch.
// Usage: node scripts/avr-scenarios.cjs — after `npm run test:core` and the PlatformIO builds of
// build/hardware-smoke/uno-example-*.
const fs=require('fs'),path=require('path');
const {examples}=require('../build/core-check/examples');
const {runScenarioOnAvr,AVR_MAX_MS}=require('../build/core-check/avrEmulator');

let failed=0,checks=0,passed=0;const skipped=[];
for(const e of examples.filter(x=>x.board==='uno')){
 const hex=path.join('build','hardware-smoke','uno-example-'+e.id,'.pio','build','target','firmware.hex');
 if(!fs.existsSync(hex)){console.log('✗ '+e.id+': no firmware.hex (build the smoke projects first)');failed++;continue;}
 const text=fs.readFileSync(hex,'utf8');
 for(const s of e.project.scenarios){
  const r=runScenarioOnAvr(e.project,s,text),label=e.id+' / '+s.name;
  checks+=r.checks;
  if(r.status==='skipped')skipped.push(label+' ('+r.notes.join('; ')+')');
  else if(r.status==='passed'){passed++;console.log('✓ '+label+' — '+r.checks+' pin checks'+(r.notes.length?' ('+r.notes.join(', ')+')':''));}
  else{failed++;console.log('✗ '+label+': '+r.notes.join('; '));}
 }
}
console.log('\n'+passed+' scenarios passed on the emulated ATmega328P, '+checks+' pin checks, '+failed+' failed (scenarios up to '+AVR_MAX_MS/1000+' s)');
if(skipped.length)console.log('Skipped:\n  '+skipped.join('\n  '));
process.exit(failed?1:0);
