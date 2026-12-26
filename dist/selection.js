import {createCanvasColorStyle,hasCustomGlow} from './themes.js';
/* SIGNAL opening. Adapted from Lylighte/signal-replica's option layout,
 * per-letter exit and glyph cache (MIT, see ../LICENSE).
 * Positions use original 960 × 720 pixels. No video frames are sampled at runtime.
 */
const clamp = x => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => a + (b - a) * t;
const starts = [275.5, 416, 552, 685];
function positions(count) {
  if (count === 4) return starts.slice();
  const gap = Math.min(137, 720 / Math.max(1, count - 1));
  return Array.from({length: count}, (_, i) => 480 + (i - (count - 1) / 2) * gap);
}

// Horizontal displacement of the selected label, measured at 30 Hz from
// frame 15. The rightmost label reaches peak speed five frames earlier.
const center = [0,.5,1,1.5,2,2.7,3.4,4.4,5.4,6.7,8.1,9.7,11.5,13.5,16,18.7,
  21.7,25.5,29.7,34.9,41.2,48.9,59.1,73.4,96.7,130.7,153.5,166.7,175.7,
  181.9,186.9,190.6,193.7,196,198,199.6,200.8,201.9,202.6,203.3,203.8,204.2,204.5];
const early = [0,.6,1.2,1.9,2.7,3.7,4.9,6.4,8.1,10.2,12.7,15.4,19,23,28,
  34.2,42,52.2,66.8,88.7,116.5,138.4,152.9,163.1,171.1,177.1,182.1,186.1,
  189.6,192.4,194.9,197,198.7,200.2,201.5,202.4,203.2,204,204.5,205];
const open = [0,.2,.4,.6,.9,1.3,1.8,2.4,3.2,4.1,5.1,6.6,8.7,11.8,16.5,68.4];
const sample = (track, i) => track[Math.max(0, Math.min(track.length - 1, i))];

