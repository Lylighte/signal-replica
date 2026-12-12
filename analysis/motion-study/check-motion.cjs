// Run with node analysis/motion-study/check-motion.cjs. No browser needed.
const assert = require('node:assert/strict');
const path = require('node:path');
global.window = {};
require(path.join(__dirname, '..', '..', 'motion-data.js'));
const { sample } = window.SignalMotion;

// Independent matches from the 30 Hz captures. Phase includes the original
// numeral of each reel in EZ, and remains unwrapped across complete turns.
const samples = [
  [169, .0256, 1.0076],
  [181, .1585, 1.103],
  [198, .5613, 1.3173],
  [210, 1.0037, 1.5065],
  [231, 2.3277, 2.1212],
  [249, 5.1706, 3.6708],
  [262, 8.2553, 5.5001],
  [273, 11.4825, 7.597, .682],
  [286, 16.6765, 11.3234, 1.2769],
  [299, 23.8918, 17.2542, 2.937],
  [309, 30.8841, 23.8953, 5.1124],
  [319, 39.321, 33.2351, 8.4993, .78],
  [327, 47.3439, 43.7538, 12.3265, 1.44],
  [341, null, null, 22.6873, 4.3747],
  [357, null, null, null, 11.7194, 1.32],
  [369, null, null, null, 21.9845, 4.10]
];
for (const [frame, ...phases] of samples) {
  const cols = sample('EZ',frame);
  for (const [i,phase] of phases.entries()) {
    if (phase === null) continue;
    const {offset,y,pitch} = cols[i];
    const value = (i===1 ? 1 : 0) + offset + (360-y)/pitch;
    const tolerance = frame<220 ? 4 : frame<270 ? 8 : frame<316 ? 14 : 36;
    assert.ok(Math.abs(value-phase)*pitch < tolerance,
      'phase mismatch at frame '+frame+' in column '+i+' ('+value+' vs '+phase+')');
  }
}
for (const [preset,units] of Object.entries({EZ:0,HD:4,IN:7,AT:8})) {
  for (let frame=160; frame<455; frame+=.25) {
    let prevX = Infinity;
    for (const [i,col] of sample(preset,frame).entries()) {
      assert.ok(Object.values(col).every(Number.isFinite));
      assert.ok(col.x<prevX && Math.abs(col.y-360)<=col.pitch/2);
      assert.ok(col.alpha>0 && col.alpha<=1 && col.widthScale>0 && col.blur>=0);
      assert.equal(col.digit, (([units,1][i] || 0)+col.offset)%10);
      prevX = col.x;
    }
  }
  for (let frame=380; frame<455; frame++) {
    const prev=sample(preset,frame-1), cols=sample(preset,frame);
    assert.equal(cols.length,5);
    for (const [i,col] of cols.entries()) {
      const rows=col.offset-prev[i].offset+(prev[i].y-col.y)/col.pitch;
      assert.ok(rows>.5 && rows<7, 'Frozen or discontinuous reel '+i+' at '+frame);
      assert.ok(col.y!==prev[i].y || col.digit!==prev[i].digit);
    }
    if(frame>=417)assert.ok(cols.every((col,i)=>col.y<prev[i].y || col.y-prev[i].y>col.pitch/2));
  }
}
console.log('All four presets passed the reel phase and geometry checks.');

// Trace calls only: no canvas, browser or image output. The final scene
// must still request actual glyphs and use the current frame on a seek.
require('../../reel-symbols.js');
require(path.join(__dirname,'..','..','signal-renderer.js'));
const renderer=Object.create(window.SignalCore.SignalRenderer.prototype);
const noop=()=>{};
const ctx={save:noop,restore:noop,clearRect:noop,fillRect:noop,drawImage:noop,
  createRadialGradient:()=>({addColorStop:noop})};
const calls=[];
Object.assign(renderer,{work:ctx,ctx,setDesign:noop,density:{fill:noop},flushShutter:noop,
  glyph:text=>({text,canvas:{width:400,height:400},inkW:250}),
  smear:(sprite,x,y,sx,sy,blur)=>calls.push([sprite.text,x,y,blur])});
const config={mainText:'18',sourcePreset:'AT',rollText:'',numberSize:320,numberGap:225,
  trail:70,flash:65,textColor:'#c8c8c8',bgColor:'#010101'};
function trace(frame,patch={}) {
  calls.length=0;
  renderer.render(frame,{...config,...patch});
  return calls.slice();
}
for(const frame of [356,379,380,382,398,399,400,416,421,444,454]){
  const strokes=trace(frame);
  for(const col of sample('AT',frame)){
    assert.ok(strokes.some(([text,x,y,blur])=>text===String(col.digit) &&
      Math.abs(x-col.x)<16 && Math.abs(y-col.y)<7 && blur>0));
  }
}
const reference=trace(399);
assert.ok(reference.every(([, , ,blur])=>blur>520*2.5));
assert.ok(reference.some(([, , ,blur])=>blur>520*6));
assert.ok(trace(399,{trail:35}).every(([, , ,blur])=>blur<520*4));
assert.notDeepEqual(reference,trace(400));
assert.notDeepEqual(reference,trace(399,{mainText:'42'}));
assert.ok(trace(399,{trail:0}).length===0);
assert.deepEqual(reference,trace(399));
assert.deepEqual(trace(455),[]);
console.log('High-speed glyph, shutter, seek and blackout checks passed.');
