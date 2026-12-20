// Check geometry, exposure and compatibility without drawing any images.
const assert = require('node:assert/strict');
const {SignalRenderer,displayText}=require('../../dist/signal-renderer.js');
const {defaults,decode}=require('../../dist/signal-settings.js');
const motion=require('../../dist/motion-data.js');
const symbols=require('../../dist/reel-symbols.js');
const widths=[280,157,251,249,294,254,279,252,290,279];
const renderer=Object.create(SignalRenderer.prototype);
const noop=()=>{};
global.document={createElement:()=>require('@napi-rs/canvas').createCanvas(1,1)};
const strokes=[], stops=[];
const ctx={save:noop,restore:noop,clearRect:noop,fillRect:noop,
  createRadialGradient:()=>({addColorStop(r,color){stops.push([r,parseFloat(color.split(',')[3])]);}}),
  drawImage(sprite,x,y,w,h) {
    if(sprite?.text===undefined)return;
    const sx=w/sprite.width,sy=h/sprite.height;
    strokes.push({text:sprite.text,x:x+w/2,y:y+h/2,sx,sy,ink:sprite.inkW*sx,height:sprite.inkH*sy,alpha:this.globalAlpha});
  }};
Object.assign(renderer,{ctx,work:ctx,frame:{},setDesign:noop,spacing:2,
  sweep:{getContext:()=>({putImageData:noop})},sweepPixels:{data:new Uint8ClampedArray(720*4)},
  glyph(text){
    const inkW=text==='−'?144:widths[+text]??300,inkH=text==='−'?52:299;
    return {inkW,inkH,canvas:{text,inkW,inkH,width:inkW+116,height:inkH+116}};
  }});
