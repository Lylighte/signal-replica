// Check the shutter accumulator and sample the exposure in memory.
const assert=require('node:assert/strict');
const render=require('../geometry/check-core.cjs');
const {SignalRenderer}=require('../../dist/signal-renderer.js');
const renderer=new SignalRenderer(document.createElement('canvas'));
const config={numberSize:320,numberGap:225,fontStyle:'heavy',glow:60,grain:25,trail:70,
  sourcePreset:'AT',mainText:'18',rollText:''};
renderer.setDesign(config);
renderer.flushShutter=renderer.developShutter;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
function measure(f){
  renderer.density.fill(0);
  renderer.drawReels(f,config);
  const values=renderer.density;
  const sections=[];
  for(let x=0;x<480;x++){
    const line=[];
    for(let y=85;y<275;y+=3)line.push(values[y*480+x]/255);
    sections.push(mean(line));
  }
  const pct=v=>Math.round(100*v);
  const range=(l,r)=>sections.slice(l/2,r/2);

  const profile=[[130,240],[244,356],[358,472],[474,586],[588,700],[702,814],[816,930]].map(([l,r])=>pct(mean(range(l,r))));
  const gaps=[128,356,586,814].map(x=>pct(Math.min(...range(x-15,x+16))));
  const core=[];
  for(let y=5;y<355;y+=5) for(let x=200;x<276;x+=4)core.push(Math.min(1,values[y*480+x]/255));
  const flatness=pct(mean(core));
  return {flatness,gaps,profile,centerMin:pct(Math.min(...core))};
}
// The supplied AT frame has a nearly continuous bright centre with
// darker boundaries, not empty bands between individually readable rows.
const sample=measure(399);
assert.ok(sample.flatness>=96 && sample.centerMin>=80);
assert.ok(sample.gaps.every(v=>v>38 && v<89));
assert.ok(sample.profile.every(v=>v>85));
assert.notDeepEqual(sample,measure(400));
for (const [sourcePreset,mainText] of Object.entries({EZ:'10',HD:'14',IN:'17',AT:'18'})) {
  Object.assign(config,{sourcePreset,mainText});
  for(const frame of [380,390,398,399,400,410,416]){
    const {flatness,gaps}=measure(frame);
    assert.ok(flatness>85,sourcePreset+' lost exposure at '+frame);
    assert.ok(gaps.every(Number.isFinite));
  }
}
console.log('Shutter integration checks passed. AT F399',sample);
// Measure the exposed seams at the actual gap positions after the shutter.
delete renderer.flushShutter;
for(const [columns,gap] of [[5,229],[4,190]]){
  const getMask=()=>{
    renderer.density.fill(0);
    renderer.drawReels(434,{...config,finalColumns:columns,finalGap:gap});
    return renderer.density.slice();
  };
  const mask=getMask();
  const at=x=>mask[180*480+Math.floor(x/2)];
  for(const direction of [-1,1]){
    const x=480+direction*gap*(columns-2)/2;
    assert.ok(at(x)<at(x-direction*gap/2)*.9,'outer seam at '+x);
  }
  assert.deepEqual(getMask(),mask);
}

// Isolate the background and check that custom colours, vignette and
// negative flash settings still work without any glyphs on the panel.
const blank={mainText:'',leftText:'',rightText:'',scan:0,grain:0};
function levels(f,patch={}){
  const ctx=render(f,'AT',{...blank,...patch}).getContext('2d');
  return [0,480].map(x=>ctx.getImageData(x,360,1,1).data[0]);
}
const [edge,centre]=levels(129);
assert.ok(edge<centre && centre<=5);
assert.deepEqual(levels(129,{vignette:0}),[1,1]);
assert.deepEqual(levels(129,{bgColor:'#123456'}),[18,18]);
const grey={bgColor:'#808080',flashBrightness:216};
assert.deepEqual(levels(91,{...grey,inversion:0}),[128,128]);
assert.ok(Math.abs(levels(91,grey)[0]-88)<=1);
assert.ok(Math.abs(levels(75,grey)[0]-108)<=1);
assert.deepEqual(levels(129),[edge,centre]);
console.log('Black level, custom background and flash exposure checks passed.');
