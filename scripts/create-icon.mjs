import {mkdirSync,writeFileSync} from 'node:fs';
// Generate a deterministic 32-bit Windows ICO; no external dependencies.
const n=32, maskStride=Math.ceil(n/32)*4, size=40+n*n*4+maskStride*n;
const ico=Buffer.alloc(22+size);
ico.writeUInt16LE(1,2);ico.writeUInt16LE(1,4);ico[6]=n;ico[7]=n;
ico.writeUInt16LE(1,10);ico.writeUInt16LE(32,12);ico.writeUInt32LE(size,14);ico.writeUInt32LE(22,18);
ico.writeUInt32LE(40,22);ico.writeInt32LE(n,26);ico.writeInt32LE(n*2,30);ico.writeUInt16LE(1,34);ico.writeUInt16LE(32,36);
ico.writeUInt32LE(n*n*4,42);
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
 const i=62+((n-1-y)*n+x)*4;
 const mark=(x>=7&&x<=10&&y>=6&&y<=25)||(y>=6&&y<=9&&x>=7&&x<=23)||(y>=15&&y<=18&&x>=7&&x<=23)||(x>=20&&x<=23&&y>=6&&y<=18);
 ico[i]=mark?190:42;ico[i+1]=mark?210:30;ico[i+2]=mark?60:19;ico[i+3]=255;
}
mkdirSync('src-tauri/icons',{recursive:true});writeFileSync('src-tauri/icons/icon.ico',ico);
