import {describe,it,expect} from 'vitest';
import {examples,exampleGroups} from './examples';
import {validateBoard,boards} from './boards';
import {generate} from './core';
import {runScenarios} from './scenarios';
import {parseProject,serializeProject,emptyDoc} from './projectFile';

describe('examples',()=>{
 it('ship more than 20 projects with unique ids in every group',()=>{
  expect(examples.length).toBeGreaterThanOrEqual(20);
  expect(new Set(examples.map(e=>e.id)).size).toBe(examples.length);
  for(const g of exampleGroups)expect(examples.some(e=>e.group===g),g).toBe(true);
 });
 for(const e of examples)describe(e.title,()=>{
  it('is valid on its board and generates firmware',()=>{
   expect(Object.hasOwn(boards,e.board)).toBe(true);
   expect(()=>validateBoard(e.project,e.board)).not.toThrow();
   expect(generate(e.project)).toContain('void loop()');
   expect(e.about.length).toBeGreaterThan(40);
  });
  it('passes its own scenarios',()=>{
   const results=runScenarios(e.project);
   expect(results.length).toBeGreaterThan(0);
   for(const r of results)expect(r.failures,r.name).toEqual([]);
  });
  it('is laid out without overlapping blocks and survives a save',()=>{
   const spots=new Set(e.project.blocks.map(b=>b.x+','+b.y));
   expect(spots.size).toBe(e.project.blocks.length);
   const back=parseProject(serializeProject({...emptyDoc(),logic:e.project},e.board,'test'));
   expect(back.doc.logic).toEqual(e.project);
  });
 });
});
