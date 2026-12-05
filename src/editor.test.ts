import {describe,it,expect} from 'vitest';
import {createHistory,commit,undo,redo,HISTORY_LIMIT,COALESCE_MS} from './history';
import {parseProject,serializeProject,emptyDoc,FILE_FORMAT,FILE_SCHEMA,type EditorDoc} from './projectFile';
import {copyFragment,readFragment,pasteFragment,removeItems,readableBlockId} from './clipboard';
import {align,distribute,snapAll,layoutByFlow,applyPositions,boxesOf,blockHeight,BLOCK_W,LAYER_GAP_X,ROW_GAP_Y} from './arrange';
import {checkProject} from './check';
import {schemeToSvg} from './schemeExport';
import type {Block,Project} from './core';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,interval:1000,x:0,y:0,...extra});
const chain=():Project=>({version:1,blocks:[block('input','in',{pin:4,x:0,y:0}),block('timer','ton',{x:300,y:40}),block('output','out',{pin:2,x:600,y:10})],wires:[{source:'in',target:'ton',port:'a'},{source:'ton',target:'out',port:'a'}]});
const seq=(prefix:string)=>{let i=0;return ()=>prefix+(++i);};

describe('history',()=>{
 it('undoes and redoes commits',()=>{
  let h=createHistory(1);h=commit(h,2,{now:0});h=commit(h,3,{now:5000});
  h=undo(h);expect(h.present).toBe(2);h=undo(h);expect(h.present).toBe(1);expect(undo(h)).toBe(h);
  h=redo(redo(h));expect(h.present).toBe(3);expect(redo(h)).toBe(h);
 });
 it('a new commit clears the redo branch',()=>{
  let h=commit(commit(createHistory('a'),'b',{now:0}),'c',{now:5000});
  h=commit(undo(h),'d',{now:9000});expect(h.future).toEqual([]);expect(h.past).toEqual(['a','b']);
 });
 it('coalesces a drag into one step, but not across pauses or keys',()=>{
  let h=createHistory(0);
  h=commit(h,1,{key:'drag',now:0});h=commit(h,2,{key:'drag',now:100});h=commit(h,3,{key:'drag',now:200});
  expect(h.past).toEqual([0]);
  h=commit(h,4,{key:'drag',now:200+COALESCE_MS+1});expect(h.past).toEqual([0,3]);
  h=commit(h,5,{key:'other',now:200+COALESCE_MS+2});expect(h.past).toEqual([0,3,4]);
 });
 it('ignores no-op commits and caps the stack',()=>{
  const h0=createHistory({a:1});expect(commit(h0,h0.present)).toBe(h0);
  let h=createHistory(0);for(let i=1;i<=HISTORY_LIMIT+50;i++)h=commit(h,i,{now:i*10000});
  expect(h.past.length).toBe(HISTORY_LIMIT);expect(h.past[0]).toBe(50);
 });
});

describe('project file',()=>{
 const doc:EditorDoc={...emptyDoc(),logic:chain(),notes:[{id:'c1',text:'Вентилятор',x:10,y:-90,w:240}]};
 it('round-trips schema 3 with notes and board',()=>{
  const text=serializeProject(doc,'esp32dev','0.8.0',new Date('2026-12-01T00:00:00Z'));
  const raw=JSON.parse(text);expect(raw.format).toBe(FILE_FORMAT);expect(raw.schema).toBe(FILE_SCHEMA);expect(raw.savedAt).toBe('2026-12-01T00:00:00.000Z');
  const back=parseProject(text);expect(back.schema).toBe(3);expect(back.board).toBe('esp32dev');expect(back.doc).toEqual(doc);
 });
 it('reads schema 2 studio JSON and schema 1 bare logic',()=>{
  const v2=parseProject(JSON.stringify({version:2,board:'uno',logic:chain(),display:doc.display}));
  expect(v2.schema).toBe(2);expect(v2.board).toBe('uno');expect(v2.doc.notes).toEqual([]);
  const v1=parseProject(JSON.stringify(chain()));expect(v1.schema).toBe(1);expect(v1.board).toBeUndefined();expect(v1.doc.logic.blocks.length).toBe(3);
 });
 it.each([
  ['not JSON','{'],
  ['unknown kind',JSON.stringify({version:1,blocks:[block('input','a',{kind:'laser' as Block['kind']})],wires:[]})],
  ['bad board',JSON.stringify({format:FILE_FORMAT,schema:3,board:'zx81',logic:chain(),display:emptyDoc().display,notes:[]})],
  ['newer schema',JSON.stringify({format:FILE_FORMAT,schema:99,board:'uno',logic:chain(),display:emptyDoc().display,notes:[]})],
  ['bad note',JSON.stringify({format:FILE_FORMAT,schema:3,board:'uno',logic:chain(),display:emptyDoc().display,notes:[{id:'x',text:'t',x:0,y:0,w:5}]})],
 ])('rejects %s',(_,text)=>expect(()=>parseProject(text)).toThrow());
});

