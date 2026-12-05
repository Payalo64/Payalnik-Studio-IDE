import {describe,expect,it} from 'vitest';
import {baseName,emptyDoc,parseProject,serializeProject} from './projectFile';

describe('project files',()=>{
 it('names a project after its file on any system',()=>{
  expect(baseName('C:\\Users\\Олег\\Documents\\Теплиця.payalnik')).toBe('Теплиця');
  expect(baseName('/home/o/projects/pump.v2.PAYALNIK')).toBe('pump.v2');
  expect(baseName('/tmp/old.json')).toBe('old');
  expect(baseName('/tmp/.payalnik')).toBe('project');
  expect(baseName('notes.txt')).toBe('notes.txt');
 });
 it('reads back what it saves',()=>{
  const text=serializeProject(emptyDoc(),'uno','test');
  const r=parseProject(text);
  expect(r.board).toBe('uno');
  expect(r.doc.logic.blocks).toEqual([]);
 });
});
