// Mirrors src-tauri/src/firmware_config.rs so CI smoke builds resolve sensor
// libraries exactly like the desktop build does.
const fs=require('node:fs'),path=require('node:path');
const LIB_DEPS_KEY='lib_deps =\n';
const table=fs.readFileSync(path.join(__dirname,'..','src-tauri','firmware','sensor_deps.txt'),'utf8')
 .split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#')).map(l=>{
  const i=l.indexOf('|');if(i<0)throw Error('Invalid sensor_deps.txt line: '+l);
  return {header:l.slice(0,i).trim(),spec:l.slice(i+1).trim()};
 });
function sensorDependencies(code){
 const lines=code.split(/\r?\n/).map(l=>l.trim()),deps=[];
 for(const {header,spec} of table)if(lines.includes('#include <'+header+'>')&&!deps.includes(spec))deps.push(spec);
 return deps;
}
function addLibDeps(cfg,deps){
 cfg=cfg.replaceAll('\r\n','\n');
 if(!deps.length)return cfg;
 const lines=deps.map(d=>'    '+d+'\n').join('');
 const i=cfg.indexOf(LIB_DEPS_KEY);
 if(i>=0)return cfg.slice(0,i+LIB_DEPS_KEY.length)+lines+cfg.slice(i+LIB_DEPS_KEY.length);
 return (cfg.endsWith('\n')?cfg:cfg+'\n')+LIB_DEPS_KEY+lines;
}
module.exports={sensorDependencies,addLibDeps};
