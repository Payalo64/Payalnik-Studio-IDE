import {describe,it,expect,afterEach} from 'vitest';
import {tr,setLang,getLang} from './i18n';
import {EN} from './locales/en';
import {localize} from './messages';

const sources=import.meta.glob('./*.tsx',{query:'?raw',import:'default',eager:true}) as Record<string,string>;
/** Every tr('…') literal in the components, unescaped. */
const keys=[...new Set(Object.values(sources).flatMap(s=>[...s.matchAll(/tr\('((?:[^'\\]|\\.)*)'/g)].map(m=>m[1].replace(/\\(.)/g,(_,c:string)=>c==='n'?'\n':c))))];

describe('interface language',()=>{
 afterEach(()=>setLang('uk'));
 it('has an English string for every Ukrainian string in the components',()=>{
  expect(keys.length).toBeGreaterThan(300);
  expect(keys.filter(k=>!Object.hasOwn(EN,k))).toEqual([]);
 });
 it('keeps placeholders, spacing at the edges and no Russian letters',()=>{
  for(const [uk,en] of Object.entries(EN)){
   expect(en.match(/\{\d\}/g)?.sort(),uk).toEqual(uk.match(/\{\d\}/g)?.sort());
   expect(/^\s/.test(en),uk).toBe(/^\s/.test(uk));expect(/\s$/.test(en),uk).toBe(/\s$/.test(uk));
   expect(/[ыэъё]/i.test(uk),uk).toBe(false);
   expect(/[а-яіїєґ]/i.test(en),en).toBe(false);
  }
 });
 it('translates with arguments and falls back to Ukrainian',()=>{
  expect(getLang()).toBe('uk');
  expect(tr('Пройшли {0} з {1}',3,5)).toBe('Пройшли 3 з 5');
  setLang('en');
  expect(tr('Пройшли {0} з {1}',3,5)).toBe('Passed 3 of 5');
  expect(tr('Рядок без перекладу')).toBe('Рядок без перекладу');
  expect(localize('Invalid scenarios')).toBe('Invalid scenarios');
  setLang('uk');
  expect(localize('Invalid scenarios')).toBe('Сценарії тестування у файлі пошкоджені');
 });
});