describe('clipboard',()=>{
 it('copies selected blocks with only their internal wires and pastes with fresh ids',()=>{
  const p=chain(),f=copyFragment(p,[],['ton','out']);
  expect(f.blocks.map(b=>b.id)).toEqual(['ton','out']);expect(f.wires).toEqual([{source:'ton',target:'out',port:'a'}]);
  const r=pasteFragment(p,[],readFragment(JSON.stringify(f))!,{x:40,y:40},seq('n'));
  expect(r.ids).toEqual(['n1','n2']);expect(r.logic.blocks.length).toBe(5);
  expect(r.logic.blocks.find(b=>b.id==='n1')).toMatchObject({kind:'timer',x:340,y:80});
  expect(r.logic.wires).toContainEqual({source:'n1',target:'n2',port:'a'});expect(r.logic.wires.length).toBe(3);
 });
 it('pasting does not mutate the copied fragment or the source project',()=>{
  const p=chain(),f=copyFragment(p,[],['ton']);pasteFragment(p,[],f,{x:1,y:1},seq('n'))
  ;expect(f.blocks[0].x).toBe(300);expect(p.blocks.length).toBe(3);
 });
 it('copies and pastes notes',()=>{
  const notes=[{id:'c1',text:'hi',x:0,y:0,w:200}];const f=copyFragment(chain(),notes,['c1']);
  const r=pasteFragment(chain(),notes,f,{x:10,y:10},seq('n'),seq('k'));expect(r.notes).toEqual([...notes,{id:'k1',text:'hi',x:10,y:10,w:200}]);
 });
 it.each(['plain text','{"format":"payalnik-fragment","version":1,"blocks":[{"kind":"bomb","id":"a","x":0,"y":0}],"wires":[]}','null'])('ignores foreign clipboard text %s',t=>expect(readFragment(t)).toBeNull());
 it('gives new blocks readable ids: kind and the first free number',()=>{
  expect(readableBlockId('adc',new Set())).toBe('adc1');
  expect(readableBlockId('adc',new Set(['adc1','adc3']))).toBe('adc2');
  expect(readableBlockId('linkIn',new Set(['linkIn1']))).toBe('linkIn2');
  expect(readableBlockId('2x-y',new Set())).toBe('xy1');
  const p=chain(),r=pasteFragment(p,[],copyFragment(p,[],['ton','out']));
  expect(r.ids).toEqual(['timer1','output1']);
  const again=pasteFragment(r.logic,[],copyFragment(p,[],['ton']));
  expect(again.ids).toEqual(['timer2']);
  for(const id of [...r.ids,...again.ids])expect(/^[A-Za-z][A-Za-z0-9_]*$/.test(id)).toBe(true);
 });
 it('removes blocks with their wires and notes',()=>{
  const r=removeItems(chain(),[{id:'c1',text:'',x:0,y:0,w:200}],['ton','c1']);
  expect(r.logic.blocks.map(b=>b.id)).toEqual(['in','out']);expect(r.logic.wires).toEqual([]);expect(r.notes).toEqual([]);
 });
});

