/** Canvas layout choices kept per browser: the minimap, the bottom (build) panel and its height. */
export type LayoutPrefs={minimap:boolean;footer:boolean;footerVh:number};
const KEY='payalnik.layout';
/** Height of the build panel in % of the window, dragged by its top edge. */
export const FOOTER_MIN=12,FOOTER_MAX=70;
export const clampFooter=(vh:number)=>Number.isFinite(vh)?Math.round(Math.min(FOOTER_MAX,Math.max(FOOTER_MIN,vh))):FOOTER_MIN;
/** On small screens (a 768-px laptop) the minimap starts hidden and the build panel lower, so the
 * scheme keeps most of the window. */
export const defaultLayout=(height:number):LayoutPrefs=>({minimap:height>=860,footer:true,footerVh:height<900?26:35});
export function readLayout(height:number):LayoutPrefs{
 const d=defaultLayout(height);
 try{const v=JSON.parse(localStorage.getItem(KEY)??'null');if(v&&typeof v==='object')return {minimap:typeof v.minimap==='boolean'?v.minimap:d.minimap,footer:typeof v.footer==='boolean'?v.footer:d.footer,footerVh:typeof v.footerVh==='number'?clampFooter(v.footerVh):d.footerVh};}catch{/* storage unavailable */}
 return d;
}
export function writeLayout(p:LayoutPrefs){try{localStorage.setItem(KEY,JSON.stringify(p));}catch{/* storage unavailable */}}
