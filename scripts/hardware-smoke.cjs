const fs=require('node:fs'),path=require('node:path');
const {generate,ports,inputType,outputType}=require('../build/core-check/core');
const {boards,validateBoard}=require('../build/core-check/boards');
const {extraBlocks}=require('../build/core-check/extraBlocks');
const {signalBlocks}=require('../build/core-check/signalBlocks');
const {statefulBlocks}=require('../build/core-check/statefulBlocks');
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
const project={version:1,blocks,wires};validateBoard(project,id);
const numeric=blocks.filter(b=>outputType(b.kind)!==null).map(b=>'(double)v_'+b.id).join(' + ');
const code=generate(project,{uiInputs:{switchui:'false',sliderui:'50.0'},globals:['static volatile double smoke_sink = 0;'],loop:['  smoke_sink = '+numeric+';']});
const dir=path.join('build','hardware-smoke',id);
fs.mkdirSync(path.join(dir,'src'),{recursive:true});
fs.writeFileSync(path.join(dir,'src','main.cpp'),code);
const versions={espressif32:'6.10.0',espressif8266:'4.2.1',atmelavr:'5.1.0'};
fs.writeFileSync(path.join(dir,'platformio.ini'),`[env:target]\nplatform = ${board.platform}@${versions[board.platform]}\nboard = ${board.target}\nframework = arduino\n`);
console.log(id,blocks.length+' FBD blocks',dir);
