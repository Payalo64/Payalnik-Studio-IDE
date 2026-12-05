import {describe,expect,it} from 'vitest';
import {defaultLayout,readLayout,writeLayout} from './layoutPrefs';

describe('canvas layout preferences',()=>{
 it('hides the minimap on small laptop screens by default',()=>{
  expect(defaultLayout(768)).toEqual({minimap:false,footer:true});
  expect(defaultLayout(1080)).toEqual({minimap:true,footer:true});
 });
 it('keeps what the person chose and ignores broken values',()=>{
  const store=new Map<string,string>();
  (globalThis as {localStorage?:unknown}).localStorage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);}};
  expect(readLayout(1080)).toEqual({minimap:true,footer:true});
  writeLayout({minimap:false,footer:false});
  expect(readLayout(1080)).toEqual({minimap:false,footer:false});
  store.set('payalnik.layout','{"minimap":"yes"}');
  expect(readLayout(700)).toEqual({minimap:false,footer:true});
  store.set('payalnik.layout','not json');
  expect(readLayout(1080)).toEqual({minimap:true,footer:true});
  delete (globalThis as {localStorage?:unknown}).localStorage;
 });
});
