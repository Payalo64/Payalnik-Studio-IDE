/**
 * Minimal ZIP writer (stored, no compression) for small multi-file exports such as the Wokwi
 * project. Names are UTF-8 (general-purpose flag bit 11); every archive opens in Windows Explorer,
 * macOS Archive Utility, unzip and wokwi.com's upload.
 */
const CRC_TABLE=(()=>{
 const t=new Uint32Array(256);
 for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}
 return t;
})();
export function crc32(data:Uint8Array):number{
 let c=0xffffffff;
 for(const b of data)c=CRC_TABLE[(c^b)&255]^(c>>>8);
 return (c^0xffffffff)>>>0;
}
export type ZipEntry={name:string;data:string|Uint8Array};
export const ZIP_MAX_ENTRY=16*1024*1024;

function dosTime(d:Date):{time:number;date:number}{
 const year=Math.min(Math.max(d.getFullYear(),1980),2107);
 return {time:(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),date:((year-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate()};
}

export function zipStore(entries:ZipEntry[],when=new Date()):Uint8Array{
 const enc=new TextEncoder(),{time,date}=dosTime(when),names=new Set<string>();
 const files=entries.map(e=>{
  if(!e.name||e.name.startsWith('/')||e.name.split('/').some(s=>s==='..'||s==='')||e.name.includes('\\'))throw Error('Invalid file name in archive: '+e.name);
  if(names.has(e.name))throw Error('Duplicate file name in archive: '+e.name);
  names.add(e.name);
  const data=typeof e.data==='string'?enc.encode(e.data):e.data;
  if(data.length>ZIP_MAX_ENTRY)throw Error('File too large for archive: '+e.name);
  return {name:enc.encode(e.name),data,crc:crc32(data)};
 });
 const localSize=files.reduce((s,f)=>s+30+f.name.length+f.data.length,0);
 const centralSize=files.reduce((s,f)=>s+46+f.name.length,0);
 const out=new Uint8Array(localSize+centralSize+22),v=new DataView(out.buffer);
 let at=0;const offsets:number[]=[];
 const header=(sig:number,f:typeof files[number],central:boolean)=>{
  v.setUint32(at,sig,true);at+=4;
  if(central){v.setUint16(at,20,true);at+=2;}
  v.setUint16(at,20,true);v.setUint16(at+2,0x0800,true);v.setUint16(at+4,0,true);
  v.setUint16(at+6,time,true);v.setUint16(at+8,date,true);v.setUint32(at+10,f.crc,true);
  v.setUint32(at+14,f.data.length,true);v.setUint32(at+18,f.data.length,true);
  v.setUint16(at+22,f.name.length,true);v.setUint16(at+24,0,true);at+=26;
 };
 for(const f of files){
  offsets.push(at);header(0x04034b50,f,false);
  out.set(f.name,at);at+=f.name.length;out.set(f.data,at);at+=f.data.length;
 }
 const centralStart=at;
 files.forEach((f,i)=>{
  header(0x02014b50,f,true);
  // comment length, disk number, internal and external attributes, local header offset
  v.setUint16(at,0,true);v.setUint16(at+2,0,true);v.setUint16(at+4,0,true);v.setUint32(at+6,0,true);v.setUint32(at+10,offsets[i],true);at+=14;
  out.set(f.name,at);at+=f.name.length;
 });
 v.setUint32(at,0x06054b50,true);v.setUint16(at+4,0,true);v.setUint16(at+6,0,true);
 v.setUint16(at+8,files.length,true);v.setUint16(at+10,files.length,true);
 v.setUint32(at+12,at-centralStart,true);v.setUint32(at+16,centralStart,true);v.setUint16(at+20,0,true);
 return out;
}