describe('arrange',()=>{
 const p=chain();
 it('aligns left and vertical centre',()=>{
  const left=align(boxesOf(p,[],['in','ton','out']),'left');expect([...left.values()].map(v=>v.x)).toEqual([0,0,0]);
  const mid=align(boxesOf(p,[],['in','out']),'vcenter');expect(mid.get('in')!.y).toBe(mid.get('out')!.y);
 });
 it('distributes with equal gaps and keeps the ends',()=>{
  const d=distribute(boxesOf(p,[],['in','ton','out']),'x');
  expect(d.get('in')!.x).toBe(0);expect(d.get('out')!.x).toBe(600);expect(d.get('ton')!.x).toBe(300);
  expect(distribute(boxesOf(p,[],['in','out']),'x').size).toBe(0);
 });
 it('snaps to the 20 px grid',()=>{expect(snapAll([{id:'a',x:31,y:-9,w:1,h:1}]).get('a')).toEqual({x:40,y:0});expect(Object.is(snapAll([{id:'a',x:0,y:-9,w:1,h:1}]).get('a')!.y,0)).toBe(true);});
 it('lays blocks out by signal flow',()=>{
  const pos=layoutByFlow(p,['in','ton','out']);
  expect(pos.get('in')).toEqual({x:0,y:0});expect(pos.get('ton')).toEqual({x:LAYER_GAP_X,y:0});expect(pos.get('out')).toEqual({x:2*LAYER_GAP_X,y:0});
  const cyc:Project={version:1,blocks:[block('not','a'),block('not','b',{y:200})],wires:[{source:'a',target:'b',port:'a'},{source:'b',target:'a',port:'a'}]};
  expect(layoutByFlow(cyc,['a','b']).size).toBe(2);
  const two:Project={version:1,blocks:[block('input','a',{pin:4}),block('input','b',{pin:5,y:500})],wires:[]};
  expect(layoutByFlow(two,['a','b']).get('b')).toEqual({x:0,y:ROW_GAP_Y});
 });
 it('applies positions to blocks and notes only where given',()=>{
  const r=applyPositions(p,[{id:'c1',text:'',x:0,y:0,w:200}],new Map([['ton',{x:1,y:2}],['c1',{x:3,y:4}]]));
  expect(r.logic.blocks.find(b=>b.id==='ton')).toMatchObject({x:1,y:2});expect(r.logic.blocks.find(b=>b.id==='in')).toBe(p.blocks[0]);expect(r.notes[0]).toMatchObject({x:3,y:4});
 });
 it('estimates block height from its input ports',()=>{expect(blockHeight('input')).toBe(70);expect(blockHeight('counterUD')).toBe(91);});
});

describe('pre-upload check',()=>{
 it('passes a complete scheme',()=>{expect(checkProject(chain(),'esp32dev').filter(i=>i.level==='error')).toEqual([]);});
 it('lists every unconnected input, not just the first',()=>{
  const p:Project={version:1,blocks:[block('and','g'),block('output','o',{pin:2})],wires:[]};
  const errors=checkProject(p,'esp32dev',k=>k.toUpperCase()).filter(i=>i.level==='error');
  expect(errors.map(e=>e.blockId)).toEqual(['g','g','o']);expect(errors[0].message).toContain('AND');
 });
 it('flags type mismatches and dangling wires',()=>{
  const p:Project={version:1,blocks:[block('adc','a',{pin:34}),block('output','o',{pin:2})],wires:[{source:'a',target:'o',port:'a'},{source:'ghost',target:'o',port:'b'}]};
  const msgs=checkProject(p,'esp32dev').map(i=>i.message).join('\n');
  expect(msgs).toContain('NUMBER не підходить до входу BOOL');expect(msgs).toContain('неіснуючого блока');
 });
 it('warns about an empty scheme',()=>{expect(checkProject({version:1,blocks:[],wires:[]},'uno')).toEqual([{level:'warning',message:expect.stringContaining('порожня')}]);});
});

describe('scheme export',()=>{
 it('draws every block, wire and note into one SVG',()=>{
  const svg=schemeToSvg(chain(),[{id:'c1',text:'Fan <on> & off',x:0,y:-120,w:240}],k=>k.toUpperCase(),'Теплиця');
  expect(svg.startsWith('<svg')).toBe(true);expect(svg.match(/<path /g)?.length).toBe(2);
  expect(svg).toContain('>TIMER<');expect(svg).toContain('GPIO 4');expect(svg).toContain('Fan &lt;on&gt; &amp; off');expect(svg).toContain('Теплиця');
  expect(svg).toContain(`width="${BLOCK_W}"`);
 });
 it('handles an empty scheme',()=>{expect(schemeToSvg({version:1,blocks:[],wires:[]},[])).toContain('<svg');});
});
