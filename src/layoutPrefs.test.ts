import {describe,expect,it} from 'vitest';
import {clampFooter,defaultLayout,readLayout,writeLayout} from './layoutPrefs';

describe('canvas layout preferences',()=>{
 it('hides the minimap on small laptop screens by default',()=>{
  expect(defaultLayout(768)).toEqual({minimap:false,footer:true,footerVh:26});
  expect(defaultLayout(1080)).toEqual({minimap:true,footer:true,footerVh:35});
 });
 it('keeps what the person chose and ignores broken values',()=>{
  const store=new Map<string,string>();
  (globalThis as {localStorage?:unknown}).localStorage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);}};
  expect(readLayout(1080)).toEqual({minimap:true,footer:true,footerVh:35});
  writeLayout({minimap:false,footer:false,footerVh:50});
  expect(readLayout(1080)).toEqual({minimap:false,footer:false,footerVh:50});
  store.set('payalnik.layout','{"minimap":true,"footer":true}');
  expect(readLayout(700).footerVh).toBe(26);
  store.set('payalnik.layout','{"footerVh":500}');
  expect(readLayout(700).footerVh).toBe(70);
  store.set('payalnik.layout','{"minimap":"yes"}');
  expect(readLayout(700)).toEqual({minimap:false,footer:true,footerVh:26});
  store.set('payalnik.layout','not json');
  expect(readLayout(1080)).toEqual({minimap:true,footer:true,footerVh:35});
  delete (globalThis as {localStorage?:unknown}).localStorage;
 });
 it('keeps the build panel between 12 and 70 % of the window',()=>{
  expect(clampFooter(5)).toBe(12);expect(clampFooter(40.4)).toBe(40);expect(clampFooter(99)).toBe(70);expect(clampFooter(NaN)).toBe(12);
 });
});