function trace(mainText,frame=120,patch={}) {
  strokes.length=0; stops.length=0;
  renderer.render(frame,{...defaults('AT'),leftText:'',rightText:'',mainText,...patch});
  return strokes.filter(s=>Math.abs(s.y-360)<120).sort((a,b)=>a.x-b.x);
}
// Trace the actual outline as well as the reel box. The IN capture holds
// the foot of the 7 at y=495, from x=520.6 to 628.7, after the kick.
{
  const reel=trace('17',129,{sourcePreset:'IN'})[1], points=[];
  let x=0,y=0,sy=1;
  const point=(u,v)=>points.push([x+u,y+sy*v]);
  const mask={save:noop,restore:noop,beginPath:noop,closePath:noop,fill:noop,drawImage:noop,
    translate(dx,dy){x+=dx;y+=dy;},scale(_,s){sy*=s;},moveTo:point,lineTo:point};
  global.document={createElement:()=>({getContext:()=>mask})};
  const {canvas}=SignalRenderer.prototype.glyph.call({
    type:defaults('IN'),glyphs:new Map(),glowRadius:0,work:{measureText:()=>({})}
  },'7');
  delete global.document;
  const outline=points.map(([u,v])=>[reel.x+u-canvas.width/2,reel.y+v-canvas.height/2]);
  const bottom=Math.max(...outline.map(p=>p[1]));
  const foot=outline.filter(p=>p[1]===bottom).map(p=>p[0]).sort((a,b)=>a-b);
  assert.ok(Math.abs(bottom-495)<.25,'7 bottom at IN F129: '+bottom);
  assert.equal(foot.length,2);
  assert.ok(Math.abs(foot[0]-520.6)<.25 && Math.abs(foot[1]-628.7)<.25);
  assert.equal(Math.min(...outline.map(p=>p[1])),reel.y-reel.height/2);
}
for(const input of ['125469','67890','17','71','47','8888','1047','7777','1111','0123','0']){
  const c=decode({version:2,keys:['AT'],presets:{AT:{mainText:input}}});
  assert.equal(c.presets.AT.mainText,input);
  for(const frame of [110,119,120,132,157,161]) {
    const digits=trace(input,frame);
    assert.equal(digits.map(d=>d.text).join(''),input.slice(0,4));
    const baseline=trace('8'.repeat(digits.length),frame);
    for(const [i,d] of digits.entries()){
      assert.ok(Math.abs(d.y-baseline[i].y)<1e-6);
      if(frame===110)assert.equal(d.y,360);
      assert.ok(Math.abs(d.height-digits[0].height)<1e-6);
      assert.ok(Math.abs(d.sx-digits[0].sx)<1e-6);
    }
    if(digits.length>=3){
      assert.ok(digits[0].x-digits[0].ink/2>141);
      assert.ok(digits.at(-1).x+digits.at(-1).ink/2<819);
      for(let i=1;i<digits.length;i++){
        const a=digits[i-1],b=digits[i];
        assert.ok(b.x-b.ink/2>a.x+a.ink/2);
      }
    }
  }
}
// The two reels jump together, then only the tens reel drifts back down.
// F129 here is F193 at 30 fps (F386 at 60 fps) in the full Studio timeline.
for(const [sourcePreset,value] of Object.entries({EZ:'10',HD:'14',IN:'17',AT:'18'})){
  const studio={settleWindow:.1,settleStagger:0,finalWidth:.6};
  const centres=f=>trace(value,f,{sourcePreset,studio}).map(s=>s.y);
  for(const [f,left,right] of [[118,359,362],[119,354,356],[129,356.73,356],[133,358,356],[153,362,356]]){
    const [a,b]=centres(f);
    assert.ok(Math.abs(a-left)<.01 && Math.abs(b-right)<.01,sourcePreset+' at F'+f);
  }
  const before=centres(129),between=centres(129.5),after=centres(130);
  assert.ok(before[0]<between[0] && between[0]<after[0]);
  assert.equal(between[1],356);
  assert.deepEqual(centres(129),before);
}
for(const text of ['1','7','A','z','-1','-a','-17','A1','aB','123','-Az7','7777','HD17']){
  const centres=f=>trace(text,f,{trail:0}).filter(d=>d.text!=='−').map(d=>d.y);
  const before=centres(118),kick=centres(119),after=centres(153);
  assert.equal(kick.length,text.replace(/^-/,'').length);
  for(const [i,y] of kick.entries()){
    const t=i/Math.max(1,kick.length-1);
    assert.ok(before[i]-y>=5-1e-6,text+' missed the kick');
    assert.ok(Math.abs(y-(354+2*t))<1e-6,text+' kick position');
    assert.ok(Math.abs(after[i]-(362-6*t))<1e-6,text+' return position');
  }
  const last=centres(163.5),rolling=centres(164);
  assert.ok(last.every((y,i)=>Math.abs(rolling[i]-y)<2),text+' jumped at handoff');
}
console.log('PASS: 1–4 reel kick, independent return, subframe seeking and roll handoff.');
assert.equal(displayText('你好2026'),'2026');
assert.equal(displayText('中文𠮷78'),'78');
assert.equal(displayText('−０１７'),'-017');
assert.equal(displayText('-1234'),'-123');
assert.equal(displayText('1234'),'1234');
assert.equal(symbols.valid('-9999'),false);
for(const value of ['-1','-7','-17','-44','-123','-017','-999']){
  const row=trace(value);
  assert.equal(row.map(s=>s.text).join(''),'−'+value.slice(1));
  const [sign,first]=row;
  assert.ok(sign.x-sign.ink/2>145 && row.at(-1).x+row.at(-1).ink/2<816);
  assert.ok(sign.x+sign.ink/2<first.x-first.ink/2,value+' sign overlaps');
  for(const f of [82,120,164,210,240,260,310,321,355]){
    trace(value,f,{trail:0});
    const signs=strokes.filter(s=>s.text==='−');
    assert.equal(signs.length,f<=321?1:0);
    if(signs.length)assert.equal(signs[0].y,360);
    assert.ok(strokes.every(s=>/^[0-9−]$/.test(s.text)));
  }
}
for(const duration of [.5,1,1.4]){
  const measure=t=>trace('-017',200+t*duration,{trail:0,leftText:'<AT',labelExit:200,exitDuration:duration});
  const start=measure(0);
  const get=(row,text)=>row.find(s=>s.text===text);
  const sign=get(start,'−'), label=get(start,'<AT');
  let previous=sign.x;
  for(let t=1;t<=126;t++){
    const row=measure(t), current=get(row,'−');
    assert.ok(current.x<previous);
    assert.equal(current.y,360);
    assert.equal(current.alpha,1);
    const left=get(row,'<AT');
    assert.ok(current.x-left.x>=sign.x-label.x);
    assert.ok(Math.abs((sign.x-current.x)-.9*(label.x-left.x))<1e-6);
    previous=current.x;
  }
  assert.ok(get(measure(127),'−').x<previous);
  assert.ok(!get(measure(160),'−'));
}
console.log('PASS: minus slides out with the left label without fading or rolling.');
// Inspect all draw calls, including the rows outside the title whose
// halos previously leaked across the top and bottom of a grid cell.
for(const text of ['HD17','7878','A1b']){
  for(const frame of [97,99,110,120,145,161,164,167]){
    for(const rowPitch of [400,520,660]){
      trace(text,frame,{rowPitch,trail:0});
      assert.equal(strokes.length,text.length,text+' leaked another row at F'+frame);
    }
  }
  trace(text,80,{trail:0});
  assert.ok(strokes.length>text.length,'entering rows should be visible');
  trace(text,210,{trail:0});
  assert.ok(strokes.length>text.length,'moving rows should be visible');
}
const ones=['1','123','1234'].map(t=>trace(t)[0].ink);
assert.ok(ones[0]>ones[1] && ones[1]>ones[2]);
assert.ok(trace('1234',120,{numberGap:140})[0].ink<ones[2]);
assert.ok(stops[10][1]>.94,'resting digits should remain bright at 250px radius');
assert.ok(stops.at(-1)[1]<.05,'corners still vignetted');
// Compare relative luminance so the user's brightness control stays independent.
for(const value of ['1','10','14','17','18']){
  for(const f of [105,120,153,161]){
    trace(value,f);
    assert.equal(stops[0][1],1);
    assert.ok(Math.abs(stops[10][1]-150/209)<.01,value+' edge exposure at F'+f);
  }
}
trace('10',120,{vignette:0});
assert.ok(stops.every(([,alpha])=>alpha===1));
trace('10',197);
const rolling=stops.map(([,alpha])=>alpha);
trace('1234',197);
assert.deepEqual(stops.map(([,alpha])=>alpha),rolling);
assert.deepEqual(trace('7777',102).map(d=>d.y),trace('4444',102).map(d=>d.y));
// Disable shutter sub-sampling to count reel centres rather than blur taps.
assert.equal(new Set(trace('1234',90,{trail:0}).map(d=>d.y)).size,4);
for(const frame of [185,230,310,395]){
  const columns=motion.titleColumns(4,frame);
  assert.equal(new Set(columns.map(c=>c.y.toFixed(5))).size,4);
}
const {symbolAt,alphabet}=symbols;
for(const [first,last,all] of [['A','Z','ABCDEFGHIJKLMNOPQRSTUVWXYZ'],['a','z','abcdefghijklmnopqrstuvwxyz'],['0','9','0123456789']]){
  assert.equal(symbolAt(first,-1),last);
  assert.equal(symbolAt(last,1),first);
  assert.equal(alphabet(first),all);
  assert.equal(Array.from(all,(_,i)=>symbolAt(first,i)).join(''),all);
}
const wide=trace('7878');
const span=wide[3].x+wide[3].ink/2-wide[0].x+wide[0].ink/2;
assert.ok(span>635&&span<665,'four digits should use about two thirds of the panel');
assert.equal(trace('A1b2',120,{rollText:'中文,1234'}).map(d=>d.text).join(''),'A1b2');
// Count the cycles on the 720-row scan strip without rasterizing a frame.
function cycles(frame,spacing){
  renderer.spacing=spacing;
  // A 25.5 midpoint puts the crossings exactly between two alpha bytes.
  renderer.drawSweep(frame,.1);
  const values=renderer.sweepPixels.data;
  let count=0;
  for(let i=7;i<values.length;i+=4)if(values[i-4]<=25 && values[i]>25)count++;
  return count;
}
// Above 360 cycles the sampled strip folds back toward lower frequencies.
// Doubling the line spacing reveals the underlying unaliased rate.
for(const [frame,expected] of [[129,384],[240,380],[300,362],[320,353],[350,339],[399,324],[454,317]]){
  assert.ok(Math.abs(cycles(frame,2)-Math.min(expected,720-expected))<=1,'scan frequency F'+frame);
  assert.ok(Math.abs(cycles(frame,4)-expected/2)<=1,'wide spacing F'+frame);
}
cycles(129,2);
const holdScan=renderer.sweepPixels.data.slice();
cycles(329.5,4);
cycles(129,2);
assert.deepEqual(renderer.sweepPixels.data,holdScan,'scan phase changed after a seek');
trace('17',455);
assert.ok(stops[5][1]<.1 && stops.at(-1)[1]>.5);
trace('17',457);
assert.equal(stops.length,0);
console.log('PASS: 4-character titles, retained legacy data, consistent glyph alignment, proportional 1, 7, clearance and exposure.');

