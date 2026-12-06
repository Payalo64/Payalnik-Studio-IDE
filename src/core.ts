import type {Scenario} from './scenarios';
import {debugCpp,projectSignature} from './debugFirmware';
import {validateWeb,validateWebSecrets,webPanelCpp,type WebPanel,type WebSecrets} from './webPanel';
import {bleFirmware,validateBle,validateBlePasskey,type BlePanel} from './ble';
import {expandMacros,isMacroKind,type MacroDef,type MacroKind} from './macros';
import {isModuleKind,moduleFirmware,validateModuleBlocks,type CustomModule,type ModuleKind} from './customModules';
import type {FpgaConfig} from './fpga';
import {fastBlocks,fastCpp,isFastKind,validateFast,type FastKind} from './fastBlocks';
import {isSensor,sensors,sensorCpp,type SensorKind} from './sensors';
import {pidConfig,pidCpp,pidRuntime,type PIDConfig} from './pid';
import {isSignal,isThreshold,signalBlocks,signalCpp,type SignalKind} from './signalBlocks';
import {extraBlocks,isExtra,type ExtraKind} from './extraBlocks';
import {analogCpp,analogPresets,validateCalibration,type AnalogCalibration} from './analogSensors';
import {isStateful,statefulBlocks,type StatefulKind} from './statefulBlocks';
import {isPeripheral,peripherals,peripheralPins,validatePeripheral,peripheralCpp,type PeripheralKind} from './peripherals';
import {i2cFirmware,i2cReadName} from './i2cFirmware';
import {validateI2cConfig,type I2cConfig} from './i2cBus';
import {isI2cModel,isMeasurement,isI2cWritable,displayOf} from './i2cCatalog';
import {displayTextCpp,isAsciiText,type ScreenText} from './displayText';
import {validateTftDisplays,tftFirmware,tftGeometry,tftPrint,type TftDisplay} from './tftDisplays';
/** Ports of the PCF8574 output block, d0 = P0. */
export const I2C_PORT_BITS=['d0','d1','d2','d3','d4','d5','d6','d7'];
import {isLinkKind,linkFirmware,validateLinkBlocks,type LinkConfig,type LinkKind} from './link';
import {isModbusKind,modbusFirmware,validateModbusBlocks,type ModbusConfig,type ModbusKind} from './modbus';
import {isVarKind,varKinds,fits,validateVariables,varHelpers,varGlobals,varSnapshots,varBlockCpp,type VarKind,type Variable} from './variables';
export type Kind = FastKind|MacroKind|ModuleKind|SensorKind|VarKind|PeripheralKind|LinkKind|ModbusKind|'pid'|'counterUD'|SignalKind|StatefulKind|ExtraKind| 'input'|'output'|'constant'|'not'|'and'|'or'|'xor'|'adc'|'number'|'add'|'subtract'|'multiply'|'greater'|'pwm'|'timer'|'counter'|'sensorOk'|'uiBool'|'uiNumber'|'i2cRead'|'i2cPort'|'i2cText';
export type Block = {id:string; kind:Kind; pin:number; value:boolean; number?:number; interval?:number; widget?:string; pid?:PIDConfig; calibration?:AnalogCalibration; variable?:string; pins?:Record<string,number>; color?:string; device?:string; measurement?:string; screen?:ScreenText; macro?:string; port?:string; x:number; y:number};
/** `from` names the output of a macro block (other blocks have one output). */
export type Wire = {source:string; target:string; port:string; from?:string};
export type Project = {version:1; blocks:Block[]; wires:Wire[]; variables?:Variable[]; i2c?:I2cConfig; displays?:TftDisplay[]; scenarios?:Scenario[]; web?:WebPanel; ble?:BlePanel; macros?:MacroDef[]; modules?:CustomModule[]; fpga?:FpgaConfig; link?:LinkConfig; modbus?:ModbusConfig};
/** Minimum period between two reads of one I²C measurement block, ms. */
export const I2C_MIN_INTERVAL=10;
export const ports=(kind:Kind):string[]=>isFastKind(kind)?fastBlocks[kind].ports:kind==='macroOut'||kind==='modWrite'?['a']:kind==='modRead'?[]:kind==='macro'||kind==='macroIn'?[]:kind==='linkSend'||kind==='mbWrite'?['a']:isLinkKind(kind)||isModbusKind(kind)?[]:kind==='i2cPort'?I2C_PORT_BITS:kind==='i2cText'?['a']:isPeripheral(kind)?peripherals[kind].ports:isVarKind(kind)?(varKinds[kind].read?[]:['a']):kind==='pid'?['a','b']:kind==='counterUD'?['a','b','reset']:isSignal(kind)?['a'].slice(0,signalBlocks[kind].arity):isStateful(kind)?['a','b'].slice(0,statefulBlocks[kind].arity):isExtra(kind)?(extraBlocks[kind].arity===2?['a','b']:['a']):['and','or','xor','add','subtract','multiply','greater'].includes(kind)?['a','b']:['not','output','pwm','timer','counter'].includes(kind)?['a']:[];
export const usesPin=(k:Kind)=>isSensor(k)||['input','output','adc','pwm'].includes(k);
export const outputType=(k:Kind):'bool'|'number'|null=>isFastKind(k)?fastBlocks[k].output:isMacroKind(k)||k==='modWrite'?null:k==='modRead'?'number':k==='linkSend'||k==='mbWrite'?null:k==='linkRecv'||k==='mbRead'?'number':k==='linkAlive'||k==='mbOk'?'bool':k==='i2cPort'||k==='i2cText'?null:isPeripheral(k)?peripherals[k].output:isVarKind(k)?(varKinds[k].read?varKinds[k].signal:null):isSensor(k)||k==='pid'||k==='counterUD'?'number':isSignal(k)?'number':isExtra(k)?extraBlocks[k].output:['output','pwm'].includes(k)?null:['adc','number','add','subtract','multiply','counter','uiNumber','i2cRead'].includes(k)?'number':'bool';
export const inputType=(k:Kind)=>isFastKind(k)?fastBlocks[k].input:k==='modWrite'||k==='i2cText'||k==='linkSend'||k==='mbWrite'?'number':isPeripheral(k)?peripherals[k].input:isVarKind(k)?varKinds[k].signal:k==='pid'?'number':isSignal(k)?'number':isExtra(k)?extraBlocks[k].input:['add','subtract','multiply','greater','pwm'].includes(k)?'number':'bool';
export const empty=():Project=>({version:1,blocks:[],wires:[]});
export type GenerateHooks={includes?:string[]; globals?:string[]; setup?:string[]; loop?:string[]; uiInputs?:Record<string,string>; debug?:boolean; web?:WebSecrets};
export function generate(project:Project,hooks:GenerateHooks={}):string {
 if(project.version!==1||!Array.isArray(project.blocks)||!Array.isArray(project.wires)) throw Error('Invalid project');
 // Macro blocks become copies of their contents (ids <block>_<inner>); see macros.ts.
 const p=expandMacros(project);
 const map=new Map<string,Block>(), pins=new Map<number,Block[]>();
 for(const b of p.blocks){
  // Generated C++ names are <prefix>_<id>: a sensor or PID block with id "t" would declare time_t, sensor_t or pid_t.
  if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(b.id)||(b.id==='t'&&(isSensor(b.kind)||b.kind==='pid'))||map.has(b.id)||(!isSensor(b.kind)&&b.kind!=='pid'&&b.kind!=='counterUD'&&!isSignal(b.kind)&&!isStateful(b.kind)&&!isExtra(b.kind)&&!isVarKind(b.kind)&&!isLinkKind(b.kind)&&!isModbusKind(b.kind)&&!isModuleKind(b.kind)&&!isFastKind(b.kind)&&!isPeripheral(b.kind)&&!['input','output','constant','not','and','or','xor','adc','number','add','subtract','multiply','greater','pwm','timer','counter','uiBool','uiNumber','i2cRead','i2cPort','i2cText','sensorOk'].includes(b.kind))||typeof b.value!=='boolean'||!Number.isFinite(b.x)||!Number.isFinite(b.y)) throw Error('Invalid block');
  map.set(b.id,b);
  if((b.kind==='uiBool'||b.kind==='uiNumber')&&!Object.hasOwn(hooks.uiInputs??{},b.id))throw Error('UI input requires combined firmware: '+b.id);
  if(b.kind==='pid')pidConfig(b.pid);
  if(b.kind==='analogCalibrated')validateCalibration(b.calibration??analogPresets.percent);
  // «ДАТЧИК OK» reads the validity flag of a DHT / DS18B20 block (valid_<id>, set when a reading is in range).
  if(b.kind==='sensorOk'&&!p.blocks.some(s=>s.id===b.device&&isSensor(s.kind)))throw Error('Sensor not found: '+b.id);
  if(isFastKind(b.kind))validateFast(b as Block&{kind:FastKind});
  if(isSensor(b.kind)&&(!Number.isInteger(b.interval)||b.interval!<sensors[b.kind].minInterval||b.interval!>2147483647))throw Error('Invalid sensor interval');
  if(b.kind==='number'&&!Number.isFinite(b.number)) throw Error('Invalid number');
  if(isThreshold(b.kind)){if(typeof b.interval!=='number'||!Number.isFinite(b.interval)||b.interval<=0||b.interval>1e9)throw Error('Invalid threshold');}
  else if((b.kind==='pid'||isSignal(b.kind)||b.kind==='timer'||(isStateful(b.kind)&&statefulBlocks[b.kind].timed))&&(!Number.isInteger(b.interval)||b.interval!<1||b.interval!>2147483647)) throw Error('Invalid timer interval');
  if(isPeripheral(b.kind)){
   validatePeripheral(b as Block&{kind:PeripheralKind});
   for(const {pin} of peripheralPins(b as Block&{kind:PeripheralKind})){if(pins.has(pin))throw Error('Invalid or duplicate GPIO: '+pin);pins.set(pin,[b]);}
  }
  if(usesPin(b.kind)){
   if(!Number.isInteger(b.pin)||b.pin<0||b.pin>69) throw Error('Invalid or duplicate GPIO: '+b.pin);
   const prior=pins.get(b.pin)??[];
   if(prior.length&&!(isSensor(b.kind)&&sensors[b.kind].driver==='dht'&&prior.every(p=>isSensor(p.kind)&&sensors[p.kind].model===sensors[b.kind as SensorKind].model&&p.kind!==b.kind&&p.interval===b.interval)))throw Error('Invalid or duplicate GPIO: '+b.pin);
   pins.set(b.pin,[...prior,b]);
  }
 }
 for(const k of Object.keys(peripherals) as PeripheralKind[]){const lim=peripherals[k].limit;if(lim&&p.blocks.filter(b=>b.kind===k).length>lim)throw Error('Too many '+k+' blocks (max '+lim+')');}
 const i2cCfg=p.i2c===undefined?undefined:validateI2cConfig(p.i2c);
 for(const b of p.blocks){
  if(b.kind!=='i2cRead')continue;
  const d=i2cCfg?.devices.find(x=>x.id===b.device);
  if(!d||!isI2cModel(d.model)||!isMeasurement(d.model,b.measurement))throw Error('Invalid I2C binding: '+b.id);
  if(!Number.isInteger(b.interval)||b.interval!<I2C_MIN_INTERVAL||b.interval!>2147483647)throw Error('Invalid I2C interval: '+b.id);
 }
 const portWriters=new Set<string>();
 for(const b of p.blocks){
  if(b.kind!=='i2cPort')continue;
  const d=i2cCfg?.devices.find(x=>x.id===b.device);
  if(!d||!isI2cWritable(d.model))throw Error('Invalid I2C binding: '+b.id);
  if(portWriters.has(d.id))throw Error('I2C device has more than one writer: '+b.id);
  portWriters.add(d.id);
 }
 const tfts=validateTftDisplays(p.displays);
 const cells=new Map<string,{id:string;row:number;from:number;to:number}[]>();
 for(const b of p.blocks){
  if(b.kind!=='i2cText')continue;
  const d=i2cCfg?.devices.find(x=>x.id===b.device)??tfts.find(x=>x.id===b.device),tft=tfts.find(x=>x.id===b.device),g=tft?tftGeometry(tft):displayOf(d?.model),t=b.screen;
  if(!d||!g||!t)throw Error('Invalid I2C binding: '+b.id);
  if(t.color!==undefined&&!(tft&&typeof t.color==='string'&&/^#[0-9a-fA-F]{6}$/.test(t.color)))throw Error('Invalid text field: '+b.id);
  const int=(v:unknown,lo:number,hi:number)=>Number.isInteger(v)&&(v as number)>=lo&&(v as number)<=hi;
  if(!int(t.row,0,g.rows-1)||!int(t.col,0,g.cols-1)||!int(t.width,1,g.cols-t.col)||!int(t.decimals,0,4)||typeof t.text!=='string'||t.text.length>t.width||!isAsciiText(t.text))throw Error('Invalid text field: '+b.id);
  if(!Number.isInteger(b.interval)||b.interval!<50||b.interval!>60000)throw Error('Invalid I2C interval: '+b.id);
  const list=cells.get(d.id)??[];
  if(list.some(o=>o.row===t.row&&o.from<t.col+t.width&&t.col<o.to))throw Error('Text fields overlap: '+b.id);
  list.push({id:b.id,row:t.row,from:t.col,to:t.col+t.width});cells.set(d.id,list);
 }
 const tft=tftFirmware(validateTftDisplays(p.displays));
 const i2c=i2cCfg?i2cFirmware(i2cCfg,p.blocks.filter(b=>b.kind==='i2cRead').map(b=>({device:b.device!,measurement:b.measurement!}))):undefined;
 const variables=validateVariables(p.variables);
 const varByName=new Map(variables.map(v=>[v.name,v]));
 const writers=new Set<string>(), reads=new Set<string>();
 for(const b of p.blocks){
  if(!isVarKind(b.kind))continue;
  const v=typeof b.variable==='string'?varByName.get(b.variable):undefined;
  if(!v||!fits(v,b.kind))throw Error('Invalid variable binding: '+b.id);
  if(varKinds[b.kind].read)reads.add(v.name);
  else{if(writers.has(v.name))throw Error('Variable has more than one writer: '+b.id);writers.add(v.name);}
 }
 const incoming=new Map<string,string>();
 for(const w of p.wires){
  const s=map.get(w.source),t=map.get(w.target),key=w.target+':'+w.port;
  if(!s||!t||outputType(s.kind)===null||!ports(t.kind).includes(w.port)||incoming.has(key)) throw Error('Invalid or duplicate connection');
  if(outputType(s.kind)!==inputType(t.kind)) throw Error('Signal type mismatch');
  incoming.set(key,w.source);
 }
 const order:Block[]=[], visiting=new Set<string>(),done=new Set<string>();
 function visit(b:Block){
  if(visiting.has(b.id))throw Error('Cycle detected');
  if(done.has(b.id))return;
  visiting.add(b.id);
  for(const port of ports(b.kind)){const id=incoming.get(b.id+':'+port);if(!id)throw Error('Missing input: '+b.id+'.'+port);visit(map.get(id)!);}
  visiting.delete(b.id);done.add(b.id);order.push(b);
 }
 for(const b of p.blocks)visit(b);
 const arg=(b:Block,port:string)=>'v_'+incoming.get(b.id+':'+port);
 const sensorCode=p.blocks.flatMap(b=>isSensor(b.kind)?[sensorCpp(b.kind,b.id,b.pin,b.interval!)]:[]);
 const setup=p.blocks.filter(b=>usesPin(b.kind)&&b.kind!=='adc'&&!isSensor(b.kind)).map(b=>'  pinMode('+b.pin+', '+(b.kind==='input'?'INPUT':'OUTPUT')+');');
 const periph=p.blocks.flatMap(b=>isPeripheral(b.kind)?[peripheralCpp(b as Block&{kind:PeripheralKind},port=>arg(b,port),p.blocks.filter(x=>x.kind===b.kind).indexOf(b),p.blocks.filter(x=>x.kind==='pwm').length)]:[]);
 if(periph.some(x=>x.spi))setup.push('  SPI.begin();');
 setup.push(...periph.flatMap(x=>x.setup));
 const state=p.blocks.flatMap(b=>b.kind==='pid'?['static StudioPID pid_'+b.id+' = {};']:b.kind==='counterUD'?['static int32_t ud_'+b.id+' = 0;','static bool up_'+b.id+' = false, down_'+b.id+' = false;']:isSignal(b.kind)?['static StudioSignal sg_'+b.id+' = {false,0,0,0};']:isStateful(b.kind)?['static StudioState st_'+b.id+' = {false,false,0};']:b.kind==='timer'?['static uint32_t started_'+b.id+' = 0;', 'static bool running_'+b.id+' = false;']:b.kind==='counter'?['static uint32_t count_'+b.id+' = 0;', 'static bool prev_'+b.id+' = false;']:b.kind==='i2cPort'?['static int16_t i2c_w_'+b.id+' = -1;']:b.kind==='i2cText'?['static char txt_last_'+b.id+'['+(b.screen!.width+1)+'] = "";','static uint32_t txt_t_'+b.id+' = 0;','static bool txt_s_'+b.id+' = false;']:b.kind==='i2cRead'?['static double i2c_v_'+b.id+' = 0;','static uint32_t i2c_t_'+b.id+' = 0;','static bool i2c_s_'+b.id+' = false;']:[]);
 const fast=new Map(p.blocks.filter(b=>isFastKind(b.kind)).map(b=>[b.id,fastCpp(b as Block&{kind:FastKind},port=>arg(b,port))]));
 state.push(...[...fast.values()].flatMap(f=>f.state));
 const body=order.map(b=>{const v='  bool v_'+b.id+' = ';if(fast.has(b.id))return fast.get(b.id)!.body;if(isPeripheral(b.kind))return peripheralCpp(b as Block&{kind:PeripheralKind},port=>arg(b,port)).body;if(isVarKind(b.kind))return varBlockCpp(b.id,b.kind,varByName.get(b.variable!)!,isVarKind(b.kind)&&!varKinds[b.kind].read?arg(b,'a'):'');if(isSensor(b.kind))return sensorCpp(b.kind,b.id,b.pin,b.interval!).body;if(b.kind==='pid')return '  double v_'+b.id+' = '+pidCpp('pid_'+b.id,arg(b,'a'),arg(b,'b'),b.interval!,pidConfig(b.pid))+';';if(b.kind==='counterUD')return '  if ('+arg(b,'reset')+') ud_'+b.id+'=0; else if(('+arg(b,'a')+'&&!up_'+b.id+')!=('+arg(b,'b')+'&&!down_'+b.id+')) { if('+arg(b,'a')+'&&!up_'+b.id+'&&ud_'+b.id+'<INT32_MAX) ++ud_'+b.id+'; else if('+arg(b,'b')+'&&!down_'+b.id+'&&ud_'+b.id+'>INT32_MIN) --ud_'+b.id+'; } up_'+b.id+'='+arg(b,'a')+'; down_'+b.id+'='+arg(b,'b')+'; double v_'+b.id+'=ud_'+b.id+';';if(isSignal(b.kind)){return '  double v_'+b.id+'; { '+signalCpp(b.kind,arg(b,'a'),'sg_'+b.id,b.interval!)+' v_'+b.id+' = studio_finite(q); }';}if(isStateful(b.kind)){const d=statefulBlocks[b.kind];return '  bool v_'+b.id+'; { '+d.cpp(arg(b,'a'),arg(b,'b'),'st_'+b.id,b.interval??1)+' v_'+b.id+' = q; }';}if(b.kind==='analogCalibrated')return '  double v_'+b.id+' = studio_finite('+analogCpp(arg(b,'a'),b.calibration??analogPresets.percent)+');';if(isExtra(b.kind)){const d=extraBlocks[b.kind];const expr=d.cpp(arg(b,'a'),arg(b,'b'));return d.output==='bool'?v+'('+expr+');':'  double v_'+b.id+' = studio_finite('+expr+');';}switch(b.kind){
 case 'uiBool':return v+hooks.uiInputs![b.id]+';';
 case 'uiNumber':return '  double v_'+b.id+' = '+hooks.uiInputs![b.id]+';';
 case 'input':return v+'digitalRead('+b.pin+') == HIGH;';
 case 'constant':return v+String(b.value)+';';
 case 'not':return v+'!'+arg(b,'a')+';';
 case 'and':return v+arg(b,'a')+' && '+arg(b,'b')+';';
 case 'or':return v+arg(b,'a')+' || '+arg(b,'b')+';';
 case 'xor':return v+arg(b,'a')+' != '+arg(b,'b')+';';
 case 'adc':return '  double v_'+b.id+' = studio_adc('+b.pin+');';
 case 'number':return '  double v_'+b.id+' = '+String(b.number)+';';
 case 'add':case 'subtract':case 'multiply':return '  double v_'+b.id+' = '+arg(b,'a')+({add:' + ',subtract:' - ',multiply:' * '}[b.kind])+arg(b,'b')+';';
 case 'greater':return v+arg(b,'a')+' > '+arg(b,'b')+';';
 case 'pwm':return '  studio_pwm('+b.pin+', (int)constrain('+arg(b,'a')+', 0.0, 255.0));';
 case 'timer':return [
 '  if (!'+arg(b,'a')+') running_'+b.id+' = false;',
 '  else if (!running_'+b.id+') { started_'+b.id+' = millis(); running_'+b.id+' = true; }',
 v+'running_'+b.id+' && (uint32_t)(millis() - started_'+b.id+') >= '+b.interval+'UL;'].join('\n');
 case 'counter':return [
 '  if ('+arg(b,'a')+' && !prev_'+b.id+' && count_'+b.id+' < UINT32_MAX) ++count_'+b.id+';',
 '  prev_'+b.id+' = '+arg(b,'a')+';',
 '  double v_'+b.id+' = count_'+b.id+';'].join('\n');
 case 'output':return '  digitalWrite('+b.pin+', '+arg(b,'a')+' ? HIGH : LOW);';
 case 'i2cText':{const t=b.screen!,ti=tfts.findIndex(d=>d.id===b.device);if(ti>=0)return '  if (!txt_s_'+b.id+' || (uint32_t)(studio_now - txt_t_'+b.id+') >= '+b.interval+'UL) {\n'+displayTextCpp(t,arg(b,'a'))+'\n    txt_s_'+b.id+' = true; txt_t_'+b.id+' = studio_now;\n    if (strcmp(line, txt_last_'+b.id+') != 0) { strcpy(txt_last_'+b.id+', line); '+tftPrint(ti,t)+' }\n  }';const n='studio_i2c_'+i2cCfg!.devices.findIndex(d=>d.id===b.device);return '  if ('+n+'_ready && (!txt_s_'+b.id+' || (uint32_t)(studio_now - txt_t_'+b.id+') >= '+b.interval+'UL)) {\n'+displayTextCpp(t,arg(b,'a'))+'\n    txt_s_'+b.id+' = true; txt_t_'+b.id+' = studio_now;\n    if (strcmp(line, txt_last_'+b.id+') != 0) { strcpy(txt_last_'+b.id+', line); '+n+'.print('+t.col+', '+t.row+', line); }\n  }';}
 case 'i2cPort':{const n='studio_i2c_'+i2cCfg!.devices.findIndex(d=>d.id===b.device);return '  { const uint8_t v = (uint8_t)('+I2C_PORT_BITS.map((k,i)=>'('+arg(b,k)+' ? '+(1<<i)+' : 0)').join(' | ')+'); if ('+n+'_ready && v != i2c_w_'+b.id+') { i2c_w_'+b.id+' = v; if (!'+n+'.write(v)) i2c_w_'+b.id+' = -1; } }';}
 case 'sensorOk':return v+'valid_'+b.device+';';
 case 'i2cRead':return '  if (!i2c_s_'+b.id+' || (uint32_t)(studio_now - i2c_t_'+b.id+') >= '+b.interval+'UL) { i2c_s_'+b.id+' = true; i2c_t_'+b.id+' = studio_now; const double r = '+i2cReadName(i2cCfg!,b.device!,b.measurement!)+'(); if (isfinite(r)) i2c_v_'+b.id+' = r; }\n  double v_'+b.id+' = i2c_v_'+b.id+';';
 }});
 // Live debugging: watched blocks get an index; their value can be forced right after it is
 // computed, and the end of loop() snapshots them (see debugFirmware.ts).
 const watched=hooks.debug?order.filter(b=>outputType(b.kind)!==null||b.kind==='output'||b.kind==='pwm'):[];
 const dbg=hooks.debug?debugCpp(watched,projectSignature(p)):null;
 // Web panel: needs the device secrets (Wi-Fi, passwords), which never live in the project file.
 if(p.web)validateWeb(p);
 if(p.ble)validateBle(p);
 const linkCfg=validateLinkBlocks(p);
 const link=linkCfg&&p.blocks.some(b=>isLinkKind(b.kind))?linkFirmware(linkCfg,p.blocks.filter(b=>isLinkKind(b.kind)),arg):null;
 if(link)order.forEach((b,k)=>{if(isLinkKind(b.kind))body[k]=link.body(b);});
 const mbCfg=validateModbusBlocks(p);
 const mb=mbCfg&&p.blocks.some(b=>isModbusKind(b.kind))?modbusFirmware(mbCfg,p.blocks.filter(b=>isModbusKind(b.kind)),arg):null;
 if(mb)order.forEach((b,k)=>{if(isModbusKind(b.kind))body[k]=mb.body(b);});
 // Custom modules: user C++ from templates (customModules.ts).
 const modules=validateModuleBlocks(p);
 const mod=modules.length?moduleFirmware(modules,arg):null;
 if(mod)order.forEach((b,k)=>{if(isModuleKind(b.kind))body[k]=mod.body(b);});
 const web=p.web?webPanelCpp(p.web,p.variables??[],validateWebSecrets(hooks.web,p.web),p.blocks.filter(b=>b.kind==='output'||b.kind==='pwm').map(b=>({pin:b.pin,pwm:b.kind==='pwm'}))):null;
 // BLE panel: the passkey is a device secret too.
 const ble=p.ble?bleFirmware(p.ble,p.variables??[],validateBlePasskey(hooks.web?.blePasskey)):null;
 if(dbg)order.forEach((b,k)=>{
  const i=watched.indexOf(b);if(i<0)return;
  if(b.kind==='output')body[k]='  bool dbg_pin_'+b.id+' = '+arg(b,'a')+';\n  DBG_FORCE('+i+', dbg_pin_'+b.id+');\n  digitalWrite('+b.pin+', dbg_pin_'+b.id+' ? HIGH : LOW);';
  else if(b.kind==='pwm')body[k]='  double dbg_pin_'+b.id+' = constrain('+arg(b,'a')+', 0.0, 255.0);\n  DBG_FORCE('+i+', dbg_pin_'+b.id+');\n  studio_pwm('+b.pin+', (int)constrain(dbg_pin_'+b.id+', 0.0, 255.0));';
  else body[k]+='\n  DBG_FORCE('+i+', v_'+b.id+');';
 });
 return ['#include <Arduino.h>','#include <math.h>',...new Set(sensorCode.flatMap(s=>s.includes)),...(periph.some(x=>x.spi)?['#include <SPI.h>']:[]),...new Set(periph.flatMap(x=>x.includes??[])),...(i2c?.includes??[]),...tft.includes,'#if defined(ESP8266) || defined(ARDUINO_ARCH_AVR)','#define STUDIO_ADC_MAX 1023.0','#else','#define STUDIO_ADC_MAX 4095.0','#endif','#if defined(__AVR_ATtiny25__) || defined(__AVR_ATtiny45__) || defined(__AVR_ATtiny85__)','// ATTinyCore reads ADC channels: PB2 = A1, PB4 = A2, PB3 = A3.','#define STUDIO_ADC_CH(p) ((p) == 2 ? A1 : (p) == 4 ? A2 : A3)','#else','#define STUDIO_ADC_CH(p) (p)','#endif','static inline double studio_adc(int pin) { return analogRead(STUDIO_ADC_CH(pin)) * (4095.0 / STUDIO_ADC_MAX); }','static inline void studio_pwm(int pin, int value) { analogWrite(pin, value); }','struct StudioState { bool prev; bool q; uint32_t start; };','struct StudioSignal { bool ready; uint32_t last; uint32_t phase; double value; uint8_t count; double samples[5]; };','static inline void studio_phase(StudioSignal &s,uint32_t now,uint32_t period){ if(s.ready) s.phase=(s.phase+(uint32_t)(now-s.last)%period)%period; else s.ready=true; s.last=now; }','static inline void studio_window_push(StudioSignal &s,double a,uint32_t now,uint32_t period){if(!s.ready||(uint32_t)(now-s.last)>=period){s.ready=true;s.last=now;if(s.count<5)s.samples[s.count++]=a;else{for(uint8_t i=1;i<5;i++)s.samples[i-1]=s.samples[i];s.samples[4]=a;}}}','static inline double studio_finite(double n) { return isfinite(n) ? n : 0.0; }',pidRuntime,varHelpers,...(hooks.includes??[]),...(web?.includes??[]),...(ble?.includes??[]),...(link?.includes??[]),...(mb?.includes??[]),...(mod?.includes??[]),...state,...new Set(periph.flatMap(x=>x.runtime?[x.runtime]:[])),...varGlobals(variables),...periph.flatMap(x=>x.globals),...new Set(sensorCode.flatMap(s=>s.globals)),...(i2c?.globals??[]),...tft.globals,...(hooks.globals??[]),...(dbg?.globals??[]),...(web?.globals??[]),...(ble?.globals??[]),...(link?.globals??[]),...(mb?.globals??[]),...(mod?.globals??[]),'void setup() {','#if defined(ARDUINO_ARCH_RP2040)','  analogReadResolution(12);','#endif','#ifdef ESP8266','  analogWriteRange(255);','#endif',...setup,...(i2c?.setup??[]),...tft.setup,...new Set(sensorCode.flatMap(s=>s.setup)),...(dbg?.setup??[]),...(web?.setup??[]),...(ble?.setup??[]),...(link?.setup??[]),...(mb?.setup??[]),...(mod?.setup??[]),...(hooks.setup??[]),'}','void loop() {','  const uint32_t studio_now = millis();',...(link?.loop??[]),...(mb?.loop??[]),...(mod?.loop??[]),...varSnapshots(variables,reads),...body,...(dbg?.capture??[]),...(web?.loop??[]),...(ble?.loop??[]),...(hooks.loop??[]),'}',''].join('\n');
}
