/* SIGNAL, 30 fps. Channel compositing adapted from SignalDistortion in
 * Lylighte/signal-replica (MIT, Copyright (c) 2026 Lylighte).
 * The four source clips share the same 24 px tear grid and burst timings.
 * The masks below operate on live glyphs, including user-edited sequences. */
(() => {
  'use strict';
  const W = 960, H = 720, PAD = 224;
  const clamp = value => Math.max(0, Math.min(1, value));
  const surface = (w = W, h = H + PAD) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas.getContext('2d');
  };
  let work, tint, grainMap, held, heldKey;

  // Disjoint rectangles in 24 px cells, [column, row, width, height].
  // Narrow lines grow into steps, then the negative repeats a shorter cut.
  const lines = [[24,13,6,1], [11,15,19,1], [2,17,32,1], [9,20,2,1]];
  const lower = [[32,24,8,1], [0,25,40,2], [0,27,7,1], [4,29,7,3]];
  const thin = [...lines, [7,27,33,1], [0,28,17,1], [4,29,7,3]];
  const returnLines = [...lines, [34,18,1,1], [4,21,20,1], ...lower];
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
  const sweepBase = [
    [9,9,31,1], [0,10,40,3], [0,13,28,1],
    [33,21,7,1], [0,22,40,1], [4,23,30,1], [18,24,22,1],
    [0,25,31,1], [31,26,9,1], [0,27,40,1], [0,28,19,2],
    [0,30,40,1], [31,31,9,1], [0,32,31,1], [19,33,21,3]
  ];
  const sweep = [[4,1,20,1], [24,4,16,1], [0,5,40,3], [0,8,7,1], ...sweepBase];
  const peak = [[34,2,6,2], [0,4,24,1], [9,7,31,1], [0,8,9,1], ...sweepBase];
  const tail = [
    [28,14,12,1], [0,15,40,7], [0,22,33,1], [0,24,4,1], [34,24,6,1],
    [0,25,18,1], [31,26,9,1], [0,27,40,2], [0,29,19,2], [0,31,40,3]
  ];
  const breaks = [[24,2,16,1], [0,3,40,1], [0,4,35,1], [24,5,16,1]];
  const tailA = [...breaks, [0,6,40,3], [0,9,7,1], ...tail];
  const tailB = [
    [4,2,15,1], [24,2,16,1], [0,3,40,2], [0,5,24,1], [7,9,33,1],
    [0,10,9,1], ...tail
  ];
  const tailC = [...breaks, [0,6,40,2], [0,8,8,1], [7,9,33,1], [0,10,9,1], ...tail];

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
  const echoes = {82:middle,83:negative,84:negative,85:negative,425:middle,426:negative,
    427:negative,428:negative,440:tailB,441:tailC,442:tailB,443:tailC,451:tailC};

  function path(ctx, bars, invert = false) {
    ctx.beginPath();
    if (invert) ctx.rect(0,0,W,H+PAD);
    for (const [x,y,w,h] of bars) ctx.rect(x*24,y*24,w*24,h*24);
    ctx.clip('evenodd');
  }
  function fill(ctx, color, opacity, mode = 'source-over') {
    if (opacity <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(opacity);
    ctx.globalCompositeOperation = mode;
    ctx.fillStyle = color;
    ctx.fillRect(0,0,W,H+PAD);
    ctx.restore();
  }
  function copy(ctx) {
    work ??= surface();
    work.drawImage(ctx.canvas,0,0);
    // Refresh the offscreen rows on every capture so seeking never mixes
    // the tail of an earlier burst into the lower edge of a shifted frame.
    work.drawImage(ctx.canvas,0,H-2,W,2,0,H,W,PAD);
  }

  // A full negative has its own exposure. The grey flash on either side
  // can be disabled without removing the dark-on-light image at F075.
  function negativeFrame(ctx, frame, c) {
    const opacity = clamp((c.inversion ?? 100) / 100) * (frame >= 436 ? .78 : 1);
    if (!opacity) return;
    const white = c.flashBrightness ?? 216;
    copy(ctx);
    if (frame >= 417) {
      // The exposed reels peak at the flash white, not at 255. Subtract
      // from that white so F434 reaches black without folding highlights.
      const ceiling = 'rgb('+white+','+white+','+white+')';
      fill(work, ceiling, 1, 'darken');
      fill(work, ceiling, 1, 'difference');
    } else {
      fill(work, '#fff', 1, 'difference');
      fill(work, '#000', 1 - white / 255);
    }
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.drawImage(work.canvas, 0, 0, W, H, 0, 0, W, H);
    ctx.restore();
  }

  // A stable block texture avoids changing noise when a paused frame is
  // revisited. Generate it only once, with dark scratches and color flecks.
  function texture() {
    if (grainMap) return grainMap;
    const g = surface(W/2,(H+PAD)/2);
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
    ctx.drawImage(texture(),0,0,W,H+PAD);
    ctx.restore();
  }

  // Tint an opaque copy per channel and add the three displaced images.
  // Where all channels coincide the original colors are left intact.
  function separate(ctx, offsets, amount, ghost = 0) {
    const [r,g,b] = offsets;
    if (!amount || (!r && !g && !b)) {
      ctx.drawImage(work.canvas,0,0);
      return;
    }
    tint ??= surface();
    const h = Math.min(H+PAD, H + Math.ceil(Math.max(-r,-g,-b,0)*amount));
    ctx.save();
    fill(ctx,'black',1-ghost);
    ctx.globalCompositeOperation = 'lighter';
    for (const [color,dy] of [['#ff0000',r],['#00ff00',g],['#0000ff',b]]) {
      tint.drawImage(work.canvas,0,0,W,h,0,0,W,h);
      tint.globalCompositeOperation = 'multiply';
      tint.fillStyle = color;
      tint.fillRect(0,0,W,h);
      tint.globalCompositeOperation = 'source-over';
      const y = Math.round(dy*amount);
      ctx.drawImage(tint.canvas,0,0,W,h,0,y,W,h);
      if (y>0) ctx.drawImage(tint.canvas,0,0,W,1,0,0,W,y);
    }
    ctx.restore();
  }

  // Part of the signal stalls on the first frame of each burst. During
  // the negative pass, the moving and stalled portions exchange places.
  // Re-render the held image on a direct seek or after an editor change.
  function stalledSignal(ctx, frame, c, renderer) {
    const start = frame>=417 ? 421 : 78;
    const key = start + JSON.stringify(c);
    if (heldKey !== key) {
      held ??= surface(W,H);
      if (frame !== start) renderer.render(start,c);
      held.drawImage(ctx.canvas,0,0);
      if (frame !== start) ctx.drawImage(work.canvas,0,0);
      heldKey = key;
    }
    return held.canvas;
  }
  function cut(ctx, frame, key, flash, glitch, grain, c, renderer) {
    if (!flash) return;
    const [bars,inverted,offsets] = cuts[key];
    const exit = frame>=417;
    copy(ctx);
    if (key<=90 && renderer) {
      const still = stalledSignal(ctx,frame,c,renderer);
      work.save();
      path(work,bars,!inverted);
      work.globalAlpha = flash;
      work.drawImage(still,0,0);
      if ((!exit && !inverted) || key===81) {
        work.globalCompositeOperation = 'lighter';
        work.globalAlpha = flash*(exit ? .15 : key===81 ? .29 : .18);
        work.drawImage(still,0,0);
      }
      work.restore();
    }
    work.save();
    path(work,bars,inverted);
    fill(work,'#dadada',flash,'difference');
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
    } else if (key>=86 && key<=88) {
      work.save();
      path(work,bars);
      fill(work,'#444444',flash*(89-key)/4,'lighter');
      work.restore();
    }
    if (key===445 || key===447) {
      work.save();
      work.globalCompositeOperation = 'lighter';
      work.globalAlpha = flash*(key===445 ? .11 : .06);
      work.drawImage(work.canvas,0,0);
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
    164: [-167,-102,-92,   .00,   .15,     upperBand],
    165: [-39,-25,-22,     .16,   .13,     upperBand],
    170: [0,0,0,           .00,   .30,     middle]
  };
  const slices = [[254,12,-52],[368,66,36],[449,65,-16]];
  function pulse(ctx, frame, glitch, grain) {
    if (!glitch) return;
    const [r,g,b,gain,noise,bars] = pulses[frame];
    const rush = frame>=162 && frame<=165;
    const x = rush ? Math.round(glitch*[2,3,5,4][frame-162]) : 0;
    copy(ctx);
    if (rush) {
      work.drawImage(ctx.canvas,x,0);
      const level = [0.12,0.5,1,0.6][frame-162]*glitch;
      for (const [y,h,dx] of slices) {
        const height = Math.round(h*level);
        work.drawImage(ctx.canvas,0,y,W,height,x+Math.round(dx*level),y,W,height);
      }
    }
    work.save();
    work.globalCompositeOperation = 'lighter';
    if (gain) {
      work.globalAlpha = clamp(gain*glitch);
      work.drawImage(ctx.canvas,x,0);
    }
    path(work,bars,bars===middle);
    work.globalAlpha = clamp(glitch*(frame===148 ? .28 : bars===middle ? .10 : .16));
    work.drawImage(ctx.canvas,x,0);
    work.restore();
    staticNoise(work,grain*glitch*noise);
    separate(ctx,[r,g,b],glitch,frame===164 ? .15*clamp(glitch) : 0);
  }

  const cutKey = frame => frame>=421 && frame<=433 ? frame-343 : frame;
  // Negative passes lose the fine scan texture. The cuts retain part of
  // it as the live and held reels are mixed before channel separation.
  function tailTexture(frame,c) {
    if (inversions.has(frame)) return 1-clamp((c.inversion??100)/100);
    const key=cutKey(frame);
    if (!cuts[key]) return 1;
    const retained=key===89 || key===90 ? .05 : cuts[key][1] ? .24 : .5;
    const tear=c.tear==null ? (c.flash??65)/65 : c.tear/100;
    return 1-(1-retained)*clamp(tear);
  }
  function apply(ctx, time, c, renderer) {
    const frame = Math.floor(time*30+1e-6);
    if (frame<74 || (frame>94 && frame<140) || (frame>170 && frame<417) || frame>451) return;
    const flash = clamp((c.flash??65)/65);
    const glitch = Math.max(0,(c.glitch??75)/75);
    const grain = Math.max(0,(c.grain??25)/25);
    const key = cutKey(frame);
    if (washFrames.has(frame)) {
      const grey = c.washBrightness ?? 108;
      fill(ctx,'rgb('+grey+','+grey+','+grey+')',flash);
    } else if (inversions.has(frame)) {
      negativeFrame(ctx,frame,c);
    } else if (cuts[key]) {
      cut(ctx,frame,key,clamp((c.tear ?? flash*100)/100),glitch,grain,c,renderer);
    } else if (echoes[frame]) {
      ctx.save();
      path(ctx,echoes[frame]);
      fill(ctx,'#d9d9d9',flash*(frame>439 ? .065 : .044),'difference');
      ctx.restore();
    } else if (pulses[frame]) {
      pulse(ctx,frame,glitch,grain);
    }
  }
  window.ReferenceEffects = {apply, tailTexture, isNegative: f => inversions.has(f), isCut: f => !!cuts[cutKey(f)]};
})();
