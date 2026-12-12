/* From Lylighte/signal-replica dist/gif-encoder.js and gif-palette.js.
 * MIT, see assets/signal-replica-LICENSE.txt. Bundled for file://. */
(() => {
'use strict';
const u16=value=>Uint8Array.of(value&255,(value>>>8)&255);

function lzwEncode(indices,minCodeSize=8){
  const clear=1<<minCodeSize,end=clear+1,bytes=[];let bitBuffer=0,bitCount=0;
  const dictionary=new Map();let nextCode=end+1,codeSize=minCodeSize+1;
  const write=code=>{
    bitBuffer|=code<<bitCount;bitCount+=codeSize;
    while(bitCount>=8){bytes.push(bitBuffer&255);bitBuffer>>>=8;bitCount-=8;}
  };
  const reset=()=>{dictionary.clear();nextCode=end+1;codeSize=minCodeSize+1;};
  write(clear);
  if(indices.length){
    let prefix=indices[0];
    for(let index=1;index<indices.length;index++){
      const symbol=indices[index],key=prefix*256+symbol,known=dictionary.get(key);
      if(known!==undefined){prefix=known;continue;}
      write(prefix);
      // GIF decoders add each dictionary entry one emitted code later.
      if(nextCode===(1<<codeSize)&&codeSize<12)codeSize++;
      if(nextCode<4096)dictionary.set(key,nextCode++);
      else{write(clear);reset();}
      prefix=symbol;
    }
    write(prefix);
    if(nextCode===(1<<codeSize)&&codeSize<12)codeSize++;
  }
  write(end);if(bitCount)bytes.push(bitBuffer&255);
  const blocks=[Uint8Array.of(minCodeSize)];
  for(let offset=0;offset<bytes.length;offset+=255){const block=Uint8Array.from(bytes.slice(offset,offset+255));blocks.push(Uint8Array.of(block.length),block);}
  blocks.push(Uint8Array.of(0));return blocks;
}

// Retain the previous canvas (disposal 1), crop changes, and extend identical holds.
function createGifEncoder(width,height,palette){
  const bits=Math.log2(palette.length/3);
  if(!Number.isInteger(bits)||bits<1||bits>8)throw new Error('GIF 调色板无效。');
  const chunks=[new TextEncoder().encode('GIF89a'),u16(width),u16(height),Uint8Array.of(0xf0|(bits-1),0,0),palette,Uint8Array.of(0x21,0xff,11),new TextEncoder().encode('NETSCAPE2.0'),Uint8Array.of(3,1,0,0,0)];
  let previous=null,lastControl=null,encodedFrames=0;
  return{
    add(indices,delay){
      if(indices.length!==width*height)throw new Error('GIF 帧尺寸不匹配。');
      let left=width,top=height,right=-1,bottom=-1;
      if(previous){
        for(let i=0;i<indices.length;i++)if(indices[i]!==previous[i]){
          const x=i%width,y=Math.floor(i/width);left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        }
      }else{left=0;top=0;right=width-1;bottom=height-1;}
      if(right<0){
        const held=lastControl[4]+lastControl[5]*256;
        if(held+delay<=65535){lastControl.set(u16(held+delay),4);return;}
        // Keep a valid hold frame if a caller exports a very long still.
        left=0;top=0;right=0;bottom=0;
      }
      const frameWidth=right-left+1,frameHeight=bottom-top+1,pixels=new Uint8Array(frameWidth*frameHeight);
      for(let row=0;row<frameHeight;row++)pixels.set(indices.subarray((top+row)*width+left,(top+row)*width+right+1),row*frameWidth);
      lastControl=Uint8Array.of(0x21,0xf9,4,4,...u16(delay),0,0);
      chunks.push(lastControl,Uint8Array.of(0x2c,...u16(left),...u16(top),...u16(frameWidth),...u16(frameHeight),0),...lzwEncode(pixels,Math.max(2,bits)));
      previous=indices.slice();encodedFrames++;
    },
    finish(){return{blob:new Blob([...chunks,Uint8Array.of(0x3b)],{type:'image/gif'}),encodedFrames};}
  };
}

// Reserve a neutral ramp for the grayscale artwork; adapt the remaining entries
// to chromatic pixels sampled across all exported frames.
function sampleColors(histogram,rgba,stride=4){
  for(let i=0;i<rgba.length;i+=4*stride){
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
    if(Math.max(r,g,b)-Math.min(r,g,b)<=8)continue;
    const key=(r>>3)<<10|(g>>3)<<5|(b>>3),entry=histogram.get(key)??[0,0,0,0];
    entry[0]+=r;entry[1]+=g;entry[2]+=b;entry[3]++;histogram.set(key,entry);
  }
}
function buildPalette(histogram,colorCount=256){
  if(![8,16,32,64,128,256].includes(colorCount))throw new Error('GIF 色数无效。');
  const palette=new Uint8Array(colorCount*3),grayCount=histogram.size?colorCount/2:colorCount;
  for(let i=0;i<grayCount;i++)palette.fill(Math.round(i*255/(grayCount-1)),i*3,i*3+3);
  if(!histogram.size)return{palette,grayCount};
  const points=Array.from(histogram.values(),p=>[p[0]/p[3],p[1]/p[3],p[2]/p[3],p[3]]);
  const box=points=>{
    const ranges=[0,1,2].map(c=>{let min=255,max=0;for(const p of points){min=Math.min(min,p[c]);max=Math.max(max,p[c]);}return max-min;});
    const axis=ranges.indexOf(Math.max(...ranges)),weight=points.reduce((n,p)=>n+p[3],0);
    return{points,axis,weight,score:points.length>1?ranges[axis]*Math.sqrt(weight):-1};
  };
  const boxes=[box(points)];
  while(boxes.length<colorCount-grayCount){
    boxes.sort((a,b)=>b.score-a.score);const current=boxes[0];if(current.score<0)break;
    current.points.sort((a,b)=>a[current.axis]-b[current.axis]);
    let accumulated=0,cut=1;
    for(;cut<current.points.length;cut++){accumulated+=current.points[cut-1][3];if(accumulated>=current.weight/2)break;}
    cut=Math.min(cut,current.points.length-1);
    boxes.splice(0,1,box(current.points.slice(0,cut)),box(current.points.slice(cut)));
  }
  for(let i=0;i<colorCount-grayCount;i++){
    const current=boxes[i%boxes.length];
    for(let c=0;c<3;c++)palette[(grayCount+i)*3+c]=Math.round(current.points.reduce((n,p)=>n+p[c]*p[3],0)/current.weight);
  }
  return{palette,grayCount};
}
function indexColors(rgba,{palette,grayCount},cache=new Map()){
  const indices=new Uint8Array(rgba.length/4);
  for(let i=0,p=0;i<rgba.length;i+=4,p++){
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
    if(Math.max(r,g,b)-Math.min(r,g,b)<=8){indices[p]=Math.round((r+g+b)/3*(grayCount-1)/255);continue;}
    const key=(r>>3)<<10|(g>>3)<<5|(b>>3);let match=cache.get(key);
    if(match===undefined){
      let best=Infinity;match=0;
      // Use bin centers so results don't depend on frame traversal order.
      const rr=(r&248)+3.5,gg=(g&248)+3.5,bb=(b&248)+3.5;
      for(let color=0;color<palette.length/3;color++){
        const d=(rr-palette[color*3])**2+(gg-palette[color*3+1])**2+(bb-palette[color*3+2])**2;
        if(d<best){best=d;match=color;}
      }
      cache.set(key,match);
    }
    indices[p]=match;
  }
  return indices;
}

window.SignalGif = {createGifEncoder, buildPalette, indexColors, sampleColors};
})();
