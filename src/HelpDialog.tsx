import {useState} from 'react';
import type {Kind} from './core';
import {blockHelp,type HelpLang} from './blockHelp';
import type {Example} from './examples';

const TEXT={
 uk:{title:'Довідка',what:'Призначення',inputs:'Входи',output:'Вихід',wiring:'Підключення',pitfalls:'Типові помилки',note:'Примітка',example:'Приклад',open:'Відкрити приклад',close:'Закрити',none:'немає',bool:'логічний',number:'число'},
 en:{title:'Help',what:'Purpose',inputs:'Inputs',output:'Output',wiring:'Wiring',pitfalls:'Common mistakes',note:'Note',example:'Example',open:'Open example',close:'Close',none:'none',bool:'boolean',number:'number'},
};
/** F1 reference for a block (Ukrainian, English on request), with a link to an example project. */
export function HelpDialog({kind,name,onClose,onExample}:{kind:Kind;name:string;onClose:()=>void;onExample:(e:Example)=>void}){
 const [lang,setLang]=useState<HelpLang>(()=>{try{return localStorage.getItem('payalnik.helpLang')==='en'?'en':'uk';}catch{return 'uk';}});
 const h=blockHelp(kind,lang),t=TEXT[lang];
 const choose=(l:HelpLang)=>{setLang(l);try{localStorage.setItem('payalnik.helpLang',l);}catch{/* storage may be unavailable */}};
 const kindName=(k:'bool'|'number'|null)=>k===null?t.none:t[k];
 return <div className="modal-backdrop" role="presentation" onClick={onClose}>
  <div className="modal help" role="dialog" aria-modal="true" aria-label={t.title+': '+name} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape')onClose();}}>
   <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
    <h2>{name}</h2>
    <span><button className={lang==='uk'?'active':''} aria-pressed={lang==='uk'} onClick={()=>choose('uk')}>UA</button><button className={lang==='en'?'active':''} aria-pressed={lang==='en'} onClick={()=>choose('en')}>EN</button></span>
   </div>
   <dl>
    <dt>{t.what}</dt><dd>{h.what}</dd>
    <dt>{t.inputs}</dt><dd>{h.inputs??(h.ports.length?h.ports.join(', ')+' — '+kindName(h.inputType):t.none)}</dd>
    <dt>{t.output}</dt><dd>{h.output??kindName(h.outputType)}</dd>
    {h.wiring&&<><dt>{t.wiring}</dt><dd>{h.wiring}</dd></>}
    {h.note&&<><dt>{t.note}</dt><dd>{h.note}</dd></>}
    {h.pitfalls&&<><dt>{t.pitfalls}</dt><dd>{h.pitfalls}</dd></>}
    {h.example&&<><dt>{t.example}</dt><dd>{lang==='uk'?h.example.title:h.example.en} <button onClick={()=>onExample(h.example!)}>{t.open}</button></dd></>}
   </dl>
   <button autoFocus onClick={onClose}>{t.close}</button>
  </div>
 </div>;
}
