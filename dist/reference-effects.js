/* SIGNAL, 30 fps. Channel compositing adapted from SignalDistortion in
 * Lylighte/signal-replica (MIT, Copyright (c) 2026 Lylighte).
 * The four source clips share the same 24 px tear grid and burst timings.
 * The masks below operate on live glyphs, including user-edited sequences. */
import {createCanvasColorStyle} from './themes.js';
const PANEL = 960, H = 720, PAD = 224;
const clamp = value => Math.max(0, Math.min(1, value));
// Draw in capture coordinates. Source rectangles in drawImage are
// physical pixels, including when a 4K panel shares the same cut masks.
let ratio=1, W=PANEL;
const surface = (w = W, h = H + PAD, scale=ratio) => {
  const canvas = document.createElement('canvas');
  canvas.width=w*scale;
  canvas.height=h*scale;
  const ctx=canvas.getContext('2d');
  if(scale!==1)ctx.scale(scale,scale);
  return ctx;
};
let work, tint, grainMap;
const heldFrames = new WeakMap();
function blit(ctx,image,x=0,y=0){
  if(ratio===1)ctx.drawImage(image,x,y);
  else ctx.drawImage(image,x,y,image.width/ratio,image.height/ratio);
}

// Disjoint rectangles in 24 px cells, [column, row, width, height].
// Narrow lines grow into steps, then the negative repeats a shorter cut.
const lines = [[24,13,6,1], [11,15,19,1], [2,17,32,1], [9,20,2,1]];
const lower = [[32,24,8,1], [0,25,40,2], [0,27,7,1], [4,29,7,3]];
const thin = [...lines, [7,27,33,1], [0,28,17,1], [4,29,7,3]];
const returnLines = [...lines, [34,19,1,1], [4,21,20,1], ...lower];
const steps = [
  [24,13,6,1], [11,15,19,1], [10,16,30,1], [34,17,6,1], [0,17,2,1],
  [0,18,40,1], [0,19,34,1]
];
const upperBand = [[0,6,40,3], [0,9,21,1], [36,5,4,1]];
const full = [
  [0,-2,40,7], [0,5,36,1], ...steps, [9,20,2,1], [4,21,36,1],
  [0,22,40,2], [0,24,32,1], [7,27,33,1], [0,28,40,1],
  [0,29,4,3], [11,29,29,3]
];
const middle = [...upperBand, ...steps, [9,20,2,1], [4,21,20,1], ...lower];
const negative = [...upperBand, ...steps, [34,19,6,1], [0,20,9,1], [11,20,29,1], [0,21,4,1], ...lower];

// The last burst sweeps above the screen. Its lower bands move into view
// from outside the frame, so keep the mask taller than the visible stage.
const sweepBase = (shift = 0) => [
  [9,9,31,1], [0,10,40,3], [0,13,28,1],
  [33+shift,21,7-shift,1], [0,22,40,1], [5+shift,23,30,1], [18+shift,24,22-shift,1],
  [0,25,31,1], [31,26,9,1], [0,27,40,1], [0,28,19,2],
  [0,30,40,1], [31,31,9,1], [0,32,31,1], [19,33,21,1],
  [6,34,30,1], [0,35,40,1]
];
const sweep = [[4,1,20,1], [24,4,16,1], [0,5,40,3], [0,8,7,1], ...sweepBase()];
const peak = [[34,2,6,2], [0,4,22,1], [8,7,32,1], [0,8,7,1], ...sweepBase(1)];
const tail = [
  [28,14,12,1], [0,15,40,7], [0,25,18,1], [31,26,9,1],
  [0,27,40,2], [0,29,19,2], [0,31,40,2], [31,33,9,1]
];
const breaks = (x) => [
  [x,2,40-x,1], [0,3,40,1], [0,4,x+11,1], [x,5,40-x,1]
];
const tailA = [...breaks(24), [0,6,40,3], [0,9,7,1],
  [0,22,33,1], [0,24,5,1], [35,24,5,1], ...tail];
