// Mirrors display_ini() in src-tauri/src/firmware_config.rs so CI builds every LCDWiki display board
// with exactly the PlatformIO config the desktop app writes.
const fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'..','src-tauri','firmware');
const rows=fs.readFileSync(path.join(dir,'display_boards.txt'),'utf8').split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#')).map(l=>{
 const f=l.split('|').map(x=>x.trim());if(f.length!==5)throw Error('Invalid display_boards.txt line: '+l);
 return {id:f[0],width:Number(f[1]),height:Number(f[2]),title:f[3],flags:f[4].split(/\s+/).filter(Boolean)};
});
function displayIni(id){
 const row=rows.find(r=>r.id===id);if(!row)return null;
 let ini=fs.readFileSync(path.join(dir,'lcdwiki_platformio.ini'),'utf8').replaceAll('\r\n','\n');
 if(!ini.endsWith('\n'))ini+='\n';
 for(const flag of row.flags){
  const [name,value='']=flag.split(/=(.*)/s);
  if(!/^[A-Z0-9_]+$/.test(name)||!/^[A-Za-z0-9-]*$/.test(value))return null;
  ini+='    -D '+flag+'\n';
 }
 return ini;
}
module.exports={displayBoards:rows,displayIni};
