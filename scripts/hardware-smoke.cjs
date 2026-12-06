const fs=require('node:fs'),path=require('node:path');
const {generate,ports,inputType,outputType}=require('../build/core-check/core');
const {boards,validateBoard,digitalPins,LIMITED_PERIPHERALS}=require('../build/core-check/boards');
const {extraBlocks}=require('../build/core-check/extraBlocks');
const {signalBlocks}=require('../build/core-check/signalBlocks');
const {statefulBlocks}=require('../build/core-check/statefulBlocks');
const {sensors}=require('../build/core-check/sensors');
const {autoPins,peripherals}=require('../build/core-check/peripherals');
const {sensorDependencies,addLibDeps}=require('./sensor-deps.cjs');
const {inoSketch}=require('../build/core-check/inoExport');
const {BLE_BOARDS}=require('../build/core-check/ble');
const {exampleModule}=require('../build/core-check/customModules');
const {testerSketch,testerSupported}=require('../build/core-check/boardTester');
const id=process.argv[2];
if(!Object.hasOwn(boards,id))throw Error('Unknown board');
const board=boards[id],used=new Set();
function pick(candidates){const pin=candidates.find(p=>!used.has(p)&&!board.caution.includes(p))??candidates.find(p=>!used.has(p));if(pin===undefined)throw Error('No free pin');used.add(pin);return pin;}
// Boards without ADC (ESP-01) feed numeric inputs from a NUMBER block instead.
const adc=board.adc.length?pick([...board.adc.filter(p=>board.inputOnly.includes(p)),...board.adc]):null,pwm=pick(board.pwm),input=pick(digitalPins(board).filter(p=>!board.inputOnly.includes(p))),out=pick(digitalPins(board).filter(p=>!board.inputOnly.includes(p)));
// Boards without room for libraries (ATtiny85) or without a PlatformIO platform (LGT8F328P) build
// the library-free projects only; ATtiny85 also gets the FBD blocks in small chunks (8 KB flash).
const restricted=board.limited===true||board.cliOnly===true;
const allKinds=['not','and','or','xor','add','subtract','multiply','greater','timer','counter',...Object.keys(extraBlocks),...Object.keys(statefulBlocks),...Object.keys(signalBlocks),'pid','counterUD'];
const chunks=board.limited?Array.from({length:Math.ceil(allKinds.length/10)},(_,i)=>allKinds.slice(10*i,10*i+10)):[allKinds];
function mainProject(kinds,first){
 const blocks=[],wires=[];
 const add=(id,kind,extra={})=>blocks.push({id,kind,pin:0,value:false,number:2,interval:100,x:0,y:0,...extra});
 add('dig','input',{pin:input});if(adc===null)add('adc','number',{number:512});else add('adc','adc',{pin:adc});add('truth','constant',{value:true});add('num','number');
 // ATtiny85 has no serial UI; the dashboard inputs become constants there.
 if(board.limited){add('switchui','constant',{value:false});add('sliderui','number',{number:50});}else{add('switchui','uiBool');add('sliderui','uiNumber');}
 for(const kind of kinds){const bid='b_'+kind;add(bid,kind);for(const port of ports(kind))wires.push({source:inputType(kind)==='bool'?(port==='a'?'dig':'truth'):(port==='a'?'adc':'num'),target:bid,port});}
 add('digitalout','output',{pin:out});wires.push({source:kinds.includes('toggle')?'b_toggle':'dig',target:'digitalout',port:'a'});
 add('pwmout','pwm',{pin:pwm});wires.push({source:kinds.includes('adcToPwm')?'b_adcToPwm':'adc',target:'pwmout',port:'a'});
 // Project variables of every type, read and written (int32 conversion, lround, snapshots).
 const variables=first?[{name:'flag',type:'bool',initial:false},{name:'total',type:'int',initial:-1},{name:'level',type:'real',initial:0.5}]:[];
 if(first){
  add('vflag','getBool',{variable:'flag'});add('vtotal','getNumber',{variable:'total'});add('vlevel','getNumber',{variable:'level'});
  add('wflag','setBool',{variable:'flag'});wires.push({source:'dig',target:'wflag',port:'a'});
  add('wtotal','setNumber',{variable:'total'});wires.push({source:'adc',target:'wtotal',port:'a'});
  add('wlevel','setNumber',{variable:'level'});wires.push({source:'num',target:'wlevel',port:'a'});
 }
 const project={version:1,blocks,wires,variables};validateBoard(project,id);
 return project;
}
const targets=Object.fromEntries(fs.readFileSync(path.join(__dirname,'..','src-tauri','firmware','boards.txt'),'utf8').split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#')).map(l=>l.split('|').map(x=>x.trim())).map(([bid,family,platform,target,fqbn])=>[bid,{family,platform,target,fqbn}]));
const cliOnly=targets[id]?.platform==='-';
if(!targets[id]||(cliOnly?board.cliOnly!==true:targets[id].target!==board.target)||targets[id].family!==board.platform)throw Error('boards.txt and src/boards.ts disagree for '+id);
const sink=list=>list.filter(b=>outputType(b.kind)!==null).map(b=>'(double)v_'+b.id).join(' + ');
// Every project is written as a PlatformIO project (unless the board has no PlatformIO platform)
// and as an Arduino CLI sketch for the Arduino CLI smoke job, laid out like the desktop app does it:
// an empty sketch.ino plus the code in studio_main.cpp (no .ino prototype generation).
function write(name,code,count){
 const dir=path.join('build','hardware-smoke',name);
 fs.mkdirSync(path.join(dir,'sketch'),{recursive:true});
 fs.writeFileSync(path.join(dir,'sketch','sketch.ino'),'// Payalnik Studio: firmware is in studio_main.cpp\n');
 fs.writeFileSync(path.join(dir,'sketch','studio_main.cpp'),code);
 // The «Експорт INO» file: one .ino with forward declarations (see src/inoExport.ts).
 fs.mkdirSync(path.join(dir,'ino'),{recursive:true});
 fs.writeFileSync(path.join(dir,'ino','ino.ino'),inoSketch(code));
 fs.writeFileSync(path.join(dir,'libs.txt'),sensorDependencies(code,[board.platform,board.target]).length+'\n');
 if(!cliOnly){
  fs.mkdirSync(path.join(dir,'src'),{recursive:true});
  fs.writeFileSync(path.join(dir,'src','main.cpp'),code);
  const ini=`[env:target]\nplatform = ${targets[id].platform}\nboard = ${targets[id].target}\nframework = arduino\n`;
  fs.writeFileSync(path.join(dir,'platformio.ini'),addLibDeps(ini,sensorDependencies(code,[board.platform,board.target])));
 }
 fs.writeFileSync(path.join(dir,'fqbn.txt'),targets[id].fqbn+'\n');
 console.log(name,count+' FBD blocks',dir);
}
// The board tester (Обладнання → Тестер плати) is a stand-alone sketch: it must build on every board with a serial port.
if(testerSupported(id))write(id+'-tester',testerSketch(id),0);
// Live-debugging runtime on top of the full block set (not on ATtiny85 or the 1 KB-RAM ATmega168).
if(!board.limited&&id!=='nanoatmega168'){
 const project=mainProject(chunks[0],true);
 write(id+'-debug',generate(project,{debug:true,uiInputs:{switchui:'false',sliderui:'50.0'}}),project.blocks.length);
}
chunks.forEach((kinds,i)=>{
 const project=mainProject(kinds,i===0);
 write(id+(i?'-blocks'+(i+1):''),generate(project,{uiInputs:board.limited?{}:{switchui:'false',sliderui:'50.0'},globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = '+sink(project.blocks)+';']}),project.blocks.length);
});
// Sensor blocks need output-capable GPIO, so they get their own project with fresh pins.
if(!restricted){
used.clear();
const sensorPin=()=>pick(digitalPins(board).filter(p=>!board.inputOnly.includes(p)));
const dht22=sensorPin(),ds18b20=sensorPin(),dht11=sensorPin();
const sensorBlocks=[];
const addSensor=(bid,kind,pin)=>sensorBlocks.push({id:bid,kind,pin,value:false,interval:sensors[kind].minInterval,x:0,y:0});
addSensor('t22','dht22Temp',dht22);addSensor('h22','dht22Humidity',dht22);addSensor('ds','ds18b20Temp',ds18b20);addSensor('t11','dht11Temp',dht11);addSensor('h11','dht11Humidity',dht11);
// «ДАТЧИК OK» reads the validity flags of the DHT and DS18B20 blocks.
sensorBlocks.push({id:'ok22',kind:'sensorOk',device:'t22',pin:0,value:false,x:0,y:0},{id:'okds',kind:'sensorOk',device:'ds',pin:0,value:false,x:0,y:0});
const sensorProject={version:1,blocks:sensorBlocks,wires:[]};validateBoard(sensorProject,id);
const sensorCode=generate(sensorProject,{globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = '+sink(sensorBlocks)+';']});
if(sensorDependencies(sensorCode,[board.platform,board.target]).length!==4)throw Error('Sensor smoke project must resolve DHT and DallasTemperature libraries');
write(id+'-sensors',sensorCode,sensorBlocks.length);
}
// Peripherals (buzzer, HC-SR04, KY-040, STEP/DIR, PIR, HX711, ULN2003, 74HC595, DFPlayer) with fresh pins. What
// does not fit goes into further projects (-peripherals2, -peripherals3, …) so every kind is compiled
// on every board that can host it at all; kinds that need more pins than the board has are reported.
let pending=['buzzer','hcsr04','encoder','stepper','pir','hx711','uln2003','hc595','dfplayer','keypad','hc165','joystick'];
const tooBig=[];
for(let round=1;pending.length;round++){
 const periphBlocks=[],periphWires=[],periphUsed=new Set(),skipped=[];
 periphBlocks.push({id:'go',kind:'constant',pin:0,value:true,x:0,y:0},{id:'target',kind:'number',pin:0,value:false,number:200,x:0,y:0});
 for(const kind of pending){
  const pins=autoPins(kind,{gpio:digitalPins(board),inputOnly:board.inputOnly,caution:board.caution,adc:board.adc},periphUsed);
  if(Object.keys(pins).length!==peripherals[kind].roles.length){skipped.push(kind);continue;}
  Object.values(pins).forEach(p=>periphUsed.add(p));
  const prm=peripherals[kind].param;
  periphBlocks.push({id:'p_'+kind,kind,pin:0,value:false,pins,x:0,y:0,...(prm?{[prm.field]:prm.default}:{})});
  for(const port of ports(kind))periphWires.push({source:inputType(kind)==='bool'?'go':'target',target:'p_'+kind,port});
 }
 if(periphBlocks.length===2){tooBig.push(...skipped);break;}
 const periphProject={version:1,blocks:periphBlocks,wires:periphWires};validateBoard(periphProject,id);
 write(id+'-peripherals'+(round>1?round:''),generate(periphProject,{globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = '+(sink(periphBlocks)||'0')+';']}),periphBlocks.length);
 pending=skipped;
}
if(tooBig.length)console.log(id,'peripherals that need more GPIO than the board has:',tooBig.join(', '));
// Actuators and displays (2 servos, WS2812, TM1637, MAX7219) plus a PWM output, so servo LEDC
// channels (ESP32) and the Servo timer (AVR) are compiled next to analogWrite.
const dispBlocks=[],dispWires=[],dispUsed=new Set(),dispSkipped=[];
dispBlocks.push({id:'level',kind:'number',pin:0,value:false,number:42,x:0,y:0});
const freePins={gpio:digitalPins(board),inputOnly:board.inputOnly,caution:board.caution};
const servoLost=board.platform==='atmelavr'?(board.target==='megaatmega2560'?[44,45,46]:[9,10]):[];
const pwmPin=board.pwm.find(p=>!servoLost.includes(p)&&!board.inputOnly.includes(p)&&!board.caution.includes(p));
if(pwmPin!==undefined){dispUsed.add(pwmPin);dispBlocks.push({id:'pwmout',kind:'pwm',pin:pwmPin,value:false,x:0,y:0});dispWires.push({source:'level',target:'pwmout',port:'a'});}
for(const [bid,kind] of [['servo1','servo'],['servo2','servo'],['strip','ws2812'],['tm','tm1637'],['mx','max7219']].filter(([,k])=>!restricted||LIMITED_PERIPHERALS.includes(k))){
 const pins=autoPins(kind,freePins,dispUsed);
 if(Object.keys(pins).length!==peripherals[kind].roles.length){dispSkipped.push(bid);continue;}
 Object.values(pins).forEach(p=>dispUsed.add(p));
 const prm=peripherals[kind].param;
 dispBlocks.push({id:bid,kind,pin:0,value:false,pins,x:0,y:0,...(prm?{[prm.field]:prm.default}:{}),...(peripherals[kind].color?{color:'#ff8000'}:{})});
 dispWires.push({source:'level',target:bid,port:'a'});
}
const dispProject={version:1,blocks:dispBlocks,wires:dispWires};validateBoard(dispProject,id);
if(dispSkipped.length)console.log(id,'displays skipped for lack of free GPIO:',dispSkipped.join(', '));
const dispCode=generate(dispProject,{globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = (double)v_level;']});
const wantLibs=(dispBlocks.some(b=>b.kind==='ws2812')?1:0)+(board.platform==='atmelavr'&&dispBlocks.some(b=>b.kind==='servo')?1:0);
if(sensorDependencies(dispCode,[board.platform,board.target]).length!==wantLibs)throw Error('Display smoke project resolved unexpected libraries');
write(id+'-displays',dispCode,dispBlocks.length);
// I²C: every catalog model with a block per measurement. AVR builds one project per model (small
// flash, fast builds); the others build all models on one bus. LCDWiki 2.4–2.8″ boards have no I²C.
if(require('../build/core-check/i2cBus').hasI2c(id)&&!restricted){
 const {i2cCatalog}=require('../build/core-check/i2cCatalog');
 const {i2cDefaultPins}=require('../build/core-check/i2cBus');
 const address={BME280:0x76,BMP280:0x77,AHT20:0x38,BH1750:0x23,INA219:0x40,ADS1115:0x48,MPU6050:0x69,DS3231:0x68,DS1307:0x68,PCF8574:0x20,LCD1602:0x27,LCD2004:0x3f,SSD1306:0x3c};
 const [sda,scl]=i2cDefaultPins(id);
 const models=Object.keys(i2cCatalog);
 // DS1307 and DS3231 share address 0x68, so DS1307 gets its own project everywhere.
 const groups=board.platform==='atmelavr'?models.map(m=>[m]):[models.filter(m=>m!=='DS1307'),['DS1307']];
 for(const group of groups){
  const devices=group.map(model=>({id:'dev_'+model,model,address:address[model]}));
  const i2cBlocks=devices.flatMap(d=>Object.keys(i2cCatalog[d.model].measurements).map(m=>({id:'i2c_'+d.model+'_'+m,kind:'i2cRead',pin:0,value:false,device:d.id,measurement:m,interval:500,x:0,y:0})));
  const i2cWires=[];
  if(group.includes('PCF8574')){
   i2cBlocks.push({id:'on',kind:'constant',pin:0,value:true,x:0,y:0},{id:'pcf_out',kind:'i2cPort',pin:0,value:false,device:'dev_PCF8574',x:0,y:0});
   for(let i=0;i<8;i++)i2cWires.push({source:i%2?'on':'i2c_PCF8574_port_bit',target:'pcf_out',port:'d'+i});
   i2cBlocks.push({id:'i2c_PCF8574_port_bit',kind:'greater',pin:0,value:false,x:0,y:0},{id:'k127',kind:'number',pin:0,value:false,number:127,x:0,y:0});
   i2cWires.push({source:'i2c_PCF8574_port',target:'i2c_PCF8574_port_bit',port:'a'},{source:'k127',target:'i2c_PCF8574_port_bit',port:'b'});
  }
  for(const model of group.filter(m=>i2cCatalog[m].display)){
   const g=i2cCatalog[model].display;
   if(!i2cBlocks.some(b=>b.id==='val'))i2cBlocks.push({id:'val',kind:'number',pin:0,value:false,number:-12.345,x:0,y:0});
   for(let row=0;row<Math.min(2,g.rows);row++){
    const id='txt_'+model+'_'+row;
    i2cBlocks.push({id,kind:'i2cText',pin:0,value:false,device:'dev_'+model,interval:200,screen:{row,col:row,width:g.cols-row,text:row?'T=':'',decimals:row+1},x:0,y:0});
    i2cWires.push({source:'val',target:id,port:'a'});
   }
  }
  const i2cProject={version:1,blocks:i2cBlocks,wires:i2cWires,i2c:{bus:{sda,scl,frequency:100000},devices}};
  validateBoard(i2cProject,id);
  const code=generate(i2cProject,{globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = '+sink(i2cBlocks)+';']});
  write(id+'-i2c'+(group.length===1?'-'+group[0].toLowerCase():''),code,i2cBlocks.length);
 }
}
// SPI modules (MFRC522, SD logger) on the board's hardware SPI bus.
{
 const {spiPins}=require('../build/core-check/spiBus');
 const s=spiPins[id];
 if(s){
  const reserved=new Set([s.mosi,s.miso,s.sck,...(board.platform==='atmelavr'?[board.target==='megaatmega2560'?53:10]:[])]);
  const spiBlocks=[{id:'val',kind:'number',pin:0,value:false,number:21.5,x:0,y:0}],spiWires=[];
  for(const kind of ['rfid','sdlog']){
   if(kind==='sdlog'&&id==='nanoatmega168')continue;
   const pins=autoPins(kind,{gpio:digitalPins(board),inputOnly:board.inputOnly,caution:board.caution},reserved);
   if(Object.keys(pins).length!==peripherals[kind].roles.length){console.log(id,'SPI smoke skips',kind);continue;}
   Object.values(pins).forEach(p=>reserved.add(p));
   spiBlocks.push({id:'p_'+kind,kind,pin:0,value:false,pins,interval:peripherals[kind].param.default,x:0,y:0});
   for(const port of ports(kind))spiWires.push({source:'val',target:'p_'+kind,port});
  }
  const spiProject={version:1,blocks:spiBlocks,wires:spiWires};validateBoard(spiProject,id);
  const code=generate(spiProject,{globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = '+sink(spiBlocks)+';']});
  write(id+'-spi',code,spiBlocks.length);
 }
}
// Colour SPI displays (ILI9341, GC9A01, ST7789, ST7796S) with two text fields each. AVR builds one display per
// project (flash); ATmega168 has no room for GFX.
{
 const {spiPins}=require('../build/core-check/spiBus');
 const s=spiPins[id];
 if(s&&id!=='nanoatmega168'){
  const groups=board.platform==='atmelavr'?[['ILI9341'],['GC9A01'],['ST7789'],['ST7796S']]:[['ILI9341','GC9A01'],['ST7789','ST7796S']];
  for(const group of groups){
   const reserved=new Set([s.mosi,s.miso,s.sck,...(board.platform==='atmelavr'?[board.target==='megaatmega2560'?53:10]:[])]);
   const free=digitalPins(board).filter(p=>!board.inputOnly.includes(p)&&!reserved.has(p));
   const pick=[...free.filter(p=>!board.caution.includes(p)),...free.filter(p=>board.caution.includes(p))];
   if(pick.length<3*group.length){console.log(id,'TFT smoke skips',group.join('+'),'(not enough GPIO)');continue;}
   const displays=group.map((model,i)=>({id:'tft_'+model,model,rotation:i%2?0:1,pins:{cs:pick[3*i],dc:pick[3*i+1],rst:pick[3*i+2]}}));
   const tftBlocks=[{id:'val',kind:'number',pin:0,value:false,number:21.5,x:0,y:0}],tftWires=[];
   for(const d of displays)for(const row of [0,1]){const bid='txt_'+d.model+'_'+row;tftBlocks.push({id:bid,kind:'i2cText',pin:0,value:false,device:d.id,interval:250,screen:{row,col:0,width:10,text:row?'T=':'',decimals:1,...(row?{color:'#ffd166'}:{})},x:0,y:0});tftWires.push({source:'val',target:bid,port:'a'});}
   const proj={version:1,blocks:tftBlocks,wires:tftWires,displays};
   validateBoard(proj,id);
   write(id+'-tft'+(groups.length>1?'-'+group[0].toLowerCase():''),generate(proj,{globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = (double)v_val;']}),tftBlocks.length);
  }
 }
}

// Link between boards: ESP-NOW on ESP32/ESP8266, UART on every board that supports it (fixed UART
// pins on Mega and RP2040, software serial on AVR and ESP8266, Serial1 on ESP32).
if(!restricted){
 const {linkSuggestPins}=require('../build/core-check/pinMap');
 const kinds=board.platform==='espressif32'||board.platform==='espressif8266'?['espnow','uart']:['uart'];
 for(const transport of kinds){
  const blocks=[{id:'level',kind:'number',pin:0,value:false,number:21.5,x:0,y:0},{id:'tx3',kind:'linkSend',pin:0,value:false,number:3,interval:1000,x:0,y:0},{id:'rx7',kind:'linkRecv',pin:0,value:false,number:7,x:0,y:0},{id:'ok7',kind:'linkAlive',pin:0,value:false,number:7,interval:3000,x:0,y:0}];
  const proj={version:1,blocks,wires:[{source:'level',target:'tx3',port:'a'}]};
  proj.link=transport==='espnow'?{transport,network:1,wifiChannel:1}:{transport,network:1,uart:{...linkSuggestPins(id,proj),baud:9600}};
  validateBoard(proj,id);
  write(id+'-link-'+transport,generate(proj,{globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = v_rx7 + (v_ok7 ? 1.0 : 0.0);']}),blocks.length);
 }
}

// Modbus RTU: a slave with every table and a master with reads and writes, on the board's UART pins
// (8N1 so software serial boards build too), with an RS-485 direction pin where one is free.
if(!restricted){
 const {linkSuggestPins}=require('../build/core-check/pinMap');
 const {spiPins}=require('../build/core-check/spiBus');
 const base={version:1,blocks:[],wires:[]};
 const {tx,rx}=linkSuggestPins(id,base);
 const taken=new Set([tx,rx,...(spiPins[id]?[spiPins[id].mosi,spiPins[id].miso,spiPins[id].sck]:[])]);
 const de=board.gpio.find(x=>!taken.has(x)&&!board.inputOnly.includes(x)&&!board.analogOnly.includes(x)&&!(board.platform==='atmelavr'&&x<=1));
 const B=(bid,kind,o={})=>({id:bid,kind,pin:0,value:false,x:0,y:0,...o});
 const uart={tx,rx,baud:9600,format:'8N1'};
 const projects={
  slave:{version:1,modbus:{mode:'slave',uart,...(de===undefined?{}:{de}),address:1,points:[{id:'t',table:'input',address:0,type:'s16',scale:10},{id:'sp',table:'holding',address:1,type:'f32'},{id:'run',table:'coil',address:0},{id:'st',table:'discrete',address:0}]},
   blocks:[B('k','number',{number:21.5}),B('w','mbWrite',{device:'t'}),B('ws','mbWrite',{device:'st'}),B('r','mbRead',{device:'sp'}),B('c','mbRead',{device:'run'}),B('ok','mbOk',{interval:5000})],
   wires:[{source:'k',target:'w',port:'a'},{source:'k',target:'ws',port:'a'}]},
  master:{version:1,modbus:{mode:'master',uart,...(de===undefined?{}:{de}),period:500,timeout:200,points:[{id:'kw',table:'input',address:12,slave:1,type:'f32'},{id:'speed',table:'holding',address:8192,slave:2,type:'u16',scale:100},{id:'on',table:'coil',address:0,slave:2},{id:'in',table:'discrete',address:3,slave:2}]},
   blocks:[B('k','number',{number:12.5}),B('w','mbWrite',{device:'speed'}),B('wo','mbWrite',{device:'on'}),B('r','mbRead',{device:'kw'}),B('ri','mbRead',{device:'in'}),B('ok','mbOk',{device:'kw'})],
   wires:[{source:'k',target:'w',port:'a'},{source:'k',target:'wo',port:'a'}]},
 };
 // Modbus TCP on ESP boards, over the web panel's Wi-Fi.
 if(board.platform==='espressif32'||board.platform==='espressif8266'){
  const web={title:'Smoke',hostname:'payalnik-mb',mode:'sta',apSsid:'Payalnik-Mb',widgets:[]};
  for(const mode of ['slave','master']){
   const m={...projects[mode].modbus,transport:'tcp',tcp:mode==='slave'?{port:502}:{port:502,host:'192.168.1.50'}};
   delete m.uart;delete m.de;
   if(mode==='slave')m.readOnly=true;
   projects['tcp-'+mode]={...projects[mode],modbus:m,web};
  }
 }
 const secrets={wifiSsid:'smoke-net',wifiPassword:'smoke-pass',apPassword:'ap-pass-123',viewPassword:'view-pass-1',controlPassword:'control-pass-2'};
 for(const [mode,proj] of Object.entries(projects)){
  validateBoard(proj,id);
  write(id+'-modbus-'+mode,generate(proj,{globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = v_r + (v_ok ? 1.0 : 0.0);'],...(proj.web?{web:secrets}:{})}),proj.blocks.length);
 }
}

// Examples from the «Приклади» menu compile on their own board (their scenarios run in vitest).
const {examples}=require('../build/core-check/examples');
for(const e of examples.filter(x=>x.board===id)){
 validateBoard(e.project,id);
 write(id+'-example-'+e.id,generate(e.project),e.project.blocks.length);
}

// Web panel (ESP32 / ESP8266): every widget kind, station mode with access-point fallback, OTA.
if(board.platform==='espressif32'||board.platform==='espressif8266'){
 used.clear();
 const pins={o:pick(digitalPins(board).filter(p=>!board.inputOnly.includes(p)&&!board.analogOnly.includes(p))),a:board.adc.length?pick(board.adc):null};
 {
  const B=(id,kind,extra={})=>({id,kind,pin:0,value:false,number:2,interval:100,x:0,y:0,...extra});
  const project={version:1,variables:[{name:'pump',type:'bool',initial:false},{name:'pulse',type:'bool',initial:false},{name:'level',type:'real',initial:20},{name:'temp',type:'real',initial:0},{name:'setp',type:'int',initial:25}],
   blocks:[B('g','getBool',{variable:'pump'}),B('o','output',{pin:pins.o}),pins.a===null?B('a','number',{number:21.5}):B('a','adc',{pin:pins.a}),B('w','setNumber',{variable:'temp'})],
   wires:[{source:'g',target:'o',port:'a'},{source:'a',target:'w',port:'a'}],
   web:{title:'Smoke',hostname:'payalnik-smoke',mode:'sta',apSsid:'Payalnik-Smoke',ota:true,widgets:[
    {kind:'switch',label:'Pump',variable:'pump'},{kind:'button',label:'Pulse',variable:'pulse'},{kind:'slider',label:'Level',variable:'level',min:0,max:100,step:1,unit:'%'},
    {kind:'slider',label:'Setpoint',variable:'setp',min:0,max:50},{kind:'value',label:'Temp',variable:'temp',unit:'C'},{kind:'chart',label:'Temp',variable:'temp',setpoint:'setp'}]}};
  validateBoard(project,id);
  write(id+'-web',generate(project,{web:{wifiSsid:'smoke-net',wifiPassword:'smoke-pass',apPassword:'ap-pass-123',viewPassword:'view-pass-1',controlPassword:'control-pass-2',otaPassword:'ota-pass-77'}}),project.blocks.length);
  // BLE panel (Bluedroid boards): the same widgets over Bluetooth, without Wi-Fi.
  if(BLE_BOARDS.includes(id)){
   const bleProject={...project,web:undefined,ble:{name:'Payalnik Smoke',widgets:project.web.widgets}};
   validateBoard(bleProject,id);
   write(id+'-ble',generate(bleProject,{web:{wifiSsid:'',wifiPassword:'',apPassword:'',viewPassword:'',controlPassword:'',blePasskey:'482915'}}),bleProject.blocks.length);
  }
 }
}
// Custom module (the editor's sample rangefinder plus a command): every board with libraries.
if(!restricted){
 used.clear();
 const free=digitalPins(board).filter(p=>!board.inputOnly.includes(p)&&!board.analogOnly.includes(p));
 const trig=pick(free),echo=pick(free),out=pick(free);
 const B=(id,kind,extra={})=>({id,kind,pin:0,value:false,number:2,interval:100,x:0,y:0,...extra});
 const sonar=exampleModule('sonar');
 sonar.pins=sonar.pins.map(p=>({...p,gpio:p.role==='trig'?trig:echo}));
 sonar.commands=[{name:'gain'}];
 sonar.code={...sonar.code,loop:sonar.code.loop+'\n{{value.distance}} *= ({{command.gain}} > 0.0 ? {{command.gain}} : 1.0);'};
 const project={version:1,modules:[sonar],
  blocks:[B('d','modRead',{device:'sonar',measurement:'distance'}),B('lim','number',{number:30}),B('near','greater'),B('led','output',{pin:out}),B('g','number',{number:1}),B('gw','modWrite',{device:'sonar',measurement:'gain'})],
  wires:[{source:'lim',target:'near',port:'a'},{source:'d',target:'near',port:'b'},{source:'near',target:'led',port:'a'},{source:'g',target:'gw',port:'a'}]};
 validateBoard(project,id);
 write(id+'-module',generate(project),project.blocks.length);
}
