/* Canvas adaptation of Lylighte/signal-replica (dist/engine.js, f0fc7cb).
 * Copyright (c) 2026 Lylighte. MIT, see assets/signal-replica-LICENSE.txt.
 * All distances below refer to the 960 × 720 capture, times to its 30 Hz clock.
 */
(() => {
  'use strict';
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
  const {MAX_CHARS, displayText, magnitude, alphabet, symbolAt} = window.SignalSymbols;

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

  // As the shutter opens, the scan pattern expands about the screen centre.
  // Frame, cycles across 720 rows, relative modulation of the lit reels.
  const SCAN_SWEEP = [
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
    m.translate(-w/2,-h/2);
    m.scale(1,h/INK_HEIGHT[+value]);
    m.beginPath();
    function rounded(cx,cy,rx,ry,k) {
      m.moveTo(cx,cy-ry);
      m.bezierCurveTo(cx+rx*k,cy-ry,cx+rx,cy-ry*k,cx+rx,cy);
      m.bezierCurveTo(cx+rx,cy+ry*k,cx+rx*k,cy+ry,cx,cy+ry);
      m.bezierCurveTo(cx-rx*k,cy+ry,cx-rx,cy+ry*k,cx-rx,cy);
      m.bezierCurveTo(cx-rx,cy-ry*k,cx-rx*k,cy-ry,cx,cy-ry);
    }
    if(value==='0'){
      rounded(140,149.5,140,149.5,.91);
      rounded(140,149.5,42,80.5,.93);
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
      rounded(145,92,46,27.5,.82);
      rounded(145,205.5,49.5,28.5,.82);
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
    const {canvas}=sprite, w=canvas.width/2, h=canvas.height/2;
    const small=makeCanvas(w,h).getContext('2d',{willReadFrequently:true});
    small.drawImage(canvas,0,0,w,h);
    const data=small.getImageData(0,0,w,h).data, sum=new Uint32Array(w*(h+1));
    for(let i=0;i<w*h;i++)sum[i+w]=sum[i]+data[i*4+3];
    sprite.sum=sum;
    return sum;
  }
  class SignalRenderer {
    constructor(canvas) {
      this.ctx=canvas.getContext('2d',{alpha:false});
      this.frame=makeCanvas(W,H);
      this.work=this.frame.getContext('2d');
      this.shutter=makeCanvas(W/2,H/2);
      this.blurCtx=this.shutter.getContext('2d');
      this.pixels=this.blurCtx.createImageData(W/2,H/2);
      this.density=new Float32Array(W*H/4);
      this.rowSum=new Float32Array(W/2+1);
      this.glyphs=new Map();
      this.labels=new Map();
      this.scan=makeCanvas(W,H);
      this.grainLayer=makeCanvas(W,H);
      this.sweep=makeCanvas(1,H);
      this.sweepPixels=this.sweep.getContext('2d').createImageData(1,H);
    }
    setDesign(c) {
      const glowRadius=c.glowRadius??17;
      const typeKey=JSON.stringify([c.fonts,c.numberWeight,c.labelWeight,c.labelGlow,c.labelRadius,c.studio?.scanStrength,c.studio?.scanSpacing]);
      if(this.typeKey!==typeKey || this.glow!==c.glow || this.fontStyle!==c.fontStyle || this.glowRadius!==glowRadius) {
        this.typeKey=typeKey; this.type=c;
        this.glowRadius=glowRadius;
        this.glow=c.glow; this.fontStyle=c.fontStyle;
        this.glyphs.clear(); this.labels.clear();
      }
      const lines=c.scan??c.grain, spacing=c.scanSpacing??2;
      if(this.grain!==c.grain || this.lines!==lines || this.spacing!==spacing) {
        this.grain=c.grain;
        this.lines=lines; this.spacing=spacing;
        const scan=this.scan.getContext('2d');
        scan.clearRect(0,0,W,H);
        const noise=scan.createImageData(W,H);
        let seed=514;
        for(let i=3;i<noise.data.length;i+=4) {
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          noise.data[i]=(seed>>>24)*this.grain/1275;
        }
        scan.putImageData(noise,0,0);
        this.grainLayer.getContext('2d').putImageData(noise,0,0);
        // The source has fine interlaced lines and a lower-frequency beat.
        for(let y=0;y<H;y++) {
          const alpha=clamp((.041+.012*Math.cos(.409*y)+.013*Math.cos(.713*y))*(y%spacing===spacing-1 ? 1 : .02)*lines/25);
          scan.fillStyle='rgba(0,0,0,'+alpha+')';scan.fillRect(0,y,W,1);
        }
      }
    }
    drawSweep(f,depth) {
      const phase=lerp(-2.73,-2.85,smooth((f-350)/100));
      const rate=2*Math.PI*track(SCAN_SWEEP,f)/H*2/this.spacing;
      const pixels=this.sweepPixels;
      for(let y=0;y<H;y++){
        pixels.data[4*y+3]=255*depth*(1-Math.cos((y-H/2)*rate+phase));
      }
      this.sweep.getContext('2d').putImageData(pixels,0,0);
      this.ctx.drawImage(this.sweep,0,0,W,H);
    }
    glyph(value,label=false) {
      const pool=label?this.labels:this.glyphs;
      if(pool.has(value))return pool.get(value);
      if(pool.size>=36)pool.delete(pool.keys().next().value);
      const c=this.type, fonts=c.fonts??{};
      const family=label ? fonts.textFamily||'Saira' : fonts.numberFamily||(this.fontStyle==='mono'?'Consolas':this.fontStyle==='condensed'?'Impact':'Saira');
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
      const mask=makeCanvas(w,h), m=mask.getContext('2d');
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
      const canvas=makeCanvas(w,h),ctx=canvas.getContext('2d');
      const strength=label && c.studio ? c.labelGlow : this.glow/60;
      if(strength>0 && (label || this.glowRadius>0)){
        if('filter' in ctx) {
          ctx.globalCompositeOperation=label?'lighter':'source-over';
          for(const [radius,alpha] of (label?[[c.labelRadius??14,1.87],[(c.labelRadius??14)*2/7,.29]]:[[this.glowRadius,1.70]])){
            ctx.filter='blur('+radius+'px)';
            for(let a=alpha*strength;a>0;a--) {ctx.globalAlpha=Math.min(1,a);ctx.drawImage(mask,0,0);}
          }
          ctx.filter='none';ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
        } else {
          ctx.shadowColor='rgba(255,255,255,'+Math.min(1,strength)+')';
          ctx.shadowBlur=label?20:this.glowRadius*32/17;ctx.drawImage(mask,0,0);ctx.shadowBlur=0;
        }
      }
      ctx.filter=label?'blur(.68px)':'blur(0.65px)';ctx.drawImage(mask,0,0);
      if(!label && c.studio?.scanStrength>0){
        ctx.save();ctx.globalCompositeOperation='destination-out';
        ctx.globalAlpha=clamp(c.studio.scanStrength);
        for(let y=0;y<h;y+=Math.max(1,c.studio.scanSpacing))ctx.fillRect(0,y,w,1);
        ctx.restore();
      }
      const sprite={canvas,inkW,inkH};
      pool.set(value,sprite);
      return sprite;
    }
    smear(sprite,x,y,sx,sy,blur,alpha) {
      const w=sprite.canvas.width/2,h=sprite.canvas.height/2, sum=integral(sprite);
      const left=x/2-w*sx/2,top=y/2-h*sy/2;
      const start=Math.max(0,Math.ceil(left)), end=Math.min(W/2,Math.floor(left+w*sx));
      const range=Math.max(1,Math.round(blur/(2*sy))), weight=alpha/range;
      const begin=Math.max(0,Math.floor(top-blur/4)), stop=Math.min(H/2,Math.ceil(top+h*sy+blur/4));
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
      const d=this.density;
      // The wide optical halo also scatters across the reel edges. A small
      // horizontal average softens the gaps without painting over the digits.
      const spread=smooth((f-332)/52)*clamp(trail/70);
      if(spread>0) {
        const width=W/2, sums=this.rowSum;
        const radius=7+Math.round(6*smooth((f-408)/30));
        for(let row=0;row<d.length;row+=width) {
          for(let x=0;x<width;x++)sums[x+1]=sums[x]+d[row+x];
          for(let x=0;x<width;x++) {
            const a=Math.max(0,x-radius), b=Math.min(width,x+radius+1);
            d[row+x]=lerp(d[row+x],(sums[b]-sums[a])/(b-a),spread);
          }
        }
      }
      // The luminous trails grow brighter than a linear shutter average.
      const strength=track([[210,0],[240,.24],[265,.62],[291,1.06],[307,.99],
        [333,.85],[352,.65],[368,.2],[380,0]],f);
      for(let i=0;i<d.length;i++){
        const energy=d[i]/255;
        // Roll off highlights gradually so neighbouring reels still vary
        // as wider and narrower glyphs pass through the shutter.
        const p=energy<.86 ? energy :
          lerp(Math.min(1,energy),1-.14*Math.exp((.86-energy)/.14),spread);
        d[i]=255*p*(1+strength*(1-p)*(1.24-p));
      }
    }
    flushShutter(f,trail,seams) {
      this.developShutter(f,trail);
      const data=this.pixels.data,d=this.density;
      // Saturation fills the inner gaps first. Preserve the last two
      // outer seams in the light mask, following the actual column centres.
      if(seams){
        const depth=track([[420,0],[428,.09],[434,.17],[440,.07],[454,.04]],f)*clamp(trail/70);
        for(const x of seams){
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
    drawReels(f,c) {
      const value=displayText(c.mainText),chars=magnitude(value);
      if(!chars)return;
      const count=chars.length, size=c.numberSize/320, gap=c.numberGap/225;
      const standard=count===2;
      const columns=f<164 ? entry(f,count,c.studio) : standard
        ? window.SignalMotion.sample(c.sourcePreset,f,c.rollSpeed,c.studio)
        : window.SignalMotion.titleColumns(count,f,c.rollSpeed,c.studio);
      const pitchScale=(c.rowPitch??520)/520;
      const maxColumns=c.finalColumns??5;
      const shift=smooth((f-260)/125*3.7/Math.max(.1,c.studio?.pushDuration??3.7)), single=count===1;
      // Reserve room for the side labels. Use one scale for the entire
      // numeric alphabet, so a narrow 1 stays narrow even while rolling.
      const cell=(count===4 ? 166 : 209)*Math.min(1.08,gap);
      const compact=count>2;
      const width=(c.numberWidth??100)/100;
      const fit=compact ? Math.min(size*width,cell*.98/DIGIT_WIDTH*width) : size*width;
      const opening=1+.85*smooth((f-344)/50);
      const exposure=track([[320,0],[350,.39],[360,.54],[370,.80],[390,.98],[412,1.14],
        [421,1.42],[429,2.1],[440,3.2],[454,3.9]],f);
      const ctx=this.work;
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
        const sign=this.glyph('−');
        const k=slot*.79*scale*entryScale/sign.inkW;
        // Follow the label's displacement rather than racing to its end time.
        // Once the label is gone, carry its last slope into the remaining move.
        const start=480-span*scale*entryScale/2;
        const w=sign.canvas.width*k,h=sign.canvas.height*k;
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
      const visibleColumns=Math.min(columns.length,Math.max(count,maxColumns));
      const seams=f>420 && visibleColumns>=4 ? [] : null;
      let previousX;
      for(let i=0;i<visibleColumns;i++) {
        const column=columns[i];
        if(!column || column.alpha<=0)continue;
        const char=chars[count-i-1]??alphabet(chars[0])[0];
        const steps=column.offset;
        const sy=(column.heightScale??1)*size*(compact ? 1.10 : single ? (c.singleScale??1) : 1);
        const pitch=column.pitch*Math.max(1,size)*pitchScale;
        // Scale the fractional row travel with the pitch, so crossing a
        // half-row still hands off to the next glyph without a jump.
        const centerY=360+(column.y-360)*pitchScale*(f<164 ? 1 : Math.max(1,size));
        const finalShift=(5-maxColumns)*229/2 + (i-(maxColumns-1)/2)*((c.finalGap??229)-229);
        const startX=480+((count-1)/2-i)*cell*(column.heightScale??1);
        const endX=480+((maxColumns-1)/2-i)*(c.finalGap??229);
        const x=standard ? column.x+(column.x-480)*(gap-1)*(1-shift)-shift*finalShift :
          lerp(startX,endX,c.studio?shift:0);
        if(seams && previousX!=null && (i===1 || i===visibleColumns-1))seams.push((previousX+x)/2);
        previousX=x;
        // Reveal added reels only as the moving sign clears their space.
        const reveal=i>=count && signRight>0
          ? smooth((480+(x-480)*bodyScale+bodyShift-signRight)/Math.max(1,cell*bodyScale)) : 1;
        if(!reveal)continue;
        // Integrate every glyph crossing the shutter. As exposure increases,
        // the visible trail can span several rows of the moving number strip.
        const blur=column.blur*(c.trail/70)*opening;
        const gain=1+.52*smooth((blur-120)/520)+exposure*smooth((blur-310)/770);
        const radius=Math.ceil((H/2+pitch/2+220*sy+blur/2)/pitch);
        // The taller three- and four-place glyphs extend past the row pitch
        // at rest. Fade adjacent rows with each reel's travel, including their
        // glow. Use unwrapped travel so later revolutions never pulse.
        const travel=Math.abs(steps+(H/2-centerY)/pitch);
        const neighborAlpha=compact ? smooth((travel-.07)/.10) : 1;
        for(let j=-radius;j<=radius;j++){
          const alpha=column.alpha*reveal*(j===0 ? 1 : neighborAlpha);
          if(alpha<=0)continue;
          const y=centerY+j*pitch;
          if(f>=97 && f<167 && j!==0 && (y+150*sy<0 || y-150*sy>H))continue;
          if(y+220*sy+blur/2<0 || y-220*sy-blur/2>H)continue;
          const text=symbolAt(char,steps+j);
          const sprite=this.glyph(text);
          let sx=column.widthScale*fit;
          if(standard) sx*=lerp(Math.min(1,gap),1,shift);
          if(single) sx=Math.min(sx,540/sprite.inkW);
          if(compact) sx=Math.min(sx,cell*1.03*(column.heightScale??1)/sprite.inkW);
          if(c.studio)sx=lerp(sx,(standard?sx:.789*size*width)*c.studio.finalWidth/.6,shift);
          sx*=bodyScale;
          const cx=480+(x-480)*bodyScale+bodyShift+(text==='1'?-15:0)*sx;
          if(blur>18){
            if(!blurred){this.density.fill(0);blurred=true;}
            this.smear(sprite,cx,y,sx,sy,blur,alpha*gain);
          }else {
            const w=sprite.canvas.width*sx,h=sprite.canvas.height*sy;
            const samples=blur<1?1:Math.ceil(blur/2)+1;
            ctx.globalCompositeOperation=samples>1?'lighter':'source-over';
            ctx.globalAlpha=clamp(alpha/samples);
            for(let k=0;k<samples;k++){
              const dy=((k+.5)/samples-.5)*blur;
              ctx.drawImage(sprite.canvas,cx-w/2,y-h/2+dy,w,h);
            }
          }
        }
      }
      ctx.restore();
      if(blurred)this.flushShutter(f,c.trail,seams);
    }
    drawLabels(f,c) {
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
        const {canvas,inkW}=this.glyph(text,true);
        const labelFit=Math.min(1,(c.labelMaxWidth??176)/Math.max(1,inkW));
        const w=canvas.width*scale*labelFit,h=canvas.height*scale;
        this.work.save();
        this.work.globalAlpha=clamp((c.studio?.labelBrightness??224)/224);
        this.work.drawImage(canvas,x-w/2,y+(c.labelY??0)-h/2,w,h);
        this.work.restore();
      }
    }
    warmup(c,digit) {
      this.setDesign(c);
      integral(this.glyph(digit));
    }
    render(f,c) {
      this.setDesign(c);
      const ctx=this.work,out=this.ctx;
      out.fillStyle=f>=455 && c.bgColor==='#010101'?'#000':
        this.paint?this.paint(out,c.bgColor,'#010101',{x:0,y:0,width:W,height:H}):c.bgColor;
      out.fillRect(0,0,W,H);
      if(f>=455) {
        if(f<457 && c.flash>0) {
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
      ctx.clearRect(0,0,W,H);
      this.drawReels(f,c);
      const separateLabels=this.paint && c.theme?.textColor && c.theme.textColor!=='#e0e0e0';
      if(!separateLabels)this.drawLabels(f,c);
      // In the capture, the attenuation is fixed to the screen. As the
      // shutter opens the light reaches the corners, without a hard cut.
      const open=smooth((f-340)/20);
      const profile=RADII.map((r,i)=>[r,track(APERTURE,f,i+1)]);
      const peak=profile[0][1];
      const sweep=f>=350 && f<455;
      const lines=sweep ? clamp((c.scan??0)/25,0,4) : 0;
      const texture=sweep ? (window.ReferenceEffects?.tailTexture?.(Math.floor(f+1e-6),c)??1) : 1;
      const depth=lines ? lines*texture*track(SCAN_SWEEP,f,2) : 0;
      // A unipolar black overlay needs headroom to keep the same mean
      // exposure as the static scan lines (2.1% loss at default strength).
      const compensation=sweep ? (1-.021*lines)/(1-depth) : 1;
      const level=lerp(1.08,peak/194,open)*(c.brightness??100)/100*compensation;
      const solid=/^#[a-f0-9]{6}$/i.test(c.textColor);
      const rgb=[1,3,5].map(i=>clamp(Math.round((solid?parseInt(c.textColor.slice(i,i+2),16):200)*level),0,255));
      const light=ctx.createRadialGradient(480,360,0,480,360,600);
      // The four captures fall from ~209 at the centre to ~150 at 250px
      // during the hold. Keep the extra edge light for longer titles only.
      const longTitle=displayText(c.mainText).length>2;
      const hold=smooth((f-94)/(longTitle?16:4))*(1-smooth((f-161)/36));
      for(let i=0;i<=24;i++){
        const radius=clamp((i/24)*(.74/Math.max(.01,c.studio?.vignetteKnee??.74)));
        const shutter=smooth((f-255)/125)*(.47*radius**2-.045)*(1-smooth((f-350)/22));
        const falloff=longTitle ? 1.42*(1-.8*hold*(1-smooth((radius-.51)/.24)))
          : lerp(1.42,1.65,hold);
        const base=lerp(1-falloff*radius**2+shutter,track(profile,radius*600)/peak,open);
        const value=clamp(lerp(1,base,(c.vignette??100)/100),.02,1);
        light.addColorStop(i/24,'rgba('+rgb.join(',')+','+value+')');
      }
      ctx.save();
      ctx.globalCompositeOperation='source-in';ctx.fillStyle=light;ctx.fillRect(0,0,W,H);
      if(!solid && this.paint){
        ctx.globalCompositeOperation='source-atop';
        ctx.fillStyle=this.paint(ctx,c.textColor,'#c8c8c8',{x:0,y:0,width:W,height:H});
        ctx.fillRect(0,0,W,H);
      }
      ctx.restore();
      out.drawImage(this.frame,0,0);
      if(separateLabels && f<455){
        ctx.clearRect(0,0,W,H);
        this.drawLabels(f,c);
        ctx.save();ctx.globalCompositeOperation='source-in';
        ctx.fillStyle=this.paint(ctx,c.theme.textColor,'#e0e0e0',{x:0,y:0,width:W,height:H});
        ctx.fillRect(0,0,W,H);ctx.restore();
        out.drawImage(this.frame,0,0);
      }
      if(sweep){
        if(c.grain && texture>0){
          out.save();out.globalAlpha=texture*lerp(1,.2,smooth((f-350)/65));
          out.drawImage(this.grainLayer,0,0);
          out.restore();
        }
        if(depth>0)this.drawSweep(f,depth);
      }else if(c.grain || c.scan)out.drawImage(this.scan,0,0);
    }
  }
  window.SignalCore={SignalRenderer, displayText, MAX_CHARS};
})();
