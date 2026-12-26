import {PreviewShutter} from './preview-shutter.js';
import {presetFamily} from './signal-settings.js';
import {hasCustomGlow,solidChannels} from './themes.js';
import * as motion from './motion-data.js';
import {MAX_CHARS, displayText, magnitude, alphabet, symbolAt} from './reel-symbols.js';
import {drawBlackLevel} from './selection.js';
import {tailTexture} from './reference-effects.js';
/* Canvas adaptation of Lylighte/signal-replica (dist/engine.js, f0fc7cb).
 * Copyright (c) 2026 Lylighte. MIT, see ../LICENSE.
 * All distances below refer to the 960 × 720 capture, times to its 30 Hz clock.
 */
const W = 960, H = 720;
const clamp = (n, min=0, max=1) => Math.max(min, Math.min(max,n));
const lerp = (a,b,p) => a+(b-a)*p;
function smooth(t) { t=clamp(t); return t*t*(3-2*t); }
function makeCanvas(w,h) {
  const canvas = document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  return canvas;
}
// Cubic Hermite with monotonic slopes. Zero tangents at a hold or reversal
// stop the roll without oscillating past its measured resting position.
function track(points, f, index=1) {
  const last=points.length-1;
  if(f<=points[0][0])return points[0][index];
  if(f>=points[last][0])return points[last][index];
  let i=0;
  while(f>points[i+1][0])i++;
  const slope=j=>(points[j+1][index]-points[j][index])/(points[j+1][0]-points[j][0]);
  const tangent=j=>{
    if(j===0)return slope(0);
    if(j===last)return slope(last-1);
    const a=slope(j-1),b=slope(j);
    return a*b>0 ? 2*a*b/(a+b) : 0;
  };
  const dt=points[i+1][0]-points[i][0], t=(f-points[i][0])/dt;
  return lerp(points[i][index],points[i+1][index],smooth(t))+
    dt*t*(1-t)*((1-t)*tangent(i)-t*tangent(i+1));
}

// Separate roll-in for the two reels. The outgoing 0 and 7 in AT, for
// example, still touch the top edge well after the main 1 and 8 appear.
// frame, tens Y, units Y, scale, tens X, units X, pitch
const ENTRY = [
  [74,492,699,.59,372,548,312], [75,512,744,.73,359,568,384],
  [77,505,737,.90,342,595,467], [79,490,677,.969,334,607,503],
  [82,452,596,1,329,616,519], [85,424,524,1,329,616,522],
  [90,393,447,1,329,616,522], [95,375,402,1,329,616,522],
  [98,369,386,1,329,616,522], [101,364,375,1,329,616,522],
  [105,361,367,1,329,616,522], [110,359,363,1,329,616,522],
  [115,359,362,1,329,616,522], [118,359,362,1,329,616,522],
  [119,354,356,1,329,616,522], [133,358,356,1,329,616,522],
  [153,362,356,1,329,616,522], [161,362,356,1,329,616,522],
  [164,361,355,1,329,616,522]
];
const LABEL_SPREAD = [[73,242],[74,166],[75,103],[76,68],[77,47],[78,31],[79,19],[80,10],[81,4],[82,1],[85,0]];
const LABEL_EXIT = [[195,0],[210,.6],[225,3],[240,9],[255,19],[270,34],
  [280,50],[290,71],[300,102],[305,123],[310,150],[315,183],[321,236]];
function labelExit(f,c){
  const frame=(f-(c.labelExit??195))/(c.exitDuration??1)+195;
  const distance=track(LABEL_EXIT,frame);
  return {frame,left:distance*(c.exitLeft??1),right:distance*(c.exitRight??1)};
}
const INK_WIDTH = [280,157,251,249,294,254,279,252,290,279];
const INK_HEIGHT = [299,293,299,299,292,299,299,294,299,299];
const DIGIT_HEIGHT = Math.max(...INK_HEIGHT);
const DIGIT_WIDTH = Math.max(...INK_WIDTH);


// Peak light at increasing radii from the optical centre, measured
// between the negative flashes. Only attenuates light from moving ink.
const RADII = [0,100,200,300,400,450,500,550,575,600];
const APERTURE = [
  [350,211,203,177,139, 94, 70, 45, 20,  9,  0],
  [370,211,201,181,147,100, 80, 56, 29, 14,  1],
  [380,211,204,187,155,110, 84, 56, 28, 14,  2],
  [399,213,212,198,170,123, 91, 63, 35, 20,  7],
  [415,215,215,210,192,150,117, 84, 46, 27, 12],
  [420,216,215,214,200,163,133, 95, 54, 33, 16],
  [428,217,217,216,214,187,161,128, 78, 52, 27],
  [434,216,216,216,216,211,196,162,106, 69, 34],
  [436,216,216,216,216,215,207,181,122, 82, 43],
  [440,217,217,217,217,216,212,198,149,105, 60],
  [446,217,217,217,217,217,217,213,173,124, 76],
  [451,217,217,217,217,217,217,213,186,145, 88],
  [452,205,205,205,205,205,205,202,183,141, 90],
  [454,205,205,205,205,205,205,202,186,147, 94]
];

// Exposure while the five reels accelerate into the final white field.
// The two fastest reels lose contrast before the columns entering from
// the left. Relative light, ordered from units to the leftmost place.
const REEL_LIGHT = [
  [302,1,1,1,1,1],
  [320,.96,1,1.09,1,1],
  [338,.86,.76,1.15,1,1],
  [346,.82,.74,1.1,1.21,1.04],
  [353,.80,.79,1.06,1.47,1.34],
  [364,.78,.77,.85,1.36,1.34],
  [376,.90,.93,.85,1.02,1.45],
  [383,.89,.93,.92,.91,1.32],
  [392,.96,.97,.97,.98,1.04],[400,.98,.98,.98,.99,1],[414,1,1,1,1,1]
];

