// End-to-end check of live debugging without a board: generates a debug firmware, compiles it
// with g++ against a fake core (scripts/host/debug-host.cpp), replays HELLO/STREAM/FORCE/RELEASE
// frames and decodes the board's answers with src/debugProtocol.ts. Run after `npm run test:core`.
const {execFileSync}=require('child_process'),fs=require('fs'),path=require('path'),os=require('os');
const {generate}=require('../build/core-check/core');
const P=require('../build/core-check/debugProtocol');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'payalnik-debug-'));
const B=(id,kind,o={})=>({id,kind,pin:0,value:false,x:0,y:0,...o});
const p={version:1,blocks:[B('btn','input',{pin:2}),B('ton','timer',{interval:300}),B('relay','output',{pin:9}),B('k','number',{number:2.5}),B('a','adc',{pin:14}),B('m','multiply'),B('lamp','pwm',{pin:10})],
 wires:[{source:'btn',target:'ton',port:'a'},{source:'ton',target:'relay',port:'a'},{source:'a',target:'m',port:'a'},{source:'k',target:'m',port:'b'},{source:'m',target:'lamp',port:'a'}]};
const layout=P.debugLayout(p),idx=id=>layout.findIndex(x=>x.id===id);
fs.writeFileSync(path.join(dir,'main.cpp'),generate(p,{debug:true}).replace('#include <Arduino.h>',''));
const sched=[[10,P.helloFrame()],[20,P.streamFrame(50)],[600,P.forceFrame(idx('relay'),0)],[650,P.forceFrame(idx('k'),10)],[800,P.releaseFrame('all')],[900,P.streamFrame(0)]];
fs.writeFileSync(path.join(dir,'sched.h'),'static const struct {uint32_t t; uint8_t n; uint8_t b[16];} SCHED[]={'+sched.map(([t,f])=>'{'+t+','+f.length+',{'+Array.from(f).join(',')+'}}').join(',')+'};\n');
const exe=path.join(dir,'host');
execFileSync('g++',['-std=gnu++17','-w','-DMAIN_CPP="'+path.join(dir,'main.cpp')+'"','-DSCHED_H="'+path.join(dir,'sched.h')+'"','-DOUT_DIR="'+dir+'"','-o',exe,path.join(__dirname,'host','debug-host.cpp')],{stdio:'inherit'});
execFileSync(exe,{stdio:'inherit'});
const parser=new P.FrameParser(),asm=new P.SnapshotAssembler(layout.length);
const msgs=parser.push(fs.readFileSync(path.join(dir,'out.bin')));
const snaps=msgs.filter(m=>m.type==='snapshot').map(m=>asm.add(m)).filter(Boolean);
const at=t=>snaps.find(s=>s.millis===t).values;
const fail=[];const check=(ok,what)=>{if(!ok)fail.push(what);};
const info=msgs.find(m=>m.type==='info');
check(info&&info.signature===P.projectSignature(p)&&info.count===layout.length,'INFO carries the project signature and value count');
check(parser.crcErrors===0,'no CRC errors');
check(snaps.length>=17&&snaps.every((s,i)=>i===0||s.millis-snaps[i-1].millis===50),'a snapshot every 50 ms');
check(at(350)[idx('relay')]===0&&at(400)[idx('relay')]===1,'TON 300 ms switches the relay between 350 and 400 ms');
check(at(650)[idx('relay')]===0&&at(700)[idx('m')]===5120,'forced relay and forced constant (2.5 → 10) propagate');
check(at(850)[idx('relay')]===1&&at(850)[idx('m')]===1280,'release restores computed values');
check(JSON.stringify(msgs.filter(m=>m.type==='ack').map(m=>[m.index,m.forced]))===JSON.stringify([[idx('relay'),true],[idx('k'),true],[65535,false]]),'force/release acknowledgements');
const levels=fs.readFileSync(path.join(dir,'levels.txt'),'utf8').trim().split('\n').map(l=>l.split(' ').map(Number));
check(levels.find(l=>l[0]===700)[1]===0&&levels.find(l=>l[0]===500)[1]===1,'forcing the output block drives the real pin');
check(!snaps.some(s=>s.millis>950),'STREAM 0 stops snapshots');
if(fail.length){console.error('Live debugging host check FAILED:\n  '+fail.join('\n  '));process.exit(1);}
console.log('Live debugging host check: '+snaps.length+' snapshots, '+msgs.length+' frames, all checks passed');
