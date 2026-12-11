import {describe,expect,it} from 'vitest';
import {boards,type BoardId} from './boards';
import {boardViewModel} from './boardView';
import {breadboardPlan,breadboardSvg,straddleRows} from './breadboard';
import type {Block,Project} from './core';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,x:0,y:0,...extra});
const project=(blocks:Block[],extra:Partial<Project>={}):Project=>({version:1,blocks,wires:[],...extra});

describe('breadboard view',()=>{
 it('puts narrow boards across the channel, leaving holes on both sides',()=>{
  expect(straddleRows(3)).toEqual({top:4,bottom:5});    // DIP-8: rows e and f
  expect(straddleRows(6)).toEqual({top:2,bottom:6});    // Nano: c and g
  expect(straddleRows(7)).toEqual({top:2,bottom:7});    // Pico: c and h
  expect(straddleRows(12)).toBeNull();
  const vm=boardViewModel(project([block('hcsr04','us',{pins:{trig:7,echo:6},interval:100})]),'nanoatmega328',k=>k);
  const plan=breadboardPlan(vm,'nanoatmega328');
  expect(plan.straddle).toBe(true);
  // The module goes after the board's 15 columns, into row a.
  expect(plan.placed[0].half).toBe('top');expect(plan.placed[0].col).toBeGreaterThan(17);
 });
 it('stands wide boards beside the breadboard',()=>{
  const vm=boardViewModel(project([block('output','led',{pin:9})]),'uno',k=>k);
  expect(breadboardPlan(vm,'uno').straddle).toBe(false);
  expect(breadboardSvg(vm,'uno').notes.join(' ')).toMatch(/поруч/);
 });
 it('wires every module pin that has a wire, through rails for supply and ground',()=>{
  const vm=boardViewModel(project([block('hcsr04','us',{pins:{trig:7,echo:6},interval:100}),block('servo','sv',{pins:{sig:9}})]),'nanoatmega328',k=>k);
  const {svg}=breadboardSvg(vm,'nanoatmega328');
  for(let i=0;i<vm.wires.length;i++)expect(svg,'wire '+i).toContain('data-wire="'+i+'"');
  // The servo's own supply: an external 5 V source with its ground on the common rail.
  expect(svg).toContain('БЖ 5 В');
  expect(svg).not.toMatch(/NaN|undefined/);
 });
 it('overflows into the bottom half and then reports what did not fit',()=>{
  const many=Array.from({length:25},(_,i)=>block('hcsr04','u'+i,{pins:{trig:2,echo:3},interval:100}));
  const plan=breadboardPlan(boardViewModel(project(many),'esp32dev',k=>k),'esp32dev');
  expect(plan.placed.some(p=>p.half==='bottom')).toBe(true);
  expect(plan.unplaced.length).toBeGreaterThan(0);
 });
 it('draws every board without errors',()=>{
  for(const id of Object.keys(boards) as BoardId[]){
   const vm=boardViewModel(project([block('output','led',{pin:boards[id].gpio[2]})]),id,k=>k);
   const {svg}=breadboardSvg(vm,id);
   expect(svg,id).toMatch(/^<svg /);expect(svg,id).not.toMatch(/NaN|undefined/);
  }
 });
});
