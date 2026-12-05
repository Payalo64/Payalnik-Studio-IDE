// Mirrors src-tauri/src/firmware_config.rs so CI smoke builds resolve sensor
// libraries exactly like the desktop build does.
const fs=require('node:fs'),path=require('node:path');
const LIB_DEPS_KEY='lib_deps =\n';
const table=fs.readFileSync(path.join(__dirname,'..','src-tauri','firmware','sensor_deps.txt'),'utf8')
 .split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#')).map(l=>{
  const f=l.split('|').map(x=>x.trim());if(f.length<2||f.length>3)throw Error('Invalid sensor_deps.txt line: '+l);
  return {header:f[0],spec:f[1],platforms:f[2]?f[2].split(',').map(x=>x.trim()):null};
 });
function sensorDependencies(code,platform=''){
 platform=platform.split('@')[0];
 const lines=code.split(/\r?\n/).map(l=>l.trim()),deps=[];
 for(const {header,spec,platforms} of table)if((!platforms||platforms.includes(platform))&&lines.includes('#include <'+header+'>')&&!deps.includes(spec))deps.push(spec);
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
