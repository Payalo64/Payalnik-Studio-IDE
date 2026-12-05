// Vite/Vitest '?raw' imports: the file's text.
declare module '*?raw' {
 const text: string;
 export default text;
}
/** Vite's import.meta.glob, used by tests that scan the component sources. */
interface ImportMeta{glob(pattern:string,options?:{query?:string;import?:string;eager?:boolean}):Record<string,unknown>}