const tailB = [
  [4,2,15,1], [24,2,16,1], [0,3,40,2], [0,5,24,1], [7,9,33,1],
  [0,10,10,1], [0,22,33,1], [0,24,4,1], [34,24,6,1], ...tail
];
const tailC = [...breaks(25), [0,6,40,2], [0,8,8,1], [7,9,33,1],
  [0,10,9,1], [0,22,32,1], [0,24,4,1], [34,24,6,1], ...tail];

// Each tuple sets the mask, polarity and RGB vertical offsets.
// The first 18 frames repeat 343 frames later over the exposed reels.
const cuts = {
  78: [thin, false, [-1,-1,-2]],
  79: [full, false, [-8,-4,-12]],
  80: [full, false, [-6,-3,-9]],
  81: [middle, false, [-5,-3,-8]],
  86: [negative, true, [-6,-3,-10]],
  87: [negative, true, [-5,-2,-8]],
  88: [negative, true, [-2,-1,-4]],
  89: [returnLines, true, [0,0,0]],
  90: [returnLines, true, [0,0,0]],
  444: [sweep, true, [-15,0,2]],
  445: [peak, true, [-146,-80,-71]],
  447: [tailA, true, [-107,-66,-60]],
  448: [tailB, true, [-5,-3,-3]],
  449: [tailA, true, [-16,-10,-9]],
  450: [tailC, true, [-1,-1,-1]]
};
const washFrames = new Set([74,76,94,417,419]);
const inversions = new Set([75,91,92,93,418,434,436,437,438,439]);
// After the first tear only the lower steps linger. The next two
// afterimages switch polarity before the bright negative at F86.
const echoes = {82:lower,83:full,84:[...upperBand,...lines,...lower],85:negative,425:middle,426:negative,
  427:negative,428:negative,440:tailB,441:tailC,442:tailB,443:tailC,451:tailC};

