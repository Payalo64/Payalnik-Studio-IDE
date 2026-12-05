import {EN} from './locales/en';

/**
 * Interface language. Ukrainian is the source language: every user-visible string in the code is
 * Ukrainian and goes through tr(); English comes from src/locales/en.ts, keyed by the Ukrainian
 * text (gettext style), so an untranslated string falls back to Ukrainian, never to a key name.
 * There is deliberately no Russian locale.
 */
export type Lang='uk'|'en';
export const LANGS:Record<Lang,string>={uk:'Українська',en:'English'};
const KEY='payalnik.lang';
let current:Lang=(()=>{try{return localStorage.getItem(KEY)==='en'?'en':'uk';}catch{return 'uk';}})();
export const getLang=()=>current;
export function setLang(l:Lang){current=l;try{localStorage.setItem(KEY,l);}catch{/* storage may be unavailable */}if(typeof document!=='undefined')document.documentElement.lang=l;}
/** Translates a Ukrainian string; {0}, {1}… are replaced by the arguments. */
export function tr(uk:string,...args:(string|number)[]):string{
 const text=current==='en'?EN[uk]??uk:uk;
 return args.length?text.replace(/\{(\d+)\}/g,(m,i)=>i<args.length?String(args[Number(i)]):m):text;
}
