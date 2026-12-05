// End-to-end check of Modbus RTU without hardware: a generated master (A) and slave (B) compiled with
// g++ against a fake core (scripts/host/modbus-host.cpp), wired TX↔RX, then raw requests to B.
// Run after `npm run test:core`.
const {execFileSync}=require('child_process'),fs=require('fs'),path=require('path'),os=require('os');
const {generate}=require('../build/core-check/core');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'payalnik-modbus-'));
const B=(id,kind,o={})=>({id,kind,pin:0,value:false,x:0,y:0,...o});
const uart=(tx,rx)=>({tx,rx,baud:19200,format:'8N1'});
// A (master): reads B's input register t and discrete st; writes btn + 3.25 into B's f32 holding sp and
// btn into B's coil led; polls a register B lacks (exception) and an absent slave (timeout).
const master={version:1,modbus:{mode:'master',uart:uart(4,6),de:8,period:100,timeout:50,points:[
 {id:'t',table:'input',address:0,slave:5,type:'s16',scale:10},{id:'st',table:'discrete',address:7,slave:5},
 {id:'sp',table:'holding',address:10,slave:5,type:'f32'},{id:'led',table:'coil',address:3,slave:5},
 {id:'bad',table:'holding',address:99,slave:5,type:'u16',scale:1},{id:'absent',table:'holding',address:0,slave:9,type:'u16',scale:1}]},
 blocks:[B('btn','input',{pin:2}),B('num','boolToNumber'),B('k','number',{number:3.25}),B('add','add'),
  B('w_sp','mbWrite',{device:'sp'}),B('w_led','mbWrite',{device:'led'}),B('r_t','mbRead',{device:'t'}),B('r_st','mbRead',{device:'st'}),
  B('ok_t','mbOk',{device:'t'}),B('ok_bad','mbOk',{device:'bad'}),B('ok_absent','mbOk',{device:'absent'})],
 wires:[{source:'btn',target:'num',port:'a'},{source:'num',target:'add',port:'a'},{source:'k',target:'add',port:'b'},{source:'add',target:'w_sp',port:'a'},{source:'num',target:'w_led',port:'a'}]};
// B (slave 5): input t = -12.3 (s16 ×10), discrete st = button; reads holding sp (f32) and coil led.
const slave={version:1,modbus:{mode:'slave',uart:uart(6,4),address:5,points:[
 {id:'t',table:'input',address:0,type:'s16',scale:10},{id:'st',table:'discrete',address:7},{id:'sp',table:'holding',address:10,type:'f32'},{id:'led',table:'coil',address:3}]},
 blocks:[B('k','number',{number:-12.3}),B('w_t','mbWrite',{device:'t'}),B('btn','input',{pin:2}),B('num','boolToNumber'),B('w_st','mbWrite',{device:'st'}),
  B('r_sp','mbRead',{device:'sp'}),B('r_led','mbRead',{device:'led'}),B('ok','mbOk',{interval:500})],
 wires:[{source:'k',target:'w_t',port:'a'},{source:'btn',target:'num',port:'a'},{source:'num',target:'w_st',port:'a'}]};
const sketch=(p,probe)=>generate(p,{loop:[probe]}).replace('#include <Arduino.h>','').replace(/#include <SoftwareSerial\.h>/,'');
fs.writeFileSync(path.join(dir,'a.cpp'),sketch(master,'  ::probe_a(v_r_t, v_r_st, v_ok_t, v_ok_bad, v_ok_absent);'));
fs.writeFileSync(path.join(dir,'b.cpp'),sketch(slave,'  ::probe_b(v_r_sp, v_r_led, v_ok);'));
const exe=path.join(dir,'host');
execFileSync('g++',['-std=gnu++17','-w','-DDE_PIN=8','-DDE_TX=4','-DSKETCH_A="'+path.join(dir,'a.cpp')+'"','-DSKETCH_B="'+path.join(dir,'b.cpp')+'"','-DOUT_DIR="'+dir+'"','-o',exe,path.join(__dirname,'host','modbus-host.cpp')],{stdio:'inherit'});
execFileSync(exe,{stdio:'inherit'});
const lines=fs.readFileSync(path.join(dir,'modbus.txt'),'utf8').trim().split('\n');
const rows=lines.map(l=>l.split(' '));
const at=(who,t)=>rows.find(r=>r[0]===who&&Number(r[1])===t)?.slice(2).map(Number);
const reply=name=>(rows.find(r=>r[0]==='R'&&r[1]===name)??[]).slice(2).join(' ');
const fail=[];const check=(ok,what)=>{if(!ok)fail.push(what);};
const near=(a,b)=>Math.abs(a-b)<1e-4;
check(near(at('A',1000)[0],-12.3)&&at('A',1000)[2]===1,'master reads the slave\'s s16 input register (×10) and reports it OK');
// The button is 1 during odd 200 ms periods (1400–1599 ms); a 100 ms poll cycle sees it within one cycle and a bit.
check(at('A',1350)[1]===0&&at('A',1550)[1]===1,'master reads the slave\'s discrete input');
check(near(at('B',1350)[0],3.25)&&near(at('B',1550)[0],4.25),'master writes f32 holding registers on change (function 16)');
check(at('B',1350)[1]===0&&at('B',1550)[1]===1,'master writes the coil on change (function 05)');
check(at('A',1000)[3]===0&&at('A',1000)[4]===0,'an exception answer and a silent slave both read as not OK');
check(at('B',2950)[2]===1&&at('B',3400)[2]===1&&at('B',3550)[2]===0,'slave «Modbus OK» drops 500 ms after the master stops');
check(reply('illegal-function').startsWith('05 AB 01'),'unknown function → exception 01');
check(reply('illegal-address').startsWith('05 83 02'),'unknown address → exception 02');
check(reply('other-slave')===''&&reply('broken-crc')===''&&reply('broadcast-write')==='','no reply to another slave id, a broken CRC or a broadcast');
check(reply('read-input').startsWith('05 04 02 FF 85'),'function 04 returns -123 for -12.3 ×10');
check(reply('read-after-broadcast').startsWith('05 03 04 41 20'),'a broadcast write is applied');
check(reply('write-coils').startsWith('05 0F 00 03 00 01')&&reply('read-coil').startsWith('05 01 01 01'),'function 15 writes coils, function 01 reads them back');
check(/^05 02 01 0[01]/.test(reply('read-discrete')),'function 02 reads discrete inputs');
check(reply('bad-count').startsWith('05 83 03'),'a register count over 125 → exception 03');
check(rows.find(r=>r[0]==='DE')[1]==='0','the master drives DE high while it transmits');
// Every reply carries a valid CRC.
const crc=b=>{let c=0xFFFF;for(const x of b){c^=x;for(let i=0;i<8;i++)c=c&1?(c>>>1)^0xA001:c>>>1;}return c;};
for(const r of rows.filter(r=>r[0]==='R'&&r.length>2)){const b=r.slice(2).map(x=>parseInt(x,16));check(crc(b.slice(0,-2))===(b.at(-2)|b.at(-1)<<8),'reply '+r[1]+' has a valid CRC');}
if(fail.length){console.error('Modbus host check FAILED:\n  '+fail.join('\n  '));console.error(lines.filter(l=>!/^[AB] /.test(l)||/ (1000|1350|1550|3400|3550) /.test(l)).join('\n'));process.exit(1);}
console.log('Modbus host check: master/slave exchange, exceptions, broadcast and CRC all passed');
