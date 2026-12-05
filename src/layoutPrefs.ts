/** Canvas layout choices kept per browser: the minimap and the bottom (build) panel. */
export type LayoutPrefs={minimap:boolean;footer:boolean};
const KEY='payalnik.layout';
/** On small screens (a 768-px laptop) the minimap starts hidden so it does not cover blocks. */
export const defaultLayout=(height:number):LayoutPrefs=>({minimap:height>=860,footer:true});
export function readLayout(height:number):LayoutPrefs{
 const d=defaultLayout(height);
 try{const v=JSON.parse(localStorage.getItem(KEY)??'null');if(v&&typeof v==='object')return {minimap:typeof v.minimap==='boolean'?v.minimap:d.minimap,footer:typeof v.footer==='boolean'?v.footer:d.footer};}catch{/* storage unavailable */}
 return d;
}
export function writeLayout(p:LayoutPrefs){try{localStorage.setItem(KEY,JSON.stringify(p));}catch{/* storage unavailable */}}