// The two sides move independently. Each row gives the first frame
// followed by displacements of the four letters. A scalar moves the
// entire label together. Extra characters follow the same spacing curve.
const right = [
  [15,0,1,2,3.4,5.1,7.3,9.9,13,16.7,21.1,26.9,34.1,43.2,54.9,70.1,90.5,119,162,231,580],
  [15,0,1.2,2.1,3.2,4.5,6.2,8.2,10.7,13.7,17.3,22.1,28.1,36,46.1,59.6,78.1,104.8,144.6,213,500],
  [15,0,.9,1.6,2.2,3.1,4.1,5.4,6.7,8.5,10.5,12.8,15.2,18.3,21.5,25.4,29.8,34.8,40.8]
];
const exits = [
  [null, [21,
    [9.5,9.9,10,10],[12.6,13,13,13.1],[15.7,16.7,16.7,16.8],[19.4,21.1,21.1,21.2],
    [23.7,26.3,27,27],[28.8,32.6,34.1,34.2],[34.4,40.4,43.3,43.3],[40.8,48.8,53.9,54.9],
    [48.2,58,66.5,70.1],[56.6,68.4,80.6,88.3],[66.2,80.9,95.8,110.4],[77.5,95.9,114.3,132.7],
    [91,114.2,137.9,161.2],[106.7,137.8,169,200.1],[125.7,166.5,214.5,249.3],
    [149.7,198.2,253.6,296.1],[181.2,234.8,295.5,343.2],[225.5,282.7,332.6,398.3],
    [297.5,357.5,409.4,477],[401.4,463.5,522,585],470,512,540,559,572,595,690]],
  [[23,
    [.9,1.4,1.5,1.6],[1,1.7,1.8,1.9],[.9,2.2,2.2,2.3],[.8,2.7,2.8,2.8],
    [0,3.1,3.3,3.4],[-.8,3.6,4,4],[-3.3,3,4.7,4.8],[-7.7,1.8,5.5,5.7],
    [-15.4,-.9,6.5,6.7],[-28.8,-10.5,3.2,7.9],[-54,-30.6,-7.2,6.9],[-105,-74.2,-43.1,-12.1],
    [-194,-153,-112,-71.5],[-274,-232,-184,-135],-185,-221,-249,-267,-282,-295,-310,-340,-390],
    null,[21,
    [8,8.2,8.2,8.2],[10,10.7,10.7,10.8],[12.7,13.7,13.7,13.7],[15.5,17.1,17.2,17.3],
    [18.8,21.7,22.1,22.1],[22.8,27.1,28.1,28.1],[27,33.4,35.9,35.9],[32.1,41,45.1,46],
    [37.7,48.9,55.9,59.2],[44.2,56.4,68.1,76],[51.7,66.5,81.2,96],[60.4,78.6,97.2,115.3],
    [70.7,94,117.7,141.1],[82.9,114,145,177],[97.6,138.5,179.4,220],[116.1,164.6,213.2,261.4],
    [140,193.6,255,302.3],[174.7,232,289.5,346],[229.8,290.5,350,411],[309.5,373,438,506],
    364,395,414,430,445,510]],
  [[21,
    [-1.1,-.8,-.7,-.8],[-1.6,-1,-1,-1.1],[-2.6,-1.4,-1.4,-1.4],[-3.4,-1.9,-1.8,-1.8],
    [-5.4,-3,-2.3,-2.3],[-8.2,-4.4,-3,-2.9],[-12.5,-6.4,-3.5,-3.6],[-18.3,-10.6,-5.2,-4.2],
    [-27.1,-17.2,-8.7,-5.4],[-40,-28.1,-16.1,-8.2],[-60.1,-45.4,-30.5,-16.1],
    [-92.9,-74.6,-56.2,-37.9],[-151.3,-127.8,-104.1,-80.5],[-264,-233.5,-202.8,-171.2],-410],
    [35,[-47.2,-20.1,-14.2,-14.2],[-159,-109.9,-61.1,-26.9],[-252.9,-199.1,-145.2,-91.8],
    [-333,-273.9,-216.4,-159.2],[-398,-339.2,-279.1,-219.4],[-460,-396,-337.2,-275.1],
    [-511,-449,-386,-320.5],[-557,-488,-421,-356.9],-387,-413,-432,-451,-480,-550],
    null,[33,[47.8,65.2,70.9,70.9],[56,87.1,118.5,143.3],[65.9,106.9,147.8,188.8],
    [78.4,127.1,175.6,224],[94.7,148.6,201.8,256],[117.9,175.2,232.6,290],
    [155,215.5,277,338],[209.4,271.6,334,399],245.8,266.6,281.6,292.5,310,351,406]],
  [[21,[-5.6,-4.9,-5,-5],[-7.6,-6.4,-6.5,-6.5],[-10.1,-8.5,-8,-8],[-13.9,-11.3,-10.2,-10.2],
    [-18.8,-14.7,-12.8,-12.7],[-25.1,-19.9,-16.3,-15.6],[-34.3,-27.6,-21.6,-19.2],
    [-46.4,-38.4,-30.4,-24.7],[-63.7,-54,-44.1,-34.4],[-88.1,-76.5,-64.3,-52.7],
    [-125.1,-110.6,-96,-81.1],[-184.5,-165.8,-147.6,-129],[-286,-262,-238.6,-215.2],-460],
    [34,[-165.9,-134.7,-104,-88.9],[-386,-343.3,-302.1,-260.8],-565],
    [37,[-251.8,-198,-162.1,-153.1],[-356.1,-299,-240.8,-187.8],[-440.8,-381,-320.9,-260.9],
    [-508,-450,-388.2,-326],[-569,-509,-445.6,-381.2],[-622,-557,-494.2,-428.9],
    [-668,-602,-535,-469.8],-506,-535.4,-560,-590,-620,-680]]
];
function exitOffset(index, active, frame, fraction, drift) {
  const track = exits[active][index];
  if (!track || frame < track[0]) {
    if (index < active) return drift;
    return sample(right[active], Math.max(1, frame - right[active][0] + 1));
  }
  const offsets = sample(track, frame - track[0] + 1);
  if (typeof offsets === 'number') {
    // As the final bracket leaves the frame, the remaining glyphs
    // continue outwards. Keep them separated right up to the crop.
    const tail = index < active ? fraction - 1 : fraction;
    return offsets + tail * 188;
  }
  const u = fraction * 3, i = Math.min(2, Math.floor(u));
  return mix(offsets[i], offsets[i + 1], u - i);
}

