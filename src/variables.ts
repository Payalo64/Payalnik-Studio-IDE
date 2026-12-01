/**
 * Project variables (BOOL / INT / REAL) and the blocks that read and write them.
 *
 * Semantics, identical in the simulator and in the firmware:
 * - every read in a scan cycle sees the value the variable had when the cycle started;
 * - a write takes effect from the next cycle;
 * - each variable has at most one writer block, so the result never depends on block order.
 * INT is stored as int32 (rounded half away from zero, clamped); REAL as double (NaN/∞ → 0).
 */
export type VarType='bool'|'int'|'real';
export type Variable={name:string;type:VarType;initial:number|boolean};
export type VarKind='getBool'|'getNumber'|'setBool'|'setNumber';
export type VarSignal=boolean|number;

export const varKinds:Record<VarKind,{label:string;read:boolean;signal:'bool'|'number'}>={
 getBool:{label:'VAR ▸ BOOL',read:true,signal:'bool'},
 getNumber:{label:'VAR ▸ NUM',read:true,signal:'number'},
 setBool:{label:'BOOL ▸ VAR',read:false,signal:'bool'},
 setNumber:{label:'NUM ▸ VAR',read:false,signal:'number'},
};
export const isVarKind=(k:string):k is VarKind=>Object.hasOwn(varKinds,k);
export const VAR_LIMIT=128;
export const VAR_NAME=/^[A-Za-z][A-Za-z0-9_]{0,31}$/;
export const typeLabel:Record<VarType,string>={bool:'BOOL',int:'INT',real:'REAL'};
const INT_MAX=2147483647, INT_MIN=-2147483648;

/** Reader/writer kind that matches a variable type. */
export const kindFor=(type:VarType,read:boolean):VarKind=>read?(type==='bool'?'getBool':'getNumber'):(type==='bool'?'setBool':'setNumber');
export const fits=(v:Variable,kind:VarKind)=>(varKinds[kind].signal==='bool')===(v.type==='bool');

/** C lround(): halves go away from zero. */
export const toInt=(n:number)=>!Number.isFinite(n)?0:n>=INT_MAX?INT_MAX:n<=INT_MIN?INT_MIN:(n<0?-Math.round(-n):Math.round(n));
export function coerce(type:VarType,x:VarSignal):VarSignal{
 if(type==='bool')return Boolean(x);
 const n=Number(x);
 return type==='int'?toInt(n):Number.isFinite(n)?n:0;
}
export const defaultInitial=(type:VarType):VarSignal=>type==='bool'?false:0;

export function validateVariables(raw:unknown):Variable[]{
 if(raw===undefined)return [];
 if(!Array.isArray(raw)||raw.length>VAR_LIMIT)throw Error('Invalid variables');
 const names=new Set<string>();
 for(const v of raw){
  const ok=typeof v==='object'&&v!==null&&typeof v.name==='string'&&VAR_NAME.test(v.name)&&!names.has(v.name.toLowerCase())&&['bool','int','real'].includes(v.type)
   &&(v.type==='bool'?typeof v.initial==='boolean':typeof v.initial==='number'&&Number.isFinite(v.initial)&&(v.type!=='int'||(Number.isInteger(v.initial)&&v.initial>=INT_MIN&&v.initial<=INT_MAX)));
  if(!ok)throw Error('Invalid variable: '+String(v?.name));
  names.add(v.name.toLowerCase());
 }
 return raw as Variable[];
}

const cType={bool:'bool',int:'int32_t',real:'double'} as const;
const literal=(v:Variable)=>v.type==='bool'?String(v.initial):String(v.initial);
export const store=(name:string)=>'pv_'+name;
export const snapshot=(name:string)=>'vs_'+name;

export const varHelpers='static inline int32_t studio_to_int(double v){ if(!isfinite(v)) return 0; if(v>=2147483647.0) return INT32_MAX; if(v<=-2147483648.0) return INT32_MIN; return (int32_t)lround(v); }';
export const varGlobals=(vars:Variable[])=>vars.map(v=>'static '+cType[v.type]+' '+store(v.name)+' = '+literal(v)+';');
/** Start-of-cycle copies, only for variables some block reads. */
export const varSnapshots=(vars:Variable[],read:Set<string>)=>vars.filter(v=>read.has(v.name)).map(v=>'  const '+cType[v.type]+' '+snapshot(v.name)+' = '+store(v.name)+';');

export function varBlockCpp(id:string,kind:VarKind,v:Variable,input:string):string{
 switch(kind){
  case 'getBool':return '  bool v_'+id+' = '+snapshot(v.name)+';';
  case 'getNumber':return '  double v_'+id+' = '+snapshot(v.name)+';';
  case 'setBool':return '  '+store(v.name)+' = '+input+';';
  case 'setNumber':return '  '+store(v.name)+' = '+(v.type==='int'?'studio_to_int('+input+')':'studio_finite('+input+')')+';';
 }
}
