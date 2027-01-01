'use strict';
const fs=require('node:fs');
const path=require('node:path');
const zlib=require('node:zlib');
const output=path.join(__dirname,'..','app','pwa');
function crc32(buffer){let crc=0xffffffff;for(const byte of buffer){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^(0xedb88320&-(crc&1));}return (crc^0xffffffff)>>>0;}
function chunk(type,data){const name=Buffer.from(type),length=Buffer.alloc(4),checksum=Buffer.alloc(4);length.writeUInt32BE(data.length);checksum.writeUInt32BE(crc32(Buffer.concat([name,data])));return Buffer.concat([length,name,data,checksum]);}
function icon(size){
  const header=Buffer.alloc(13);header.writeUInt32BE(size,0);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;
  const pixels=Buffer.alloc((size*4+1)*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const px=x/size,py=y/size,roof=py>=.24&&py<=.48&&Math.abs(px-.5)<=(py-.24)*1.15,wall=px>=.30&&px<=.70&&py>=.44&&py<=.74,door=px>=.46&&px<=.57&&py>=.55&&py<=.74;
    const color=(roof||wall)&&!door?[255,255,255,255]:[21,91,134,255],offset=y*(size*4+1)+1+x*4;for(let n=0;n<4;n++)pixels[offset+n]=color[n];
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
fs.mkdirSync(output,{recursive:true});for(const size of [192,512])fs.writeFileSync(path.join(output,`icon-${size}.png`),icon(size));
