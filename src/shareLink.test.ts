import {describe,it,expect} from 'vitest';
import {projectFragment,projectFromFragment,projectLink,WEB_APP_URL} from './shareLink';
import {serializeProject,parseProject,emptyDoc} from './projectFile';
import {examples} from './examples';

describe('project links',()=>{
 it('round-trips a project through a compressed URL fragment',async()=>{
  const e=examples.find(x=>x.id==='dry-run')!;
  const text=serializeProject({...emptyDoc(),logic:e.project},e.board,'test');
  const fragment=await projectFragment(text);
  expect(fragment.startsWith('#p=')).toBe(true);
  expect(/^#p=[A-Za-z0-9_-]+$/.test(fragment)).toBe(true);
  expect(fragment.length).toBeLessThan(text.length);
  const back=await projectFromFragment(fragment);
  expect(back).toBe(text);
  expect(parseProject(back!).doc.logic).toEqual(e.project);
  expect((await projectLink(text)).startsWith(WEB_APP_URL+'#p=')).toBe(true);
 });
 it('ignores other fragments and rejects broken links',async()=>{
  expect(await projectFromFragment('')).toBeNull();
  expect(await projectFromFragment('#section')).toBeNull();
  await expect(projectFromFragment('#p=not+base64')).rejects.toThrow('Invalid project link');
  await expect(projectFromFragment('#p=AAAA')).rejects.toThrow('Invalid project link');
 });
});
