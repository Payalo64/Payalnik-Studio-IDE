/**
 * Arduino IDE / Arduino CLI preprocess a .ino file: they insert a prototype for every function
 * above the first function definition. The generated code defines helpers that take studio
 * structs (StudioSignal, StudioPID, …) by reference before those structs could be seen there,
 * so a plain copy of the code does not compile as a .ino. Forward declarations right after the
 * leading #include lines make every such prototype valid; the code itself is unchanged.
 */
export function inoSketch(code:string):string{
 const names=[...new Set([...code.matchAll(/^\s*struct\s+([A-Za-z_]\w*)\s*\{/gm)].map(m=>m[1]))];
 if(!names.length)return code;
 const lines=code.split('\n');
 let at=0;
 while(at<lines.length&&/^\s*#include\s/.test(lines[at]))at++;
 return [...lines.slice(0,at),'// Forward declarations for the prototypes the Arduino .ino preprocessor inserts.',...names.map(n=>'struct '+n+';'),...lines.slice(at)].join('\n');
}
