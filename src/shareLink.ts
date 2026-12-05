/**
 * Project by link: the project file is deflate-compressed and put into the URL fragment
 * (#p=…), so it never reaches a server — the page decodes it in the browser. Works in the web
 * version on GitHub Pages; the desktop app makes links to that same address.
 */
export const WEB_APP_URL='https://payalo64.github.io/Payalnik-Studio-IDE/';
export const LINK_PREFIX='#p=';
/** Links longer than this may be cut by messengers and mail clients. */
export const LINK_WARN=8000;
export const LINK_MAX=200000;

const toB64Url=(bytes:Uint8Array)=>{let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const fromB64Url=(s:string)=>{if(!/^[A-Za-z0-9_-]*$/.test(s))throw Error('Invalid project link');const b=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((s.length+3)%4));return Uint8Array.from(b,c=>c.charCodeAt(0));};
async function pipe(bytes:Uint8Array,stream:CompressionStream|DecompressionStream,limit=Infinity){
 const out=new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
 const reader=out.body!.getReader(),chunks:Uint8Array[]=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('Invalid project link');}chunks.push(value);}
 const all=new Uint8Array(size);let at=0;for(const c of chunks){all.set(c,at);at+=c.length;}return all;
}
/** «#p=…» fragment for a serialized project file. */
export async function projectFragment(fileText:string){return LINK_PREFIX+toB64Url(await pipe(new TextEncoder().encode(fileText),new CompressionStream('deflate-raw')));}
export const projectLink=async(fileText:string)=>WEB_APP_URL+await projectFragment(fileText);
/** Project file text from a «#p=…» fragment (null when the fragment is something else). */
export async function projectFromFragment(hash:string):Promise<string|null>{
 if(!hash.startsWith(LINK_PREFIX))return null;
 const data=hash.slice(LINK_PREFIX.length);
 if(data.length>LINK_MAX)throw Error('Invalid project link');
 try{return new TextDecoder('utf-8',{fatal:true}).decode(await pipe(fromB64Url(data),new DecompressionStream('deflate-raw'),2_000_000));}
 catch{throw Error('Invalid project link');}
}
