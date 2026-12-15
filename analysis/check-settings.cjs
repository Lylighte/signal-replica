// Numeric checks only. No browser, raster canvas or media output.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = {};
require('../signal-settings.js');
require('../reference-effects.js');
require('../motion-data.js');
const {defaults, decode, design, ORIGINAL_KEYS} = window.SignalSettings;
const legacy = JSON.parse(fs.readFileSync(path.join(__dirname, 'exported.json'), 'utf8'));
const old = decode(legacy);
for (const id of old.keys) {
  for (const [field, value] of Object.entries(legacy.presets[id])) assert.equal(old.presets[id][field],value);
}
const v1 = {version:1, presets:Object.fromEntries(ORIGINAL_KEYS.map(k=>[k,{flash:0,grain:13}]))};
const migrated = decode(v1);
assert.deepEqual(migrated.keys,ORIGINAL_KEYS);
assert.equal(migrated.presets.AT.scan,13);
assert.equal(migrated.presets.AT.flash,0);
assert.equal(migrated.presets.AT.inversion,100);
const options = Array.from({length:16}, (_,i)=>({id:'opt'+i,label:'Test '+i,value:String(i)}));
for (const version of [1,2]) {
  const studio = decode({format:'signal-studio',version,options,design:{rollSpeed:1.5,numberSize:400,numberGap:260,glitchStrength:0},
    preview:{selectedId:'opt12',view:'grid',aspect:'9:16'}});
  assert.equal(studio.keys.length,16);
  const item=studio.presets[studio.selected];
  assert.equal(item.mainText,'12');
  assert.equal(item.menuText,'Test 12');
  assert.equal(item.numberSize,320);
  assert.equal(item.numberGap,225);
  assert.equal(item.rollSpeed,1.5);
  assert.equal(item.glitch,0);
  assert.equal(studio.aspect,'9:16');
  assert.deepEqual(decode(JSON.parse(JSON.stringify({version:2,...studio}))),studio);
}
assert.throws(()=>decode({version:2,presets:{AT:{}},keys:['AT','AT']}));
for(const [field,[,base,min,max]] of Object.entries(design)) {
  assert.equal(defaults('EZ')[field],base);
  for(const value of [min,max]) {
    const preset = decode({keys:['AT'],presets:{AT:{[field]:value}}}).presets.AT;
    assert.equal(preset[field],value);
  }
}

// A one-channel arithmetic model for the blend operations on a solid sample.
function sample(value) {
  const stack=[];
  const ctx={value,globalAlpha:1,globalCompositeOperation:'source-over',
    save(){stack.push([this.globalAlpha,this.globalCompositeOperation]);},
    restore(){[this.globalAlpha,this.globalCompositeOperation]=stack.pop();},
    blend(source){
      if(this.globalCompositeOperation==='difference')source=Math.abs(this.value-source);
      if(this.globalCompositeOperation==='darken')source=Math.min(this.value,source);
      this.value+=this.globalAlpha*(source-this.value);
    },
    fillRect(){this.blend(this.fillStyle==='#fff'?255:this.fillStyle==='#000'?0:Number(this.fillStyle.match(/\d+/)[0]));},
    drawImage(canvas,...args){if(args.length===2||args[5]===0)this.blend(canvas.getContext().value);}
  };
  ctx.canvas={getContext:()=>ctx};
  return ctx;
}
global.document={createElement:()=>sample(0).canvas};
function intensity(time,level,params={}) {
  const ctx=sample(level);
  window.ReferenceEffects.apply(ctx,time,{...migrated.presets.AT,...params});
  return Math.round(ctx.value);
}
for(const time of [75/30,2.51,2.53]) {
  assert.equal(intensity(time,1),215);
  assert.equal(intensity(time,215),34);
  assert.equal(intensity(time,1,{inversion:0}),1);
  assert.equal(intensity(time,0,{flashBrightness:180}),180);
  assert.equal(intensity(time,0,{inversion:50}),108);
}
for(const frame of [418,434]) {
  assert.equal(intensity(frame/30,216),0);
  assert.equal(intensity(frame/30,240),0);
  assert.equal(intensity(frame/30,30,{flashBrightness:180}),150);
  assert.equal(intensity(frame/30,216,{inversion:0}),216);
}
for(const frame of [436,437,438,439])assert.equal(intensity(frame/30,216),48);
const {tailTexture}=window.ReferenceEffects;
assert.equal(tailTexture(434,{}),0);
assert.equal(tailTexture(434,{inversion:0}),1);
assert.equal(tailTexture(432,{tear:0}),1);
assert.ok(tailTexture(432,{})<.1);
assert.equal(tailTexture(435,{}),1);
for(const frame of [74,76]) {
  assert.equal(intensity(frame/30,1),1);
  assert.equal(intensity(frame/30,1,{flash:65}),108);
}
assert.equal(intensity(77/30,1),1);
for(const speed of [.25,1,2]) {
  const cols=window.SignalMotion.sample('AT',399,speed);
  const standard=window.SignalMotion.sample('AT',399);
  cols.forEach((col,i)=>{
    assert.equal(col.x,standard[i].x);
    assert.equal(col.blur,standard[i].blur*speed);
    const distance=c=>c.offset+(360-c.y)/c.pitch;
    assert.ok(Math.abs(distance(col)-distance(standard[i])*speed)<1e-6);
  });
}
console.log('PASS: old presets, Studio v1/v2, '+Object.keys(design).length+' design controls, negative polarity at F075 and independent reel speed.');