// Use the measured HD → IN separation relative to HD's moving centre.
// Mirror the glyph order as well as the direction on the left. Each
// additional neighbour needs room for the preceding label to open up.
function rowExit(frame, progress, drift) {
  const track = exits[1][2];
  const lastFrame = track[0] + track.length - 2;
  const speed = track.at(-1) - track.at(-2);
  const travel = Math.max(0, frame - lastFrame) * speed - (480 - starts[1]) * progress;
  const offset = fraction => exitOffset(2, 1, frame, fraction, 0);
  const width = offset(1) - offset(0);
  return (delta, fraction) => {
    const distance = travel + offset(delta < 0 ? 1 - fraction : fraction)
      + (Math.abs(delta) - 1) * width;
    return drift + Math.sign(delta) * distance;
  };
}

const cache = new Map();
const make = (width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};
// The light falls off much more slowly than the ink. Cache the sharp
// stroke and halo separately so the press can dim each independently.
const size = 176, half = size / 2;
let ink;
// Sliding box filter with transposed output. Two sweeps blur both axes.
// Keep the halo in floating point to avoid losing faint pixels to repeated
// 8-bit quantization, or clipping it at drawImage's source bounds.
const source = new Float32Array(size * size), temp = source.slice(), beam = source.slice();
function sweep(input, output, radius) {
  const width = 2 * radius + 1;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    let sum = 0;
    for (let i = 0; i < radius; i++) sum += input[row + i];
    for (let x = 0; x < size; x++) {
      if (x + radius < size) sum += input[row + x + radius];
      if (x > radius) sum -= input[row + x - radius - 1];
      output[x * size + y] = sum / width;
    }
  }
}
function blur(rx, ry = rx) {
  sweep(source, temp, rx);
  sweep(temp, source, ry);
}
function tintMask(canvas,color){
  if(!color)return;
  const ctx=canvas.getContext('2d');
  ctx.save();
  ctx.globalCompositeOperation='source-in';
  ctx.fillStyle=createCanvasColorStyle(ctx,color,{x:0,y:0,width:canvas.width,height:canvas.height});
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.restore();
}
function glyph(char,style) {
  ink ??= make(192,192).getContext('2d');
  const key=style.key+char;
  if(cache.has(key))return cache.get(key);
  if(cache.size>=512)cache.delete(cache.keys().next().value);
  const bracket = char === '<' || char === '>';
  ink.clearRect(0, 0, 192, 192);
  ink.save();
  ink.font=style.font;
  const bounds = ink.measureText(char);
  const mid = (bounds.actualBoundingBoxRight - bounds.actualBoundingBoxLeft) / 2;
  // The reference has shorter capitals but taller, wider angle brackets.
  // Scale about the mask centre so the baseline offset follows the ink.
  const heightRatio = bracket ? 1.10 : .96;
  ink.translate(96, 96 + 4 * 10.4 * heightRatio);
  ink.scale(bracket ? 1.32 : 1.04, (bracket ? 1.11 : 1) * heightRatio);
  ink.fillStyle = ink.strokeStyle = '#fff';
  ink.lineJoin = 'round';
  ink.lineWidth = 5.6+style.stroke*8;
  ink.strokeText(char, -mid, 0);
  ink.fillText(char, -mid, 0);
  ink.restore();
  const pixels = ink.getImageData(0, 0, 192, 192).data;
  source.fill(0);
  for (let y = 0; y < 192; y++) {
    const row = (half - 24 + (y >> 2)) * size + half - 24;
    for (let x = 0; x < 192; x++) source[row + (x >> 2)] += pixels[(y * 192 + x) * 4 + 3] / 16;
  }
  blur(1);
  const core = make(48, 48), halo = make(size, size);
  const sharp = core.getContext('2d'), soft = halo.getContext('2d');
  const mask = sharp.createImageData(48, 48);
  mask.data.fill(255);
  for (let i = 0; i < 48 * 48; i++) {
    mask.data[i * 4 + 3] = source[(half - 24 + Math.floor(i / 48)) * size + half - 24 + i % 48];
  }
  sharp.putImageData(mask, 0, 0);
  beam.fill(0);
  // The outer bloom spreads farther along the text baseline. Each pass
  // builds on the previous one, leaving the cached stroke mask untouched.
  for (const [rx, ry, amount] of [bracket ? [6, 3, .45] : [4, 3, .30], [10, 9, .54], [21, 17, 2.09]]) {
    blur(rx, ry); blur(rx, ry); blur(rx, ry);
    for (let i = 0; i < source.length; i++) beam[i] += source[i] * amount;
  }
  const light = soft.createImageData(size, size);
  light.data.fill(255);
  for (let i = 0; i < source.length; i++) light.data[i * 4 + 3] = beam[i];
  soft.putImageData(light, 0, 0);
  const entry = {core, halo, width: bounds.width / 4};
  tintMask(core,style.text);
  tintMask(halo,style.glow);
  cache.set(key,entry);
  return entry;
}
const metrics = {
  EZ: [-31.5, -10, 10.5, 31.5],
  HD: [-34, -11.9, 12, 34],
  IN: [-27, -12.3, 4.4, 27],
  AT: [-31, -9.9, 10.2, 31]
};
// Diffuse illumination across the glass remains after the letters separate.
let field;
function blackField(){
  if(field)return field;
  field=make(960,720);
  const background=field.getContext('2d');
  const falloff=background.createRadialGradient(480,360,0,480,360,470);
  for(const [offset,color] of [[0,'#050505'],[.4,'#040404'],[.6,'#030303'],[.75,'#020202'],[1,'#000000']]){
    falloff.addColorStop(offset,color);
  }
  background.fillStyle=falloff;
  background.fillRect(0,0,960,720);
  return field;
}
let focusLayer;
function drawBlackLevel(ctx, c, opacity = 1) {
  if (c.sceneBackground || c.bgColor !== '#010101') return;
  ctx.save();
  ctx.globalAlpha = clamp((c.vignette ?? 100) / 100) * opacity;
  ctx.drawImage(blackField(), 0, 0);
  ctx.restore();
}
function layout(option,count,c) {
  const {label,leftText='<'+label,rightText='>'}=option;
  const fonts=c.fonts??{}, theme=c.theme??{};
  const standard=(!fonts.textFamily||fonts.textFamily==='Saira') && (c.labelWeight??400)===400;
  const style={
    font:standard?'300 128px ReferenceSaira, Saira, "Microsoft YaHei", sans-serif'
      :(c.labelWeight??400)+' 128px '+JSON.stringify(fonts.textFamily||'Saira')+', sans-serif',
    stroke:fonts.textStroke??0,
    text:theme.textColor==='#e0e0e0'?null:theme.textColor,
    glow:hasCustomGlow(theme.glowColor)?theme.glowColor:null
  };
  style.key=JSON.stringify(style);
  const letters=Array.from(leftText+rightText,char=>glyph(char,style));
  const spacing=fonts.textLetterSpacing??0;
  if(standard && !spacing && leftText==='<'+label && rightText==='>' && Object.hasOwn(metrics,label)){
    const scale = Math.min(1, (720 / Math.max(1, count - 1) - 8) / 90);
    return {letters, offsets: metrics[label].map(x => x * scale), scale};
  }
  let cursor = 0;
  const centers = letters.map(letter => {
    const start = cursor;
    cursor += Math.max(1,letter.width + 3 + spacing);
    return (start + cursor) / 2;
  });
  const scale = Math.min(1, Math.min(122, 720 / Math.max(1, count - 1) - 8) / Math.max(1,cursor));
  return {letters, offsets: centers.map(x => (x - cursor / 2) * scale), scale};
}
// One motion sample and one layout per label, shared by all the panes in a frame.
export function prepareSelection(time, options, c, idle=false, stamps=null) {
  const sourceFrame = idle ? 0 : Math.max(0, Math.floor(time * 30 + 1e-6));
  // The recorded motion has two phases. Fit both before the first
  // flash, leaving the press and the F074 transition on their cues.
  const d=c.studio;
  const expand = c.expandTime ?? 15, gather = Math.min(72-expand,c.gatherTime ?? 43);
  const split = 73 - expand, start = split - gather;
  let frame = sourceFrame < start ? Math.floor(15 * sourceFrame / start)
    : sourceFrame < split ? 15 + Math.round(43 * (sourceFrame - start) / gather)
    : 58 + Math.round(15 * (sourceFrame - split) / expand);
  if(d && sourceFrame>=split && (d.easingCurve!=='sigmoid'||d.sigmoidSteepness!==13)){
    const t=clamp((sourceFrame-split)/expand);
    const power=d.easingCurve==='quadratic'?2:Math.max(.1,d.easingPower);
    const sigmoid=x=>1/(1+Math.exp(-d.sigmoidSteepness*(x-.5)));
    const eased=d.easingCurve==='sigmoid' ? (sigmoid(t)-sigmoid(0))/(sigmoid(1)-sigmoid(0)||1)
      : t<.5 ? (2*t)**power/2 : 1-(2-2*t)**power/2;
    frame=58+Math.round(eased*15);
  }
  const count = options.length;
  const entrance=c.entrance;
  const spreadFactor=entrance?.spread ?? 1;
  const xs = positions(count).map(x => 480 + (x - 480) * (c.introGap ?? 100) / 100*spreadFactor);
  const layouts = new Map();
  const press=entrance ? 1-entrance.selectedOpacity :
    clamp(Math.min(sourceFrame,12-sourceFrame)/3)*(c.pressDepth??100)/100;
  const shared=frame<=15 && !press;
  if(shared)stamps=null; // The identical row is drawn only once.
  return {
    frame,shared,
    draw(output,selected){
      const active=Math.max(0,options.findIndex(o=>o.id===selected));
      drawSelection(output,options,c,{active,layouts,xs,press,frame,stamps});
    }
  };
}
function drawSelection(output,options,c,{active,layouts,xs,press,frame,stamps}) {
  const count=options.length, d=c.studio, entrance=c.entrance;
  const progress = active === 3 && count === 4
    ? sample(early, frame - 15) / 205
    : sample(center, frame - 15) / 204.5;
  const drift = (480 - xs[active]) * progress;
  const exit = count === 4
    ? (delta, fraction) => exitOffset(active + delta, active, frame, fraction, drift)
    : rowExit(frame, progress, drift);
  const spread = sample(open, frame - 58);
  const zoom=(c.introSize??100)/100*(entrance?.scale??1)*(c.labelSize??32)/32;
  const haloY = .88 * zoom * (c.haloHeight ?? 100) / 100 * (d ? Math.max(.2,d.labelGlowRadius/28) : 1);
  const glow=d ? c.labelGlow : c.glow/60;
  const lightAt=x=>clamp((1-.97*((x-480)/480)**2)*(d?d.labelBrightness/224:1));
  const blur=(entrance?.blur ?? 0)*4/3;
  const defocus=blur>0 && 'filter' in output;
  if(defocus)focusLayer??=make(960,720);
  const ctx=defocus ? focusLayer.getContext('2d') : output;
  if(defocus)ctx.clearRect(0,0,960,720);
  drawBlackLevel(output, c);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if(c.sceneBackground)ctx.globalCompositeOperation='source-over';
  options.forEach((option, index) => {
    const chosen = index === active;
    if (!chosen && frame >= 50) return;
    if(!layouts.has(option)){
      const item=layout(option,count,c);
      item.splitIndex=Array.from(option.leftText??'<'+option.label).length;
      layouts.set(option,item);
    }
    const item=layouts.get(option);
    const {letters, offsets, scale: fit, splitIndex} = item;
    const scale = fit * zoom;
    const dim = chosen ? press : 0;
    const opacity=entrance ? entrance.alpha*(1-dim) : 1;
    // Separated letters lose their neighbours' glow. Compensate as
    // tracking grows, without brightening whole words in transit.
    const delta = index - active;
    const tracking = chosen ? 0 : exit(delta, 1) - exit(delta, 0);
    const spacing = clamp(tracking / 130);
    // In a dense grid rowExit gives every neighbour on the same side the
    // same letter spacing. Rasterize that small word once per direction,
    // sampling the vignette at its centre. Keep the selected word, custom
    // effects and widely separated letters on the per-glyph path.
    const stamp=stamps && !chosen && count>=8 && !c.sceneBackground && zoom===1 &&
      haloY<=1 && glow<=1 && tracking<=48 && d.exitLetterSpread===30 && d.exitExpandDuration===.4;
    // A word is at most 122px wide plus 48px of tracking. Leave
    // half a halo at either end, including for the first and last glyph.
    const origin=stamp ? xs[index]+exit(delta,0)+tracking/2 : 0;
    if(stamp && (origin < -size || origin > 960+size))return;
    const side=tracking && delta<0 ? 1 : 0;
    if(!stamp || !item.stamps?.[side]){
      let ink=ctx;
      if(stamp){
        const canvas=stamps[2*index+side]??=make(2*size,size);
        item.stamps??=[];
        item.stamps[side]=canvas;
        ink=canvas.getContext('2d');
        ink.clearRect(0,0,2*size,size);
        ink.globalCompositeOperation='lighter';
      }
      letters.forEach(({core, halo}, j) => {
        const fraction = letters.length===1 ? .5 : j/(letters.length-1);
        const isolation = chosen && j>=splitIndex ? clamp(spread / 60) : spacing;
        let shift = chosen ? drift + (j>=splitIndex ? spread : -spread)
          : exit(delta, fraction);
        if(!chosen && d){
          const u=clamp((frame-24)/Math.max(1,d.exitExpandDuration*30));
          shift+=(fraction-.5)*(d.exitLetterSpread*u-30*clamp((frame-24)/12))*3;
        }
        const x = xs[index] + shift + offsets[j] * zoom + (stamp?size-origin:0);
        if (!stamp && (x < -half || x > 960 + half)) return;
        const light = stamp ? 1 : lightAt(x), y=stamp ? half : 364;
        ink.globalAlpha = light * (.34 + .42 * Math.max(0, 1 - glow) + isolation * .16) * (entrance ? opacity : 1 - dim * .57);
        ink.drawImage(core, x - 24 * scale, y - 24 * zoom, 48 * scale, 48 * zoom);
        if (glow > 0) {
          const alpha = light * (entrance ? opacity : 1 - dim * .96) * glow * (.96 + isolation * .19);
          ink.globalAlpha = clamp(alpha);
          ink.drawImage(halo, x - half * scale, y - half * haloY, size * scale, size * haloY);
          if (alpha > 1) {
            ink.globalAlpha = clamp(alpha - 1);
            ink.drawImage(halo, x - half * scale, y - half * haloY, size * scale, size * haloY);
          }
        }
      });
    }
    if(stamp){
      ctx.globalAlpha=lightAt(origin);
      ctx.drawImage(item.stamps[side],origin-size,364-half);
    }
  });
  ctx.restore();
  if(defocus){
    output.save();
    output.globalCompositeOperation=c.sceneBackground?'source-over':'lighter';
    output.filter='blur('+blur*Math.min(1,output.getTransform().a)+'px)';
    output.drawImage(focusLayer,0,0);
    output.restore();
  }
  output.save();
  output.globalCompositeOperation=c.sceneBackground?'source-atop':'source-over';
  output.fillStyle = '#000';
  output.globalAlpha = clamp((c.scan ?? c.grain ?? 25) / 25 * .05);
  for (let y = 323; y < 405; y += Math.max(1,c.scanSpacing??2)) output.fillRect(0, y, 960, 1);
  output.restore();
}

function selection(output, time, options, selected, c, idle) {
  prepareSelection(time,options,c,idle).draw(output,selected);
}

export { selection, positions, drawBlackLevel, layout };
