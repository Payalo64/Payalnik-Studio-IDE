import {describe,it,expect} from 'vitest';
import {FPGA_COST,costWeight,fpgaEstimate} from './fpgaCost';
import {boardOf,fpgaBoards,fpgaKinds} from './fpga';
import {examples} from './examples';
import type {Project} from './core';

describe('FPGA resource estimate',()=>{
 it('has a measured cost for every FPGA block on both vendors',()=>{
  for(const v of ['gowin','xilinx','ice40','ecp5'] as const){
   expect(FPGA_COST[v].base.ff).toBeGreaterThan(0);
   for(const k of fpgaKinds())expect(FPGA_COST[v].kinds[k]).toBeDefined();
  }
 });
 it('adds the blocks up, heaviest first, a macro as one row',()=>{
  const e=examples.find(x=>x.id==='two-motors')!.project;
  const r=fpgaEstimate(e,fpgaBoards.tangnano9k);
  expect(r.blocks.map(b=>b.id)).toContain('m1');
  expect(r.blocks.some(b=>b.id.includes('_'))).toBe(false);
  expect(r.blocks.find(b=>b.id==='m1')!.kinds).toEqual(['rs']);
  const sum=r.blocks.reduce((s,b)=>s+b.cost.lut,0)+FPGA_COST.gowin.base.lut;
  expect(r.total.lut).toBe(sum);
  for(let i=1;i<r.blocks.length;i++)expect(costWeight(r.blocks[i-1].cost)).toBeGreaterThanOrEqual(costWeight(r.blocks[i].cost));
  expect(r.fits).toBe(true);
 });
 it('says when the scheme will not fit and which blocks weigh most',()=>{
  const b=(id:string,kind:string,extra={})=>({id,kind,pin:0,value:false,interval:1000,x:0,y:0,...extra}) as Project['blocks'][number];
  const blocks=[b('n1','number',{number:3}),b('n2','number',{number:4})],wires:Project['wires']=[];
  for(let i=0;i<40;i++){blocks.push(b('m'+i,'multiply'));wires.push({source:'n1',target:'m'+i,port:'a'},{source:'n2',target:'m'+i,port:'b'});}
  const p:Project={version:1,blocks,wires};
  const small=fpgaEstimate(p,fpgaBoards.tangnano9k);
  expect(small.fits).toBe(false);
  expect(small.blocks[0].kinds).toEqual(['multiply']);
  expect(fpgaEstimate(p,boardOf({board:'pynq_z2',pins:{}})).total.dsp).toBe(40*FPGA_COST.xilinx.kinds.multiply!.dsp);
 });
});