// The scan expands about the screen centre. Start above Nyquist (384
// cycles in 720 rows) and cross it around F304 to keep the beat in phase.
// Frame, cycles across 720 rows, relative modulation of the lit reels.
const SCAN_SWEEP = [
  [74,384,.004],[84,384,.006],[95,384,.013],[110,384,.020],
  [120,384,.023],[138,384,.023],[150,384,.013],[162,384,.010],
  [175,384,.009],[190,384,.009],[200,384,.006],[210,383.7,.006],
  [220,382.9,.005],[230,381.7,.006],[240,380,.005],[250,378.1,.005],
  [260,375.75,.006],[270,372.95,.008],[280,369.7,.009],[290,366,.010],
  [300,361.9,.016],[310,357.5,.014],[320,352.85,.012],[330,348.2,.012],
  [340,343.6,.011],
  [350,339.25,.011],[360,335.30,.013],[370,331.74,.017],
  [380,328.64,.019],[390,325.94,.022],[399,323.89,.026],
  [408,322.24,.031],[416,320.96,.032],[425,319.76,.034],
  [435,318.70,.039],[440,318.27,.042],[446,317.87,.039],[454,317.45,.042]
];

// Optical corrections at the large title size. These outlines preserve
// the square counters and diagonal cuts measured on the supplied type.
const contours={
  1:[[0,45],[91,0],[157,0],[157,293],[59,293],[59,94],[0,119]],
  4:[[119,0],[224,0],[102,169],[164,169],[193,110],[254,110],[254,169],[294,169],
     [294,236],[254,236],[254,292],[159,292],[159,236],[0,236],[0,176]],
  // IN F120–150: the flat foot ends 139 px below the reel centre
  // after the 294 → 299 height normalization. Keep the top bar fixed.
  7:[[0,0],[252,0],[252,64],[138.7,283.7],[30.65,283.7],[150,69],[0,69]]
};
function drawNumeral(m,value,w,h){
  m.save();
  // The 1 and 4 share the reel box but stop short of its top and
  // bottom. Keep the optical inset in the outline, not the motion path.
  const natural=value==='1'||value==='4';
  const height=natural ? INK_HEIGHT[+value] : h;
  m.translate(-w/2,-height/2);
  m.scale(1,height/INK_HEIGHT[+value]);
  m.beginPath();
  function rounded(cx,cy,rx,ry,k) {
    m.moveTo(cx,cy-ry);
    m.bezierCurveTo(cx+rx*k,cy-ry,cx+rx,cy-ry*k,cx+rx,cy);
    m.bezierCurveTo(cx+rx,cy+ry*k,cx+rx*k,cy+ry,cx,cy+ry);
    m.bezierCurveTo(cx-rx*k,cy+ry,cx-rx,cy+ry*k,cx-rx,cy);
    m.bezierCurveTo(cx-rx,cy-ry*k,cx-rx*k,cy-ry,cx,cy-ry);
  }
  if(value==='0'){
    rounded(140,150.5,140,149.5,.90);
    rounded(140,150.5,42,80.5,.95);
  }else if(value==='8'){
    m.moveTo(145,0);
    m.bezierCurveTo(254,0,288,20,288,78);
    m.bezierCurveTo(288,119,272,139,230,147);
    m.bezierCurveTo(278,156,290,177,290,220);
    m.bezierCurveTo(290,278,251,299,145,299);
    m.bezierCurveTo(39,299,0,278,0,220);
    m.bezierCurveTo(0,177,12,156,60,147);
    m.bezierCurveTo(18,139,2,119,2,78);
    m.bezierCurveTo(2,20,36,0,145,0);
    rounded(145,92.5,46,27.5,.86);
    rounded(145,206,49.5,28.5,.86);
  }else{
    const points=contours[value];
    m.moveTo(...points[0]);
    for(const point of points.slice(1))m.lineTo(...point);
    m.closePath();
  }
  m.fill('evenodd');m.restore();
}

function entry(f,count,design) {
  // Rejoin the recorded F118→119 kick on the film clock. A single
  // glyph follows the returning left reel; inner places interpolate.
  const rejoin=smooth((f-110)/8);
  const leftY=track(ENTRY,f,1), rightY=track(ENTRY,f,2);
  // At F164 the rightmost reel uses the units clock, all others the tens clock.
  const handoff=smooth((f-153)/11);
  return Array.from({length:count},(_,place) => {
    const u=place/Math.max(1,count-1);
    const delay=(count-1-place)*(design?.settleStagger??0)*30;
    const sampleFrame=f-delay*smooth((f-74)/24);
    const settled=smooth((sampleFrame-98)/Math.max(1,(design?.settleWindow??.1)*120));
    const arrival=lerp(track(ENTRY,sampleFrame,2),track(ENTRY,sampleFrame,1),u);
    const aligned=lerp(arrival,360,settled);
    const holdY=lerp(rightY,leftY,count===1?1:u);
    const returnY=lerp(holdY,place===0?rightY:leftY,handoff);
    return {
      x:lerp(track(ENTRY,f,5),track(ENTRY,f,4),u),
      y:lerp(aligned,returnY,rejoin),
      widthScale:track(ENTRY,f,3), heightScale:track(ENTRY,f,3),
      pitch:track(ENTRY,f,6), alpha:1, offset:0,
      blur:track([[74,28],[77,20],[82,12],[89,6],[95,2],[102,0]],f)*lerp(1,.55,u)
    };
  });
}

