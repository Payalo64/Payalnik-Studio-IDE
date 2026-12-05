const fs=require('node:fs'),path=require('node:path');
const {generate,ports,inputType,outputType}=require('../build/core-check/core');
const {boards,validateBoard}=require('../build/core-check/boards');
const {extraBlocks}=require('../build/core-check/extraBlocks');
const {signalBlocks}=require('../build/core-check/signalBlocks');
const {statefulBlocks}=require('../build/core-check/statefulBlocks');
const {sensors}=require('../build/core-check/sensors');
const {sensorDependencies,addLibDeps}=require('./sensor-deps.cjs');
const id=process.argv[2];
if(!Object.hasOwn(boards,id))throw Error('Unknown board');
const board=boards[id],used=new Set();
function pick(candidates){const pin=candidates.find(p=>!used.has(p)&&!board.caution.includes(p))??candidates.find(p=>!used.has(p));if(pin===undefined)throw Error('No free pin');used.add(pin);return pin;}
const adc=pick([...board.adc.filter(p=>board.inputOnly.includes(p)),...board.adc]),pwm=pick(board.pwm),input=pick(board.gpio.filter(p=>!board.inputOnly.includes(p))),out=pick(board.gpio.filter(p=>!board.inputOnly.includes(p)));
const blocks=[],wires=[];
const add=(id,kind,extra={})=>blocks.push({id,kind,pin:0,value:false,number:2,interval:100,x:0,y:0,...extra});
add('dig','input',{pin:input});add('adc','adc',{pin:adc});add('truth','constant',{value:true});add('num','number');add('switchui','uiBool');add('sliderui','uiNumber');
const kinds=['not','and','or','xor','add','subtract','multiply','greater','timer','counter',...Object.keys(extraBlocks),...Object.keys(statefulBlocks),...Object.keys(signalBlocks),'pid','counterUD'];
for(const kind of kinds){const bid='b_'+kind;add(bid,kind);for(const port of ports(kind))wires.push({source:inputType(kind)==='bool'?(port==='a'?'dig':'truth'):(port==='a'?'adc':'num'),target:bid,port});}
add('digitalout','output',{pin:out});wires.push({source:'b_toggle',target:'digitalout',port:'a'});
add('pwmout','pwm',{pin:pwm});wires.push({source:'b_adcToPwm',target:'pwmout',port:'a'});
// Project variables of every type, read and written (int32 conversion, lround, snapshots).
const variables=[{name:'flag',type:'bool',initial:false},{name:'total',type:'int',initial:-1},{name:'level',type:'real',initial:0.5}];
add('vflag','getBool',{variable:'flag'});add('vtotal','getNumber',{variable:'total'});add('vlevel','getNumber',{variable:'level'});
add('wflag','setBool',{variable:'flag'});wires.push({source:'dig',target:'wflag',port:'a'});
add('wtotal','setNumber',{variable:'total'});wires.push({source:'adc',target:'wtotal',port:'a'});
add('wlevel','setNumber',{variable:'level'});wires.push({source:'num',target:'wlevel',port:'a'});
const project={version:1,blocks,wires,variables};validateBoard(project,id);
const versions={espressif32:'6.10.0',espressif8266:'4.2.1',atmelavr:'5.1.0'};
const sink=list=>list.filter(b=>outputType(b.kind)!==null).map(b=>'(double)v_'+b.id).join(' + ');
function write(name,code,count){
 const dir=path.join('build','hardware-smoke',name);
 fs.mkdirSync(path.join(dir,'src'),{recursive:true});
 fs.writeFileSync(path.join(dir,'src','main.cpp'),code);
 const ini=`[env:target]\nplatform = ${board.platform}@${versions[board.platform]}\nboard = ${board.target}\nframework = arduino\n`;
 fs.writeFileSync(path.join(dir,'platformio.ini'),addLibDeps(ini,sensorDependencies(code)));
 console.log(name,count+' FBD blocks',dir);
}
write(id,generate(project,{uiInputs:{switchui:'false',sliderui:'50.0'},globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = '+sink(blocks)+';']}),blocks.length);
// Sensor blocks need output-capable GPIO, so they get their own project with fresh pins.
used.clear();
const sensorPin=()=>pick(board.gpio.filter(p=>!board.inputOnly.includes(p)&&!(id==='nodemcuv2'&&p===17)));
const dht22=sensorPin(),ds18b20=sensorPin(),dht11=sensorPin();
const sensorBlocks=[];
const addSensor=(bid,kind,pin)=>sensorBlocks.push({id:bid,kind,pin,value:false,interval:sensors[kind].minInterval,x:0,y:0});
addSensor('t22','dht22Temp',dht22);addSensor('h22','dht22Humidity',dht22);addSensor('ds','ds18b20Temp',ds18b20);addSensor('t11','dht11Temp',dht11);addSensor('h11','dht11Humidity',dht11);
const sensorProject={version:1,blocks:sensorBlocks,wires:[]};validateBoard(sensorProject,id);
const sensorCode=generate(sensorProject,{globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = '+sink(sensorBlocks)+';']});
if(sensorDependencies(sensorCode).length!==4)throw Error('Sensor smoke project must resolve DHT and DallasTemperature libraries');
write(id+'-sensors',sensorCode,sensorBlocks.length);
