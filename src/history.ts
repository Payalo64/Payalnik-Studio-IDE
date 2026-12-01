/**
 * Undo/redo history for the editor document. Pure functions, so the behaviour is unit-tested
 * without React; `useDocument` in editorState.ts wires it to component state.
 */
export type History<T>={past:T[];present:T;future:T[];lastKey?:string;lastAt?:number};
export const HISTORY_LIMIT=200;
/** Consecutive commits with the same key inside this window merge into one undo step (dragging a block). */
export const COALESCE_MS=600;
export type CommitOptions={key?:string;now?:number};

export const createHistory=<T>(present:T):History<T>=>({past:[],present,future:[]});

export function commit<T>(h:History<T>,next:T,opts:CommitOptions={}):History<T>{
 if(Object.is(next,h.present))return h;
 const now=opts.now??Date.now();
 const merge=opts.key!==undefined&&opts.key===h.lastKey&&h.lastAt!==undefined&&now-h.lastAt<=COALESCE_MS;
 const past=merge?h.past:[...h.past,h.present].slice(-HISTORY_LIMIT);
 return {past,present:next,future:[],lastKey:opts.key,lastAt:now};
}

export function undo<T>(h:History<T>):History<T>{
 if(!h.past.length)return h;
 return {past:h.past.slice(0,-1),present:h.past[h.past.length-1],future:[h.present,...h.future]};
}

export function redo<T>(h:History<T>):History<T>{
 if(!h.future.length)return h;
 return {past:[...h.past,h.present].slice(-HISTORY_LIMIT),present:h.future[0],future:h.future.slice(1)};
}
