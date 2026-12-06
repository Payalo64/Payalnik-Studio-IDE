import {useCallback,useEffect,useRef,useState,type ReactElement} from 'react';
import {tr} from './i18n';

type Pending={text:string;ok:string;resolve:(v:boolean)=>void};
/**
 * In-app confirmation instead of window.confirm, whose Tauri webview dialog is titled with the
 * internal origin ("tauri.localhost"). Returns ask(text) → Promise<boolean> and the dialog element.
 */
export function useConfirm():[(text:string,ok?:string)=>Promise<boolean>,ReactElement|null]{
 const [pending,setPending]=useState<Pending|null>(null);
 const okRef=useRef<HTMLButtonElement>(null);
 const ask=useCallback((text:string,ok=tr('Продовжити'))=>new Promise<boolean>(resolve=>setPending({text,ok,resolve})),[]);
 const close=(v:boolean)=>{pending?.resolve(v);setPending(null);};
 useEffect(()=>{if(!pending)return;okRef.current?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();close(false);}};window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);});
 const el=pending?<div className="confirm-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close(false);}}>
  <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-text">
   <p id="confirm-text">{pending.text}</p>
   <div className="confirm-actions"><button onClick={()=>close(false)}>{tr('Скасувати')}</button><button ref={okRef} className="primary" onClick={()=>close(true)}>{pending.ok}</button></div>
  </div></div>:null;
 return [ask,el];
}
