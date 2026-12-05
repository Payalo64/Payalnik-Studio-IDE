// End-to-end check of the UART link between boards without hardware: generates a sender (A) and a
// receiver (B) firmware, compiles both with g++ against a fake core (scripts/host/link-host.cpp)
// with A's TX wired to B's RX and back, and checks what arrives. Run after `npm run test:core`.
const {execFileSync}=require('child_process'),fs=require('fs'),path=require('path'),os=require('os');
const {generate}=require('../build/core-check/core');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'payalnik-link-'));
const B=(id,kind,o={})=>({id,kind,pin:0,value:false,x:0,y:0,...o});
const link=(tx,rx)=>({transport:'uart',network:7,uart:{tx,rx,baud:9600}});
// A: button on GPIO 2 (toggles every 100 ms) → BOOL→NUM → channel 3; receives channel 9 back.
const a={version:1,link:link(4,6),blocks:[B('btn','input',{pin:2}),B('num','boolToNumber'),B('send','linkSend',{number:3,interval:200}),B('back','linkRecv',{number:9})],
 wires:[{source:'btn',target:'num',port:'a'},{source:'num',target:'send',port:'a'}]};
// B: receives channel 3, answers value × 10 on channel 9, and reports whether A is alive (timeout 300 ms).
const b={version:1,link:link(6,4),blocks:[B('r','linkRecv',{number:3}),B('alive','linkAlive',{number:3,interval:300}),B('k','number',{number:10}),B('m','multiply'),B('send','linkSend',{number:9,interval:500})],
 wires:[{source:'r',target:'m',port:'a'},{source:'k',target:'m',port:'b'},{source:'m',target:'send',port:'a'}]};
const sketch=(p,probe)=>generate(p,{loop:[probe]}).replace('#include <Arduino.h>','').replace(/#include <SoftwareSerial\.h>/,'');
fs.writeFileSync(path.join(dir,'a.cpp'),sketch(a,'  ::probe_a(v_back);'));
fs.writeFileSync(path.join(dir,'b.cpp'),sketch(b,'  ::probe_b(v_r, v_alive);'));
const exe=path.join(dir,'host');
execFileSync('g++',['-std=gnu++17','-w','-DSKETCH_A="'+path.join(dir,'a.cpp')+'"','-DSKETCH_B="'+path.join(dir,'b.cpp')+'"','-DOUT_DIR="'+dir+'"','-o',exe,path.join(__dirname,'host','link-host.cpp')],{stdio:'inherit'});
execFileSync(exe,{stdio:'inherit'});
const rows=fs.readFileSync(path.join(dir,'link.txt'),'utf8').trim().split('\n').map(l=>l.split(' '));
const at=(who,t)=>rows.find(r=>r[0]===who&&Number(r[1])===t)?.slice(2).map(Number);
const fail=[];const check=(ok,what)=>{if(!ok)fail.push(what);};
// The button is 1 during odd 100 ms periods; B sees each change within a few ms (9600 baud is instant here).
check(at('B',150)[0]===1&&at('B',250)[0]===0&&at('B',350)[0]===1,'B follows the button A sends on channel 3');
check(!rows.some(r=>r[0]==='B'&&Number(r[2])===7),'a frame with a bad CRC and a frame of another network are ignored');
// A's last frame is the change at 1100 ms (it goes silent at 1200 ms): alive until 1100 + 300.
check(at('B',100)[1]===1&&at('B',1350)[1]===1&&at('B',1400)[1]===0&&at('B',1950)[1]===0,'channel 3 stays alive for 300 ms after A\'s last frame');
check(at('B',1950)[0]===at('B',1150)[0],'B keeps the last value after the link is lost');
check(at('A',150)[0]===10&&at('A',250)[0]===0,'A receives B\'s answer (value × 10) on channel 9');
check(at('A',0)[0]===0,'a channel reads 0 before its first frame');
if(fail.length){console.error('Link host check FAILED:\n  '+fail.join('\n  '));console.error(rows.slice(0,60).map(r=>r.join(' ')).join('\n'));process.exit(1);}
console.log('Link host check: '+rows.length+' samples, all checks passed');
