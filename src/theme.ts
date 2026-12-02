import {useEffect,useState} from 'react';

/** Interface colour theme: dark (default), light, or whatever the operating system uses. */
export type ThemeChoice='dark'|'light'|'system';
const KEY='payalnik.theme';
export const THEME_LABEL:Record<ThemeChoice,string>={dark:'Темна тема',light:'Світла тема',system:'Тема системи'};
export const nextTheme=(t:ThemeChoice):ThemeChoice=>t==='dark'?'light':t==='light'?'system':'dark';
export function storedTheme():ThemeChoice{try{const v=localStorage.getItem(KEY);return v==='light'||v==='system'?v:'dark';}catch{return 'dark';}}
export const resolveTheme=(t:ThemeChoice,systemDark:boolean):'dark'|'light'=>t==='system'?(systemDark?'dark':'light'):t;

/** Applies the theme to <html data-theme> and remembers the choice. */
export function useTheme():[ThemeChoice,'dark'|'light',(t:ThemeChoice)=>void]{
 const [choice,setChoice]=useState<ThemeChoice>(storedTheme);
 const query=typeof window!=='undefined'&&window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
 const [systemDark,setSystemDark]=useState(()=>query?.matches??true);
 useEffect(()=>{if(!query)return;const h=(e:MediaQueryListEvent)=>setSystemDark(e.matches);query.addEventListener('change',h);return()=>query.removeEventListener('change',h);},[]);
 const mode=resolveTheme(choice,systemDark);
 useEffect(()=>{document.documentElement.dataset.theme=mode;},[mode]);
 const set=(t:ThemeChoice)=>{setChoice(t);try{localStorage.setItem(KEY,t);}catch{/* storage may be unavailable */}};
 return [choice,mode,set];
}