// Cached, separable shutter. Integral columns let fast reels average all
// intermediate Y positions, including offscreen samples, without banding.
function integral(sprite) {
  if(sprite.sum)return sprite.sum;
  const {canvas}=sprite, w=sprite.w/2, h=sprite.h/2;
  const small=makeCanvas(w,h).getContext('2d',{willReadFrequently:true});
  small.drawImage(canvas,0,0,w,h);
  const data=small.getImageData(0,0,w,h).data, sum=new Uint32Array(w*(h+1));
  for(let i=0;i<w*h;i++)sum[i+w]=sum[i]+data[i*4+3];
  sprite.sum=sum;
  return sum;
}
function shutterCurve(f,trail){
  const spread=smooth((f-332)/52)*clamp(trail/70);
  const diffusion=smooth((f-345)/21)*(1-smooth((f-377)/20));
  const radius=7+Math.round(6*smooth((f-408)/30)+9*diffusion);
  // The luminous trails grow brighter than a linear shutter average.
  const strength=track([[210,0],[240,.18],[265,.56],[291,1.04],[307,.99],
    [333,.81],[352,.65],[368,.2],[380,0]],f);
  // Limit the lift in the faint ends of moving strokes. Once several
  // rows overlap the long-exposure mask takes over.
  const contrast=.50*smooth((f-219)/60)*(1-smooth((f-293)/37))*clamp(trail/70);
  const depth=track([[310,0],[330,.1],[348,.31],[365,.22],[383,.085],
      [399,.055],[415,0],[420,0],[428,.09],[434,.17],[440,.07],[454,.04]],f)*clamp(trail/70);
  return {spread,radius,strength,contrast,depth};
}
class SignalRenderer {
  constructor(canvas,ratio=1) {
    this.ratio=ratio;
    this.ctx=canvas.getContext('2d');
    this.ctx.setTransform(ratio,0,0,ratio,0,0);
    this.frame=makeCanvas(W*ratio,H*ratio);
    this.work=this.frame.getContext('2d');
    this.work.scale(ratio,ratio);
    this.shutter=makeCanvas(W/2,H/2);
    this.blurCtx=this.shutter.getContext('2d');
    this.pixels=this.blurCtx.createImageData(W/2,H/2);
    this.density=new Float32Array(W*H/4);
    this.rowSum=new Float32Array(W/2+1);
    this.glyphs=new Map();
    this.labels=new Map();
    this.grainLayer=makeCanvas(W,H);
    this.sweep=makeCanvas(1,H);
    this.sweepPixels=this.sweep.getContext('2d').createImageData(1,H);
  }
  // Grid playback can draw panels at the size at which they are used.
  // Keep the full mask cache so pausing does not rebuild every glyph.
  resize(ratio){
    this.ratio=ratio;
    for(const ctx of [this.ctx,this.work]){
      ctx.canvas.width=W*ratio;
      ctx.canvas.height=H*ratio;
      ctx.scale(ratio,ratio);
    }
    this.lighting=null;
  }
  releaseGlyph(sprite){
    if(sprite.sum)this.previewShutter?.release(sprite.sum);
    if(sprite.halo?.sum)this.previewShutter?.release(sprite.halo.sum);
  }
  setDesign(c) {
    const glowRadius=c.glowRadius??17;
    this.separateGlow=!c.sharedGlow && hasCustomGlow(c.theme?.glowColor);
    // A keyframed label must not invalidate the far more expensive reel masks.
    const fonts=c.fonts??{};
    const numberKey=JSON.stringify([this.separateGlow,!!c.studio,c.fontStyle,c.numberWeight,
      fonts.numberFamily,fonts.numberStroke,fonts.numberLetterSpacing,c.glow,glowRadius,
      c.studio?.scanStrength,c.studio?.scanSpacing]);
    const labelKey=JSON.stringify([this.separateGlow,!!c.studio,c.labelWeight,fonts.textFamily,
      fonts.textStroke,fonts.textLetterSpacing,c.studio?c.labelGlow:c.glow,c.labelRadius]);
    if(numberKey!==this.numberKey){
      for(const sprite of this.glyphs.values())this.releaseGlyph(sprite);
      this.glyphs.clear();
    }
    if(labelKey!==this.labelKey)this.labels.clear();
    this.numberKey=numberKey;this.labelKey=labelKey;
    this.type=c;this.glowRadius=glowRadius;this.glow=c.glow;this.fontStyle=c.fontStyle;
    this.spacing=c.scanSpacing??2;
    if(this.grain!==c.grain) {
      this.grain=c.grain;
      const grain=this.grainLayer.getContext('2d');
      const noise=grain.createImageData(W,H);
      let seed=514;
      for(let i=3;i<noise.data.length;i+=4) {
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        noise.data[i]=(seed>>>24)*this.grain/1275;
      }
      grain.putImageData(noise,0,0);
    }
  }
  sweepMask(f,depth,phaseOverride) {
    const phase=phaseOverride ?? (f<350 ? lerp(-2.53,-2.73,smooth((f-185)/165)) :
      lerp(-2.73,-2.85,smooth((f-350)/100)));
    const rate=2*Math.PI*track(SCAN_SWEEP,f)/H*2/this.spacing;
    if(this.sweepRate!==rate || this.sweepPhase!==phase || this.sweepDepth!==depth){
      const pixels=this.sweepPixels;
      for(let y=0;y<H;y++){
        pixels.data[4*y+3]=255*depth*(1-Math.cos((y-H/2)*rate+phase));
      }
      this.sweep.getContext('2d').putImageData(pixels,0,0);
      this.sweepRate=rate;this.sweepPhase=phase;this.sweepDepth=depth;
    }
    return this.sweep;
  }
  drawSweep(f,depth,phaseOverride){
    this.ctx.drawImage(this.sweepMask(f,depth,phaseOverride),0,0,W,H);
  }
  glyph(value,label=false) {
    const pool=label?this.labels:this.glyphs;
    if(pool.has(value))return pool.get(value);
    // A single grid may roll all 62 symbols plus a stationary minus.
    // Keep that entire working set. Labels have a separate bounded cache.
    if(pool.size>=(label?64:63)){
      const oldest=pool.keys().next().value;
      this.releaseGlyph(pool.get(oldest));
      pool.delete(oldest);
    }
    const c=this.type, fonts=c.fonts??{};
    const family=label ? fonts.textFamily||'Saira' : fonts.numberFamily||presetFamily(this.fontStyle);
    const weight=label?c.labelWeight??400:c.numberWeight??900;
    const original=family==='Saira' && weight===(label?400:900);
    const face=original && c.studio?'ReferenceSaira':family;
    const cssWeight=original?(label?300:800):weight;
    const stroke=label?fonts.textStroke:fonts.numberStroke;
    const font=cssWeight+(label?' 32px ':' 428px ')+JSON.stringify(face)+', "Microsoft YaHei", sans-serif';
    const probe=this.work; probe.font=font;probe.textAlign='center';probe.textBaseline='alphabetic';
    const b=probe.measureText(value), bw=Math.max(1,b.actualBoundingBoxLeft+b.actualBoundingBoxRight);
    const bh=Math.max(1,b.actualBoundingBoxAscent+b.actualBoundingBoxDescent);
    const digit=!label && original && !stroke && /^\d$/.test(value);
    const stretch=label?Math.min(1.12,176/bw):Math.min(1.15,608/bw,300/bh);
    const minus=!label && value==='−';
    const inkW=minus?144:digit?INK_WIDTH[+value]:bw*stretch;
    const inkH=minus?52:digit?DIGIT_HEIGHT:label?bh:bh*Math.min(1,stretch);
    const pad=label?Math.max(42,(c.labelRadius??14)*3):Math.max(58,this.glowRadius*3), w=2*Math.ceil(inkW/2+pad),h=2*Math.ceil(inkH/2+pad);
    const ratio=Math.max(1,this.ratio??1);
    const mask=makeCanvas(Math.ceil(w*ratio),Math.ceil(h*ratio)), m=mask.getContext('2d');
    if(ratio!==1)m.scale(ratio,ratio);
    m.font=font;
    if('letterSpacing' in m)m.letterSpacing=(label?fonts.textLetterSpacing??0:fonts.numberLetterSpacing??0)+'px';
    m.textAlign='center';m.textBaseline='alphabetic';
    m.translate(w/2,h/2);
    m.fillStyle=m.strokeStyle='#fff';
    if(minus){
      m.fillRect(-inkW/2,-inkH/2,inkW,inkH);
    }else if(digit && '01478'.includes(value)){
      drawNumeral(m,value,inkW,inkH);
    }else{
      m.scale(inkW/bw,inkH/bh);
      const x=(b.actualBoundingBoxLeft-b.actualBoundingBoxRight)/2, y=(b.actualBoundingBoxAscent-b.actualBoundingBoxDescent)/2;
      if(label||stroke){m.lineWidth=(label ? .95 : 0)+(stroke??0)*2;m.lineJoin='round';m.strokeText(value,x,y);}
      m.fillText(value,x,y);
    }
    const canvas=makeCanvas(mask.width,mask.height),ctx=canvas.getContext('2d');
    const strength=clamp(label && c.studio ? c.labelGlow : this.glow/60,0,4);
    if(strength>0 && (label || this.glowRadius>0)){
      if('filter' in ctx) {
        ctx.globalCompositeOperation=label?'lighter':'source-over';
        for(const [radius,alpha] of (label?[[c.labelRadius??14,1.87],[(c.labelRadius??14)*2/7,.29]]:[[this.glowRadius,1.70]])){
          ctx.filter='blur('+radius*ratio+'px)';
          const amount=alpha*strength;
          for(let i=0;i<amount && i<8;i++){
            ctx.globalAlpha=Math.min(1,amount-i);
            ctx.drawImage(mask,0,0);
          }
        }
        ctx.filter='none';ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
      } else {
        ctx.shadowColor='rgba(255,255,255,'+Math.min(1,strength)+')';
        ctx.shadowBlur=label?20:this.glowRadius*32/17;ctx.drawImage(mask,0,0);ctx.shadowBlur=0;
      }
    }
    // Only separate the glow when explicitly recoloured. The reference
    // preset keeps its original single-mask exposure, including on fast reels.
    const halo=this.separateGlow?{canvas,w,h,inkW,inkH}:null;
    const ink=halo?makeCanvas(mask.width,mask.height):canvas;
    const sharp=ink.getContext('2d');
    sharp.filter='blur('+((label ? .68 : .65)*ratio)+'px)';
    sharp.drawImage(mask,0,0);
    if(!label && c.studio?.scanStrength>0){
      sharp.save();sharp.scale(ratio,ratio);sharp.globalCompositeOperation='destination-out';
      sharp.globalAlpha=clamp(c.studio.scanStrength);
      for(let y=0;y<h;y+=Math.max(1,c.studio.scanSpacing))sharp.fillRect(0,y,w,1);
      sharp.restore();
    }
    const sprite={canvas:ink,w,h,inkW,inkH,halo};
    pool.set(value,sprite);
    return sprite;
  }
  sprite(value,label=false){
    const glyph=this.glyph(value,label);
    return this.haloPass?glyph.halo:glyph;
  }
  smear(sprite,x,y,sx,sy,blur,alpha) {
    const w=sprite.w/2,h=sprite.h/2, sum=integral(sprite);
    const left=x/2-w*sx/2,top=y/2-h*sy/2;
    const start=Math.max(0,Math.ceil(left)), end=Math.min(W/2,Math.floor(left+w*sx));
    const range=Math.max(1,Math.round(blur/(2*sy))), weight=alpha/range;
    const begin=Math.max(0,Math.floor(top-blur/4)), stop=Math.min(H/2,Math.ceil(top+h*sy+blur/4));
    if(this.useGPU){
      this.previewShutter.smear(sum,w,h,left,top,sx,sy,range,weight,start,begin,end,stop);
      return;
    }
    const density=this.density;
    for(let j=begin;j<stop;j++) {
      const low=Math.round((j+.5-top)/sy-range/2);
      const a=clamp(low,0,h)*w,b=clamp(low+range,0,h)*w;
      const row=j*(W/2);
      for(let i=start;i<end;i++) {
        const col=Math.floor((i+.5-left)/sx);
        density[row+i]+=(sum[b+col]-sum[a+col])*weight;
      }
    }
  }
  developShutter(f,trail) {
    const curve=shutterCurve(f,trail);
    const d=this.density;
    // The wide optical halo also scatters across the reel edges. A small
    // horizontal average softens the gaps without painting over the digits.
    const {spread,radius,strength,contrast}=curve;
    if(spread>0) {
      const width=W/2, sums=this.rowSum;
      for(let row=0;row<d.length;row+=width) {
        for(let x=0;x<width;x++)sums[x+1]=sums[x]+d[row+x];
        for(let x=0;x<width;x++) {
          const a=Math.max(0,x-radius), b=Math.min(width,x+radius+1);
          d[row+x]=lerp(d[row+x],(sums[b]-sums[a])/(b-a),spread);
        }
      }
    }
    for(let i=0;i<d.length;i++){
      const energy=d[i]/255;
      // Roll off highlights gradually so neighbouring reels still vary
      // as wider and narrower glyphs pass through the shutter.
      const p=energy<.86 ? energy :
        lerp(Math.min(1,energy),1-.14*Math.exp((.86-energy)/.14),spread);
      d[i]=255*p*(1+strength*(1-p)*(1.24-p))*(1-contrast*Math.max(0,1-2*p)**2);
    }
    return curve;
  }
  flushShutter(f,trail,seams) {
    if(this.useGPU){
      const curve=shutterCurve(f,trail);
      const visible=seams?.filter(({outer,place})=>f>420 ? outer : place<=2);
      this.previewShutter.expose(curve,visible);
      if(!this.batchColumns)this.previewShutter.draw(this.work,W,H);
      return;
    }
    const curve=this.developShutter(f,trail);
    const data=this.pixels.data,d=this.density;
    // Adjacent reels have a dark boundary before the exposure fills
    // the panel. As it saturates only the two outside seams remain.
    if(seams){
      const {depth}=curve;
      for(const {x,outer,place} of seams){
        if(f>420 ? !outer : place>2)continue;
        const left=Math.max(0,Math.floor(x/2)-16),right=Math.min(W/2,Math.ceil(x/2)+16);
        for(let col=left;col<right;col++){
          const loss=depth*smooth(1-Math.abs(col*2+1-x)/32);
          for(let i=col,y=1;i<d.length;i+=W/2,y+=2){
            const edge=(y-H/2)/(H/2);
            d[i]*=1-loss*(1+.55*edge**4);
          }
        }
      }
    }
    for(let i=0;i<d.length;i++)data[4*i+3]=d[i];
    this.blurCtx.putImageData(this.pixels,0,0);
    this.work.drawImage(this.shutter,0,0,W,H);
  }
  drawReels(f,c,ctx=this.work) {
    const value=displayText(c.mainText),chars=magnitude(value);
    if(!chars)return;
    const count=chars.length, size=c.numberSize/320, gap=c.numberGap/225;
    const standard=count===2;
    // Grid panels share their clock. The symbol itself is resolved below
    // from the offset, so each title length needs just one trajectory.
    const columns=this.batchColumns?.get(count) ?? (f<164 ? entry(f,count,c.studio) : standard
      ? motion.sample(c.sourcePreset,f,c.rollSpeed,c.studio,c.trail/70)
      : motion.titleColumns(count,f,c.rollSpeed,c.studio,c.trail/70));
    this.batchColumns?.set(count,columns);
    const pitchScale=(c.rowPitch??520)/520;
    const maxColumns=c.finalColumns??5;
    const shift=smooth((f-260)/125*3.7/Math.max(.1,c.studio?.pushDuration??3.7)), single=count===1;
    // Reserve room for the side labels. Use one scale for the entire
    // numeric alphabet, so a narrow 1 stays narrow even while rolling.
    const cell=(count===4 ? 166 : 209)*Math.min(1.08,gap);
    const compact=count>2;
    const width=(c.numberWidth??100)/100;
    const fit=compact ? Math.min(size*width,cell*.98/DIGIT_WIDTH*width) : size*width;
    // Light spreads across the columns during the push. Once the reels
    // reach full speed the long shutter alone fills the gaps.
    const bloom=smooth((f-346)/14)*(1-.80*smooth((f-377)/16))*(1-smooth((f-405)/10))*clamp(c.trail/70);
    const exposure=track([[320,0],[350,.39],[360,.54],[370,.80],[390,.98],[412,1.14],
      [421,1.42],[429,2.1],[440,3.2],[454,3.9]],f);
    let blurred=false;
    ctx.save();
    let bodyScale=1,bodyShift=0,signRight=0;
    if(value.startsWith('-')){
      const exit=labelExit(f,c);
      const span=single ? Math.min(540,DIGIT_WIDTH*fit) :
        standard ? 287*gap+DIGIT_WIDTH*fit*Math.min(1,gap) : count*cell;
      const slot=span/count;
      const scale=Math.min(1,(value.length===4?664:value.length===3?627:540)/(span+slot));
      const entryScale=columns[0].heightScale??1;
      const sign=this.sprite('−');
      const k=slot*.79*scale*entryScale/sign.inkW;
      // Follow the label's displacement rather than racing to its end time.
      // Once the label is gone, carry its last slope into the remaining move.
      const start=480-span*scale*entryScale/2;
      const w=(sign.w??sign.canvas.width)*k,h=(sign.h??sign.canvas.height)*k;
      const tail=Math.max(0,exit.frame-321);
      const travel=.9*(exit.left+tail*(53/6)*(c.exitLeft??1))+.35*tail*tail;
      const x=start-travel;
      const reserved=clamp(1-travel/(start+w/2));
      bodyScale=lerp(1,scale,reserved);
      bodyShift=(slot/2+(standard?7.5*gap:0))*scale*entryScale*reserved;
      signRight=Math.max(0,x+slot*scale*entryScale/2);
      if(reserved>0 && x+w/2>0){
        ctx.save();
        ctx.globalAlpha=smooth((f-74)/7);
        ctx.drawImage(sign.canvas,x-w/2,360-h/2,w,h);
        ctx.restore();
      }
    }
    const sequence=c.rollText ? Array.from(c.rollText) : null;
    const visibleColumns=Math.min(columns.length,Math.max(count,maxColumns));
    const seams=f>310 && visibleColumns>=4 ? [] : null;
    let previousX;
    for(let i=0;i<visibleColumns;i++) {
      const column=columns[i];
      if(!column || column.alpha<=0)continue;
      const char=chars[count-i-1]??alphabet(chars[0])[0];
      const steps=column.offset;
      const stretch=column.stretch??1;
      const sy=stretch*(column.heightScale??1)*size*(compact ? 1.10 : single ? (c.singleScale??1) : 1);
      const pitch=column.pitch*Math.max(1,size)*pitchScale;
      // Scale the fractional row travel with the pitch, so crossing a
      // half-row still hands off to the next glyph without a jump.
      const centerY=360+(column.y-360)*pitchScale*(f<164 ? 1 : Math.max(1,size));
      const finalShift=(5-maxColumns)*229/2 + (i-(maxColumns-1)/2)*((c.finalGap??229)-229);
      const startX=480+((count-1)/2-i)*cell*(column.heightScale??1);
      const endX=480+((maxColumns-1)/2-i)*(c.finalGap??229);
      const x=standard ? column.x+(column.x-480)*(gap-1)*(1-shift)-shift*finalShift :
        lerp(startX,endX,c.studio?shift:0);
      if(seams && previousX!=null)seams.push({
        x:480+((previousX+x)/2-480)*bodyScale+bodyShift,
        outer:i===1 || i===visibleColumns-1,place:i
      });
      previousX=x;
      // Reveal added reels only as the moving sign clears their space.
      const reveal=i>=count && signRight>0
        ? smooth((480+(x-480)*bodyScale+bodyShift-signRight)/Math.max(1,cell*bodyScale)) : 1;
      if(!reveal)continue;
      // Integrate every glyph crossing the shutter. As exposure increases,
      // the visible trail can span several rows of the moving number strip.
      // Additional diffusion lengthens the trail without adding light.
      const travelBlur=column.travel??column.blur*(c.trail/70);
      const blur=travelBlur*stretch*(1+.28*bloom*smooth((travelBlur-320)/490));
      const light=lerp(1,track(REEL_LIGHT,f,Math.min(i,4)+1),smooth(blur/120));
      const gain=light*(1+.52*smooth((travelBlur-120)/520)+exposure*smooth((travelBlur-310)/770));
      const radius=Math.ceil((H/2+pitch/2+220*sy+blur/2)/pitch);
      // Enlarged singles and the taller three- and four-place glyphs can extend past the row pitch
      // at rest. Fade adjacent rows with each reel's travel, including their
      // glow. Use unwrapped travel so later revolutions never pulse.
      const travel=Math.abs(steps+(H/2-centerY)/pitch);
      const neighborAlpha=single || compact || pitchScale<1 ? smooth((travel-.07)/.10) : 1;
      for(let j=-radius;j<=radius;j++){
        const alpha=column.alpha*reveal*(j===0 ? 1 : neighborAlpha);
        if(alpha<=0)continue;
        const y=centerY+j*pitch;
        if(f>=97 && f<167 && j!==0 && (y+150*sy<0 || y-150*sy>H))continue;
        if(y+220*sy+blur/2<0 || y-220*sy-blur/2>H)continue;
        const text=sequence?.length && steps+j!==0 ? sequence[((steps+j)%sequence.length+sequence.length)%sequence.length] : symbolAt(char,steps+j);
        const sprite=this.sprite(text);
        let sx=column.widthScale*fit;
        if(standard) sx*=lerp(Math.min(1,gap),1,shift);
        if(single) sx=Math.min(sx,540/sprite.inkW);
        if(compact) sx=Math.min(sx,cell*1.03*(column.heightScale??1)/sprite.inkW);
        if(c.studio)sx=lerp(sx,(standard?sx:.789*size*width)*c.studio.finalWidth/.6,shift);
        if(standard && /[A-Za-z]/.test(text)){
          const spacing=lerp(287*gap*(column.heightScale??1),c.finalGap??229,shift);
          sx=Math.min(sx,.94*spacing/sprite.inkW);
        }
        sx*=bodyScale*(1+bloom*(i>=3 ? .055 : .032));
        const cx=480+(x-480)*bodyScale+bodyShift+(text==='1'?-15:0)*sx;
        const cy=text==='1' ? y-3*sy*smooth((f-161)/14)*(1-smooth((f-202)/22)) : y;
        // The short entry trails fit a few samples at grid resolution.
        // Avoid a WebGL readback per cell before the long shutter opens.
        const entryGrid=this.batchColumns && f<164;
        if(blur>18 && !entryGrid){
          if(!blurred){
            if(this.realtime)this.previewShutter??=new PreviewShutter(W/2,H/2);
            this.useGPU=!!this.batchColumns || (this.realtime && this.previewShutter.begin());
            if(!this.useGPU)this.density.fill(0);
            blurred=true;
          }
          // At the wrap of the strip, the zero can cross the centre
          // during a single exposure. Only the part of its trail still
          // on the outgoing strip is lit. Once the shutter spans many
          // rows there is no longer a distinct break.
          let opacity=alpha*gain, length=blur, mid=cy;
          if(text==='0' && steps+j>0 && cy<360 && blur<pitch*1.1){
            const phase=(360-cy)/blur;
            const wrap=smooth(phase/.06)*(1-smooth((phase-.47)/.05))*
              (1-smooth((blur/pitch-.8)/.3));
            const visible=clamp(.5-phase);
            length=lerp(blur,blur*visible,wrap);
            mid+=(blur-length)/2;
            opacity*=lerp(1,visible*lerp(1.8,1,smooth((blur-80)/150)),wrap);
          }
          this.smear(sprite,cx,mid,sx,sy,length,opacity);
        }else {
          const w=(sprite.w??sprite.canvas.width)*sx,h=(sprite.h??sprite.canvas.height)*sy;
          const length=entryGrid ? blur*this.ratio : blur;
          const samples=length<1?1:Math.ceil(length/2)+1;
          ctx.globalCompositeOperation=samples>1?'lighter':'source-over';
          ctx.globalAlpha=clamp(alpha/samples);
          for(let k=0;k<samples;k++){
            const dy=((k+.5)/samples-.5)*blur;
            ctx.drawImage(sprite.canvas,cx-w/2,cy-h/2+dy,w,h);
          }
        }
      }
    }
    ctx.restore();
    if(blurred)this.flushShutter(f,c.trail,seams);
  }
  drawLabels(f,c,ctx=this.work) {
    const exit=labelExit(f,c);
    if(exit.frame>321)return;
    const value=displayText(c.mainText);
    const chars=value.length;
    const room=chars>2 ? (chars===4 ? 55 : 39)*Math.min(1.08,c.numberGap/225) : 0;
    const spread=track(LABEL_SPREAD,f)-room*smooth((f-74)/8);
    const left=spread-exit.left,right=spread-exit.right;
    const end=({EZ:822,HD:826,IN:818,AT:822})[c.sourcePreset];
    const scale=(c.labelSize??32)/32;
    for(const [text,x,y] of [[c.leftText,159+left+(c.labelLeft??0),363.5],[c.rightText,end-right+(c.labelRight??0),365]]){
      if(!text)continue;
      const {canvas,inkW,w:width,h:height}=this.sprite(text,true);
      const labelFit=Math.min(1,(c.labelMaxWidth??176)/Math.max(1,inkW));
      const w=(width??canvas.width)*scale*labelFit,h=(height??canvas.height)*scale;
      ctx.save();
      ctx.globalAlpha=clamp((c.studio?.labelBrightness??224)/224);
      ctx.drawImage(canvas,x-w/2,y+(c.labelY??0)-h/2,w,h);
      ctx.restore();
    }
  }
  warmup(c,digit) {
    this.setDesign(c);
    const sprite=this.glyph(digit);
    integral(sprite);
    if(sprite.halo)integral(sprite.halo);
  }
  // Prepare at most one symbol between two preview frames. A four-digit
  // grid needs ten masks, mixed titles can need the whole alphabet.
  prepareGrid(c,panels){
    if(this.idle!=null || typeof requestIdleCallback!=='function')return;
    let symbols=alphabet('0');
    if(panels.some(p=>/[A-Z]/.test(p.option.value)))symbols+=alphabet('A');
    if(panels.some(p=>/[a-z]/.test(p.option.value)))symbols+=alphabet('a');
    const next=Array.from(symbols).find(symbol=>!this.glyphs.get(symbol)?.sum);
    if(!next)return;
    this.idle=requestIdleCallback(deadline=>{
      this.idle=null;
      if(this.realtime && deadline.timeRemaining()>=4)this.warmup(c,next);
    });
  }
  dispose(){
    if(this.idle!=null)cancelIdleCallback(this.idle);
    this.previewShutter?.dispose();
  }
  panelLighting(f,c){
    const ctx=this.work;
    const longTitle=displayText(c.mainText).length>2;
    const cached=this.lighting;
    if(this.realtime && cached?.f===f && cached.design===c.studio && cached.theme===c.theme && cached.legacy===c.legacy &&
      cached.longTitle===longTitle)return cached;
    // In the capture, the attenuation is fixed to the screen. As the
    // shutter opens the light reaches the corners, without a hard cut.
    const open=smooth((f-340)/20);
    const profile=RADII.map((r,i)=>[r,track(APERTURE,f,i+1)]);
    const peak=profile[0][1];
    const lines=clamp((c.scan??c.grain??0)/25,0,4);
    const texture=f>=350 ? (tailTexture(Math.floor(f+1e-6),c)??1) : 1;
    const depth=lines ? lines*texture*track(SCAN_SWEEP,f,2) : 0;
    // A unipolar black overlay needs headroom to keep the same mean
    // exposure as the static scan lines (2.1% loss at default strength).
    const compensation=(1-.021*lines)/(1-depth);
    const exposure=lerp(1.08,peak/194,open)*compensation;
    const level=exposure*(c.brightness??100)/100;
    const channels=c.textColor==='#c8c8c8'?[200,200,200,1]:solidChannels(c.textColor);
    const solid=channels?.[3]===1 && !this.separateGlow;
    const rgb=(channels??[200,200,200]).slice(0,3).map(v=>clamp(Math.round(v*level),0,255));
    const apertureY=360+6*smooth((f-368)/14)*(1-smooth((f-405)/10));
    const light=ctx.createRadialGradient(480,apertureY,0,480,apertureY,600);
    // The four captures fall from ~209 at the centre to ~150 at 250px
    // during the hold. Keep the extra edge light for longer titles only.
    const hold=smooth((f-94)/(longTitle?16:4))*(1-smooth((f-161)/36));
    const rollFalloff=.17*smooth((f-161)/36)*(1-smooth((f-240)/40));
    for(let i=0;i<=24;i++){
      const radius=clamp((i/24)*(.74/Math.max(.01,c.studio?.vignetteKnee??.74)));
      const shutter=smooth((f-255)/125)*(.47*radius**2-.045)*(1-smooth((f-350)/22));
      const falloff=longTitle ? 1.42*(1-.8*hold*(1-smooth((radius-.51)/.24)))
        : lerp(1.42,1.65,hold);
      const base=lerp(1-(falloff+rollFalloff)*radius**2+shutter,track(profile,radius*600)/peak,open);
      const value=clamp(lerp(1,base,(c.vignette??100)/100),.02,1);
      light.addColorStop(i/24,'rgba('+rgb.join(',')+','+value+')');
    }
    if(!this.realtime)return {light,solid,texture,depth,level,exposure};
    const mask=cached?.mask??makeCanvas(this.frame.width,this.frame.height);
    const pixels=mask.getContext('2d');
    pixels.setTransform(this.ratio,0,0,this.ratio,0,0);
    pixels.clearRect(0,0,W,H);
    pixels.fillStyle=light;
    pixels.fillRect(0,0,W,H);
    return this.lighting={mask,solid,texture,depth,level,exposure,longTitle,design:c.studio,theme:c.theme,legacy:c.legacy,f};
  }
  // During playback, a grid with the original palette can
  // composite the panels together. All the sharp glyphs go to one canvas,
  // all the moving masks into one GPU surface, with one transfer per frame.
  rollGrid(f,items,hold=false){
    const first=items[0];
    const cols=Math.ceil(Math.sqrt(items.length)),rows=Math.ceil(items.length/cols);
    this.setDesign(first);
    const gpu=f<164 ? null : (this.previewShutter??=new PreviewShutter(W/2,H/2));
    if(gpu && !gpu.begin(cols,rows))return null;
    const w=this.frame.width,h=this.frame.height,width=w*cols,height=h*rows;
    if(!this.sheet || this.sheet.width!==width || this.sheet.height!==height){
      this.sheet=makeCanvas(width,height);
    }
    const sheet=this.sheet,ctx=sheet.getContext('2d');
    ctx.clearRect(0,0,width,height);
    this.batchColumns=new Map();
    try{
      for(let i=0;i<items.length;i++){
        gpu?.tile(i);
        ctx.save();
        ctx.translate(i%cols*w,Math.floor(i/cols)*h);
        ctx.scale(this.ratio,this.ratio);
        ctx.beginPath();ctx.rect(0,0,W,H);ctx.clip();
        this.drawReels(f,items[i],ctx);
        this.drawLabels(f,items[i],ctx);
        ctx.restore();
      }
    }finally{this.batchColumns=null;}
    if(gpu?.tiles.length)gpu.draw(ctx,width,height);

    const {mask,texture,depth}=this.panelLighting(f,first);
    ctx.save();
    ctx.globalCompositeOperation='source-in';
    ctx.fillStyle=ctx.createPattern(mask,'repeat');
    ctx.fillRect(0,0,width,height);
    const bg=this.ctx;
    bg.fillStyle=first.bgColor;
    bg.fillRect(0,0,W,H);
    if(f<350)drawBlackLevel(bg,first,1-smooth((f-310)/40));
    ctx.globalCompositeOperation='destination-over';
    ctx.fillStyle=ctx.createPattern(bg.canvas,'repeat');
    ctx.fillRect(0,0,width,height);
    ctx.globalCompositeOperation='source-over';
    ctx.scale(this.ratio,this.ratio);
    if(first.grain && texture>0){
      ctx.globalAlpha=texture*lerp(1,.2,smooth((f-350)/65));
      ctx.fillStyle=ctx.createPattern(this.grainLayer,'repeat');
      ctx.fillRect(0,0,cols*W,rows*H);
      ctx.globalAlpha=1;
    }
    if(depth>0){
      const sweep=this.sweepMask(f,depth);
      for(let row=0;row<rows;row++)ctx.drawImage(sweep,0,row*H,cols*W,H);
    }
    ctx.restore();
    if(hold)this.sheet=null; // Retain this sheet for cuts without overwriting it on the next frame.
    return (target,index,width=W,height=H)=>{
      target.drawImage(sheet,index%cols*w,Math.floor(index/cols)*h,w,h,0,0,width,height);
    };
  }
  // Apply the aperture once to the combined ink and halo. Lighting the
  // layers separately lets the glow fill in the falloff near the edges.
  paintGroup({mask,light},color,level,draw,combined=false){
    const ctx=this.work;
    const tint=(value,gain)=>{
      ctx.save();
      ctx.globalCompositeOperation='source-in';
      ctx.fillStyle=this.paint(ctx,value,'#c8c8c8',{x:0,y:0,width:W,height:H,level:gain});
      ctx.fillRect(0,0,W,H);
      ctx.restore();
    };
    if(this.separateGlow){
      ctx.clearRect(0,0,W,H);
      this.haloPass=true;
      try{draw();}finally{this.haloPass=false;}
      tint(this.type.theme.glowColor,level*200/255);
      if(this.haloLayer?.width!==this.frame.width || this.haloLayer?.height!==this.frame.height)
        this.haloLayer=makeCanvas(this.frame.width,this.frame.height);
      const halo=this.haloLayer.getContext('2d');
      halo.globalCompositeOperation='copy';
      halo.drawImage(this.frame,0,0);
    }
    ctx.clearRect(0,0,W,H);
    draw();
    if(!combined && this.paint)tint(color,level);
    ctx.save();
    if(this.separateGlow){
      ctx.globalCompositeOperation='destination-over';
      ctx.drawImage(this.haloLayer,0,0,W,H);
    }
    ctx.globalCompositeOperation=combined || !this.paint?'source-in':'destination-in';
    if(mask)ctx.drawImage(mask,0,0,W,H);
    else {ctx.fillStyle=light;ctx.fillRect(0,0,W,H);}
    ctx.restore();
    this.ctx.drawImage(this.frame,0,0,W,H);
  }
  render(f,c) {
    this.setDesign(c);
    const out=this.ctx;
    out.fillStyle=f>=455 && c.bgColor==='#010101'?'#000':
      this.paint?this.paint(out,c.bgColor,'#010101',{x:0,y:0,width:W,height:H}):c.bgColor;
    out.clearRect(0,0,W,H);
    if(!c.sceneBackground)out.fillRect(0,0,W,H);
    // Fade the menu's black level into the long-exposure pass.
    if(f<350)drawBlackLevel(out,c,1-smooth((f-310)/40));
    if(f>=455) {
      if(f<457 && c.glitch!==0 && c.flash>0) {
        const rim=out.createRadialGradient(480,360,504,480,360,604);
        // Both frames keep the very corners lit as the centre blacks out.
        const intensity=lerp(.57,.55,clamp(f-455))*c.flash/65;
        for(let i=0;i<=10;i++){
          rim.addColorStop(i/10,'rgba(255,255,255,'+intensity*(i/10)**2.75+')');
        }
        out.fillStyle=rim;out.fillRect(0,0,W,H);
      }
      return;
    }
    const lighting=this.panelLighting(f,c);
    const {depth,texture,level,exposure}=lighting;
    const separateLabels=c.brightness!==100 || (this.paint && c.theme?.textColor &&
      (c.theme.textColor!=='#e0e0e0' || c.textColor!=='#c8c8c8'));
    this.paintGroup(lighting,c.textColor,level,()=>{
      this.drawReels(f,c);
      if(!separateLabels)this.drawLabels(f,c);
    },lighting.solid);
    if(separateLabels && labelExit(f,c).frame<=321){
      const color=c.theme?.textColor;
      this.paintGroup(lighting,color && color!=='#e0e0e0'?color:'#c8c8c8',exposure,()=>this.drawLabels(f,c));
    }
    if(c.sceneBackground){out.save();out.globalCompositeOperation='source-atop';}
    if(c.grain && texture>0){
      out.save();out.globalAlpha=texture*lerp(1,.2,smooth((f-350)/65));
      out.drawImage(this.grainLayer,0,0);
      out.restore();
    }
    if(depth>0)this.drawSweep(f,depth);
    if(c.sceneBackground)out.restore();
  }
}

export { SignalRenderer, displayText, MAX_CHARS };
