import {useCallback,useState} from 'react';
import {createHistory,commit,undo as undoStep,redo as redoStep,type History} from './history';

/**
 * Editor document with undo/redo. Every change goes through `update`; passing the same `key`
 * for consecutive changes (dragging, typing into one note) merges them into one undo step.
 * `dirty` compares with the last saved or opened document by reference, so undoing back to
 * the saved state clears it.
 */
export function useDocument<T>(init:()=>T){
 const [h,setH]=useState<History<T>>(()=>createHistory(init()));
 const [saved,setSaved]=useState<T>(()=>h.present);
 const update=useCallback((fn:(d:T)=>T,key?:string)=>setH(old=>commit(old,fn(old.present),{key})),[]);
 const reset=useCallback((d:T)=>{setH(createHistory(d));setSaved(d);},[]);
 const markSaved=useCallback((d:T)=>setSaved(d),[]);
 const undo=useCallback(()=>setH(undoStep),[]);
 const redo=useCallback(()=>setH(redoStep),[]);
 return {doc:h.present,update,undo,redo,reset,markSaved,canUndo:h.past.length>0,canRedo:h.future.length>0,dirty:h.present!==saved};
}

export const AUTOSAVE_KEY='payalnik.autosave';
/** Browser storage can be missing or full (private mode, quota); autosave must never break editing. */
export function readAutosave():string|null{try{return localStorage.getItem(AUTOSAVE_KEY);}catch{return null;}}
export function writeAutosave(text:string){try{localStorage.setItem(AUTOSAVE_KEY,text);}catch{/* storage unavailable */}}
export function clearAutosave(){try{localStorage.removeItem(AUTOSAVE_KEY);}catch{/* storage unavailable */}}

/** Keyboard shortcuts must not fire while the user types into a field. */
export const isTypingTarget=(t:EventTarget|null)=>t instanceof HTMLElement&&(t.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(t.tagName));