function path(ctx, bars, invert = false) {
  ctx.beginPath();
  if (invert) ctx.rect(0,0,W,H+PAD);
  for(let left=0;left<W;left+=PANEL){
    for (const [x,y,w,h] of bars) ctx.rect(left+x*24,y*24,w*24,h*24);
  }
  ctx.clip('evenodd');
}
function fill(ctx, color, opacity, mode = 'source-over') {
  if (opacity <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(opacity);
  ctx.globalCompositeOperation = mode;
  ctx.fillStyle = color.startsWith('linear-gradient(')
    ? createCanvasColorStyle(ctx,color,{x:0,y:0,width:W,height:H}) : color;
  ctx.fillRect(0,0,W,H+PAD);
  ctx.restore();
}
function copy(ctx, target) {
  target ??= (work ??= surface());
  target.clearRect(0,0,W,H+PAD);
  blit(target,ctx.canvas);
  // Refresh the offscreen rows on every capture so seeking never mixes
  // the tail of an earlier burst into the lower edge of a shifted frame.
  target.drawImage(ctx.canvas,0,(H-2)*ratio,W*ratio,2*ratio,0,H,W,PAD);
}

// A full negative has its own exposure. The grey flash on either side
// can be disabled without removing the dark-on-light image at F075.
function customFlash(c){
  const color=c.theme?.flashColor;
  return color && color!=='#ffffff' ? color : null;
}
function negativeFrame(ctx, frame, c) {
  const opacity = clamp((c.inversion ?? 100) / 100) * (frame >= 436 ? .78 : 1);
  if (!opacity) return;
  const white = c.flashBrightness ?? 216;
  const palette=customFlash(c);
  copy(ctx);
  if (frame === 75) {
    // The first negative between two grey frames is less contrasty.
    fill(work, palette||'#fff', 1, 'difference');
    fill(work, '#000', 1 - white / 255);
  } else {
    // F91–93 and the exposed reels peak at the flash white. Subtract
    // from that white to reach black without folding highlights.
    const ceiling = palette||'rgb('+white+','+white+','+white+')';
    fill(work, ceiling, 1, 'darken');
    fill(work, ceiling, 1, 'difference');
  }
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.drawImage(work.canvas, 0, 0, W*ratio, H*ratio, 0, 0, W, H);
  ctx.restore();
}

// A stable block texture avoids changing noise when a paused frame is
// revisited. Generate it only once, with dark scratches and color flecks.
function texture() {
  if (grainMap) return grainMap;
  const g = surface(PANEL/2,(H+PAD)/2,1);
  let seed = 151;
  const random = () => ((seed = Math.imul(seed,1664525)+1013904223|0) >>> 0) / 4294967296;
  for (let i=0; i<400; i++) {
    const x = Math.floor(random()*40)*12, y = Math.floor(random()*38)*12;
    const w = 3+Math.floor(random()*10), h = 2+Math.floor(random()*11);
    g.fillStyle = i%4 ? '#18181c' : ['#ce2017','#0064a9','#1abb42','#9525e4'][i%7%4];
    g.globalAlpha = .04+random()*.18;
    g.fillRect(x,y,w,h);
    g.fillStyle = i%2 ? '#020202' : '#ffffff';
    g.globalAlpha = .15+random()*.25;
    for (let j=0; j<h; j+=2) g.fillRect(x+random()*w,y+j,1+random()*w*.5,.65);
  }
  grainMap = g.canvas;
  return grainMap;
}
function staticNoise(ctx, strength) {
  if (strength<=0) return;
  ctx.save();
  ctx.globalAlpha = clamp(strength);
  for(let x=0;x<W;x+=PANEL)ctx.drawImage(texture(),x,0,PANEL,H+PAD);
  ctx.restore();
}

// Tint an opaque copy per channel and add the three displaced images.
// Where all channels coincide the original colors are left intact.
function separate(ctx, offsets, amount, ghost = 0) {
  const [r,g,b] = offsets;
  if (!amount || (!r && !g && !b)) {
    blit(ctx,work.canvas,0);
    return;
  }
  tint ??= surface();
  const h = Math.min(H+PAD, H + Math.ceil(Math.max(-r,-g,-b,0)*amount));
  ctx.save();
  fill(ctx,'black',1-ghost);
  ctx.globalCompositeOperation = 'lighter';
  // The lifted red exposure carries a little green at the peak impulse.
  const bleed=ghost ? Math.round(20*clamp(amount)) : 0;
  for (const [color,dy] of [['rgb(255,'+bleed+',0)',r],['rgb(0,'+(255-bleed)+',0)',g],['#0000ff',b]]) {
    tint.clearRect(0,0,W,h);
    tint.drawImage(work.canvas,0,0,W*ratio,h*ratio,0,0,W,h);
    tint.globalCompositeOperation = 'multiply';
    tint.fillStyle = color;
    tint.fillRect(0,0,W,h);
    tint.globalCompositeOperation = 'source-over';
    const y = Math.round(dy*amount);
    ctx.drawImage(tint.canvas,0,0,W*ratio,h*ratio,0,y,W,h);
    if (y>0) ctx.drawImage(tint.canvas,0,0,W*ratio,ratio,0,0,W,y);
  }
  ctx.restore();
}

// The torn patches replay two consecutive exposures. On F79 and F87
// the outgoing row sits lower than on F80 and F88. Sample its exact
// 30 Hz time even if the first request lands between two frames.
export function heldExposure(frame){
  const key=cutKey(frame);
  if(key>90 || !cuts[key])return null;
  return frame>=417 ? 421 : (frame%2 ? 77 : 78);
}
function stalledSignal(ctx, frame, c, renderer) {
  const start = heldExposure(frame);
  const key = ratio + '/' + start + '/' + (renderer.realtime?1:0) + JSON.stringify(c);
  const cached=heldFrames.get(renderer);
  if(cached?.key===key)return cached.held.canvas;
  const held=cached?.ratio===ratio ? cached.held : surface(W,H);
  renderer.render(start,c);
  held.clearRect(0,0,W,H);
  blit(held,ctx.canvas);
  ctx.clearRect(0,0,W,H);
  blit(ctx,work.canvas,0);
  heldFrames.set(renderer,{key,held,ratio});
  return held.canvas;
}
// The stalled strip gets a second exposure, while the live negative
// retains a fraction of its light. Other cuts use unit contrast.
// [additional held light, reduction in live contrast]
const entryExposure = {
  78:[.24,0], 79:[.24,.22], 80:[.24,.22], 81:[.38,.22],
  86:[.16,.13], 87:[.16,.08]
};
function cut(ctx, frame, key, flash, glitch, grain, c, renderer, drawHeld) {
  if (!flash) return;
  const [bars,inverted,offsets] = cuts[key];
  const exit = frame>=417;
  const [gain,loss] = exit ? [key===81 ? .15 : 0,0] : entryExposure[key] ?? [0,0];
  copy(ctx);
  if (key<=90 && renderer) {
    if(!drawHeld){
      const still = stalledSignal(ctx,frame,c,renderer);
      drawHeld=target=>blit(target,still,0);
    }
    work.save();
    path(work,bars,!inverted);
    work.globalAlpha = flash;
    drawHeld(work);
    if (gain) {
      work.globalCompositeOperation = 'lighter';
      work.globalAlpha = flash*gain;
      drawHeld(work);
    }
    work.restore();
  }
  work.save();
  path(work,bars,inverted);
  fill(work,'#000',flash*loss);
  fill(work,customFlash(c)||'#dadada',flash,'difference');
  work.restore();
  if (key<=81) {
    if (exit) fill(work,key===81 ? '#d8d8d8' : '#b5b5b5',flash*.20);
    else {
      // In the first burst the black pedestal rises to ~25, while the
      // inverted background is capped at ~168 rather than full white.
      fill(work,'#414141',flash*.33);
      work.save();
      path(work,bars,true);
      fill(work,'#363636',flash*.10,'screen');
      work.restore();
    }
  } else if (key>=447) {
    fill(work,'#dbdbdb',flash*.21);
  } else if (key>=86 && key<=90) {
    // The moving negative is still visible in the dark parts of the
    // stalled strip. A flat grey lift would erase the counters there.
    work.save();
    path(work,bars);
    if (exit) {
      fill(work,'#444444',flash*Math.max(0,89-key)/4,'lighter');
    } else {
      tint ??= surface();
      copy(ctx,tint);
      fill(tint,customFlash(c)||'#dadada',1,'difference');
      work.globalCompositeOperation='lighter';
      work.globalAlpha=flash*[41,35,32,30,30][key-86]/218;
      blit(work,tint.canvas,0);
    }
    work.restore();
  }
  if (key===445 || key===447) {
    work.save();
    work.globalCompositeOperation = 'lighter';
    work.globalAlpha = flash*(key===445 ? .11 : .06);
    blit(work,work.canvas,0);
    work.restore();
  }
  staticNoise(work,grain*flash*(key>=89 && key<=90 ? .19 : .45));
  separate(ctx,offsets,glitch*flash);
}

// Short pre-roll interference. Offsets are relative to the held frame.
// The strongest impulse lifts the red channel by 167 px and leaves an
// attenuated image of the unmoved digits behind the cyan channel.
const pulses = {
  //    red  green blue  gain   blocks    active rows
  140: [0,0,-1,          .00,   .36,     middle],
  141: [-5,-4,-8,        .01,   .36,     middle],
  142: [-4,-3,-6,        .01,   .36,     middle],
  143: [-4,-3,-6,        .17,   .32,     middle],
  148: [-6,-4,-9,        .21,   .20,     negative],
  149: [-5,-3,-8,        .12,   .24,     negative],
  150: [-2,-1,-4,        .05,   .24,     negative],
  151: [0,0,0,           .00,   .12,     lines],
  152: [0,0,0,           .00,   .10,     lines],
  159: [0,0,0,           .00,   .26,     upperBand],
  160: [0,0,0,           .00,   .16,     upperBand],
  162: [-6,-4,-4,        .01,   .15,     upperBand],
  163: [-34,-20,-18,     .01,   .17,     upperBand],
  164: [-167,-102,-92,   .00,   .25,     upperBand],
  165: [-39,-25,-22,     .16,   .13,     upperBand],
  170: [0,0,0,           .00,   .30,     middle]
};
// The two tears retain their height while their displacement changes.
// Each row gives the horizontal travel of the thin and wide band.
const slices = [[-15,8],[-29,14],[-52,25],[-45,23]];
function pulse(ctx, frame, glitch, grain) {
  if (!glitch) return;
  const [r,g,b,gain,noise,bars] = pulses[frame];
  const rush = frame>=162 && frame<=165;
  const x = rush ? Math.round(glitch*[1,1,2,1][frame-162]) : 0;
  copy(ctx);
  if (rush) {
    blit(work,ctx.canvas,x);
    const [thin,wide] = slices[frame-162];
    for (const [y,h,dx] of [[254,12,thin],[368,80,wide]]) {
      work.drawImage(ctx.canvas,0,y*ratio,W*ratio,h*ratio,x+Math.round(dx*glitch),y,W,h);
    }
  }
  work.save();
  work.globalCompositeOperation = 'lighter';
  if (gain) {
    work.globalAlpha = clamp(gain*glitch);
    blit(work,ctx.canvas,x);
  }
  path(work,bars,bars===middle);
  work.globalAlpha = clamp(glitch*(frame===148 ? .28 : bars===middle ? .10 : .16));
  blit(work,ctx.canvas,x);
  work.restore();
  staticNoise(work,grain*glitch*noise);
  separate(ctx,[r,g,b],glitch,frame===164 ? .15*clamp(glitch) : 0);
}

const cutKey = frame => frame>=421 && frame<=433 ? frame-343 : frame;
// The white field of the first negative is scanned *after* tearing.
// Depth and phase are relative to the middle scan line at y=360.
const negativeScan = [
  [.009,-1.29],[.011,1.25],[.014,-1.38],[.014,-1.29],
  [.014,-2.33],[.014,-2.44],[.019,-2.49],[.019,-2.49]
];
function scanField(ctx,renderer,frame,c,amount,[depth,phase]){
  const scan=Math.min(4,(c.scan??c.grain??0)/25);
  const loss=depth*scan*amount;
  if (!renderer?.drawSweep || !(loss>0)) return;
  // Offset the mean loss of the black scan strip without lifting black.
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  ctx.globalAlpha=loss/(1-loss);
  blit(ctx,ctx.canvas,0);
  ctx.restore();
  if(W===PANEL)renderer.drawSweep(frame,loss,phase);
  else ctx.drawImage(renderer.sweepMask(frame,loss,phase),0,0,W,H);
}
// F164 retains the stationary shadow while the shifted highlights flatten.
// These thin scan dropouts sit on top of the soft exposure.
function peakImpulse(ctx,c,glitch){
  const strength=clamp(glitch);
  ctx.save();
  ctx.globalCompositeOperation='screen';
  ctx.globalAlpha=.42*strength;
  blit(ctx,ctx.canvas);
  ctx.globalCompositeOperation='darken';
  ctx.globalAlpha=.74*strength;
  const ceiling=ctx.createLinearGradient(0,0,0,H);
  for(const [y,color] of [[0,'#bcbdbe'],[200,'#bcbdbe'],[216,'#dfdfe0'],[230,'#dfdfe0'],
    [231,'#bdb9bc'],[340,'#bdb9bc'],[364,'#bdb9d2'],[H,'#bdb9d2']]){
    ceiling.addColorStop(y/H,color);
  }
  ctx.fillStyle=ceiling;
  ctx.fillRect(0,0,W,H);
  ctx.restore();
  const scan=clamp((c.scan??c.grain??0)/25)*strength;
  if(!scan)return;
  // Copy only the affected strip once, even for a supersampled export.
  work.drawImage(ctx.canvas,0,246*ratio,W*ratio,96*ratio,0,0,W,96);
  ctx.save();
  for(const [y,depth] of [[247,-.09],[250,.09],[251,-.12],[255,-.10],[273,-.08],[277,-.12],
    [282,.10],[285,-.10],[294,-.08],[295,.11],[307,.08],[309,-.11],[312,.06],[313,-.07],[317,-.08],[340,.12]]){
    ctx.globalCompositeOperation=depth>0?'lighter':'source-over';
    ctx.globalAlpha=Math.abs(depth)*scan;
    if(depth>0)ctx.drawImage(work.canvas,0,(y-246)*ratio,W*ratio,ratio,0,y,W,1);
    else{ctx.fillStyle='black';ctx.fillRect(0,y,W,1);}
  }
  ctx.restore();
}
function soften(ctx, radius) {
  if (radius<.1 || !('filter' in ctx)) return;
  work.clearRect(0,0,W,H);
  blit(work,ctx.canvas);
  ctx.save();
  // A horizontal strip has independent panes. Keep the outermost sample
  // of each pane unfiltered so the blur cannot pick up its neighbour.
  if(W>PANEL){
    const inset=Math.ceil(3*radius*ratio)/ratio;
    ctx.beginPath();
    for(let x=0;x<W;x+=PANEL)ctx.rect(x+inset,0,PANEL-2*inset,H);
    ctx.clip();
  }
  ctx.filter='blur('+radius*ratio+'px)';
  ctx.drawImage(work.canvas,0,0,W*ratio,H*ratio,0,0,W,H);
  ctx.restore();
}
// Negative passes lose the fine scan texture. The cuts retain part of
// it as the live and held reels are mixed before channel separation.
function tailTexture(frame,c) {
  if(c.glitch===0)return 1;
  if (inversions.has(frame)) return 1-clamp((c.inversion??100)/100);
  const key=cutKey(frame);
  if (!cuts[key]) return 1;
  const retained=key===89 || key===90 ? .05 : cuts[key][1] ? .24 : .5;
  const tear=c.tear==null ? (c.flash??65)/65 : c.tear/100;
  return 1-(1-retained)*clamp(tear);
}
export function hasEffects(frame){
  return (frame>=74 && frame<=94) || (frame>=140 && frame<=170) || (frame>=417 && frame<=451);
}
// Vertical RGB offsets and the 24px cut mask can run once across a row.
// The horizontal impulse slices at F162–165 still need isolated panels.
export function canBatchEffects(frame,c){
  return (frame<162 || frame>165) && !customFlash(c)?.startsWith('linear-gradient(');
}
function apply(ctx, time, c, renderer, drawHeld, columns=1) {
  const frame = Math.floor(time*30+1e-6);
  if(ratio!==(renderer?.ratio??1) || W!==PANEL*columns){
    ratio=renderer?.ratio??1;
    W=PANEL*columns;
    work=tint=null;
  }
  if (!hasEffects(frame) || c.glitch===0) return;
  const flash = clamp((c.flash??65)/65);
  const glitch = Math.max(0,(c.glitch??75)/75);
  const grain = Math.max(0,(c.grain??25)/25);
  const key = cutKey(frame);
  const tear = clamp((c.tear??flash*100)/100);
  if (washFrames.has(frame)) {
    const grey = c.washBrightness ?? 108;
    fill(ctx,customFlash(c)||'rgb('+grey+','+grey+','+grey+')',flash);
  } else if (inversions.has(frame)) {
    negativeFrame(ctx,frame,c);
  } else if (cuts[key]) {
    cut(ctx,frame,key,tear,glitch,grain,c,renderer,drawHeld);
    soften(ctx,.75*tear);
  } else if (echoes[frame]) {
    ctx.save();
    if(frame<86)fill(ctx,'#030303',flash,'lighter');
    path(ctx,echoes[frame],frame===84 || frame===85);
    fill(ctx,'#d9d9d9',flash*(frame<86 ? .038 : frame>439 ? .065 : .044),'difference');
    ctx.restore();
  } else if (pulses[frame]) {
    pulse(ctx,frame,glitch,grain);
  }
  if (frame>=86 && frame<=93) {
    const amount=frame>90 ? clamp((c.inversion??100)/100) : tear;
    scanField(ctx,renderer,frame,c,amount,negativeScan[frame-86]);
  } else if (frame>=162 && frame<=165) {
    soften(ctx,[1.6,3,1.25,3][frame-162]*glitch);
    if(frame===164)peakImpulse(ctx,c,glitch);
    scanField(ctx,renderer,frame,c,clamp(glitch),[.009,-2.53]);
  }
}
export const isNegative = f => inversions.has(f), isCut = f => !!cuts[cutKey(f)];

export { apply, tailTexture };
