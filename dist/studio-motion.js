import {SignalRenderer} from './signal-renderer.js';
import {prepareSelection,selection} from './selection.js';
import {defaults,presetFamily} from './signal-settings.js';
import {DEFAULT_DESIGN} from './design.js';
import {hasCustomGlow,useReferenceScanlines,whiteAlpha} from './themes.js';
import * as effects from './reference-effects.js';
/* Bridge the calibrated 960 x 720 animation to the Studio layout and
 * timeline. The same panel callback is used by preview and every export. */
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function sourceFor(option) {
  return [option.sourcePreset,option.id,option.label].map(s=>String(s).toUpperCase())
    .find(id=>['EZ','HD','IN','AT'].includes(id)) || 'EZ';
}
function optionText(option){
  return {sourcePreset:sourceFor(option),mainText:option.value,menuText:option.label,
    leftText:option.leftText??'<'+option.label, rightText:option.rightText??'>'};
}
function settings(owner,option) {
  const d=owner.design, {theme={},fonts={}}=owner.sceneStyle;
  const text=optionText(option);
  const n=defaults(text.sourcePreset);
  const originalInk=!theme.numberColor || theme.numberColor==='#ffffff' || whiteAlpha(theme.numberColor)===1;
  const glowAlpha=originalInk && (!theme.textColor || theme.textColor==='#e0e0e0')
    ? whiteAlpha(theme.glowColor) : null;
  const glowGain=glowAlpha==null?1:glowAlpha/.85;
  // Preserve original measurements at the Studio defaults. Changing
  // editor units scales the measured trajectories rather than resetting them.
  const c={...n,...text,
    numberSize:clamp(d.numberSize*.8,12,1600),
    numberWidth:clamp(d.numberWidth*100/1.15,1,500),
    numberGap:clamp(d.numberGap*225/260,12,900),
    rowPitch:clamp(d.rowPitch*520/300,100,3000),
    numberWeight:d.numberWeight,labelWeight:d.labelWeight,
    glow:clamp(d.numberGlowStrength*60/.85*glowGain,0,200),
    glowRadius:clamp(d.numberGlowRadius*17/45 + (fonts.numberShadow||0),0,64),
    singleScale:clamp(d.singleScale/1.45,.1,4),
    labelSize:clamp(d.labelSize*32/24,1,300),labelMaxWidth:d.labelMaxWidth*176/130,
    labelLeft:(d.labelLeft-60)*4/3,labelRight:(d.labelRight-660)*4/3,
    labelGlow:clamp(d.labelGlowStrength/2*glowGain,0,2),labelRadius:clamp(d.labelGlowRadius/2+(fonts.textShadow||0),0,64),
    exitLeft:d.labelExitLeft/320,exitRight:d.labelExitRight/260,exitDuration:Math.max(.01,d.labelExitDuration/6.64),
    introSize:100,introGap:100*d.optionGap/105,
    gatherTime:clamp(Math.round(43*d.selectDuration/.85),1,60),
    expandTime:clamp(Math.round(15*d.expandDuration/.75),1,50),
    brightness:clamp(d.numberBrightness*.5*d.centerBrightness,0,300),
    vignette:clamp((d.centerBrightness-d.edgeBrightness)*250,0,300),
    // The scene applies custom scanline colors once across all panels.
    scan:useReferenceScanlines(theme.scanlineColor,d.scanLineWidth) ? clamp(d.scanLineStrength*25/.09,0,150) : 0,
    scanSpacing:clamp(Math.round(d.scanLineSpacing/3),1,24),
    grain:clamp(d.noiseStrength*25/.8,0,100),
    finalColumns:clamp(Math.round(d.finalColumns),1,10),
    finalGap:clamp(d.finalColumnGap*229/170,1,960),
    rollSpeed:clamp(d.rollSpeed,0,10),trail:clamp(70*d.motionBlur/1.75,0,200),
    glitch:clamp(75*d.glitchStrength/1.5,0,100),
    tear:clamp(100*d.glitchStrength/1.5,0,100),
    flashBrightness:clamp(d.flashBrightness,0,255),washBrightness:clamp(d.washBrightness,0,255),
    bgColor:theme.backgroundColor==='#000000'?n.bgColor:theme.backgroundColor||n.bgColor,
    textColor:originalInk?n.textColor:theme.numberColor,
    // Custom backgrounds are painted once by the scene, beneath every panel.
    sceneBackground:!!theme.backgroundColor && theme.backgroundColor!=='#000000',
    fonts,theme,sharedGlow:glowAlpha!=null,studio:d};
  if(option.legacy){
    const overrides=c.legacy=option.legacy;
    Object.assign(c,overrides,{introSize:100}); // intro scale is handled by menuEntrance
    if(overrides.fontStyle)c.fonts={...fonts,numberFamily:presetFamily(c.fontStyle)};
    if(overrides.textColor)c.theme={...theme,textColor:c.textColor};
    if(overrides.bgColor)c.sceneBackground=false;
  }
  return c;
}
function panelTarget(owner){
  let p=owner.referencePanel;
  const ratio=owner.panelRatio??1;
  if(p && p.ratio!==ratio && p.ratio<=1 && ratio<=1){
    p.renderer.resize(ratio);
    p.ratio=ratio;
  }
  if(!p||p.ratio!==ratio){
    p?.renderer.dispose();
    const canvas=document.createElement('canvas');
    canvas.width=960*ratio;canvas.height=720*ratio;
    const context=canvas.getContext('2d');
    const renderer=new SignalRenderer(canvas,ratio);
    renderer.paint=(context,value,fallback,bounds)=>owner.paint(context,value,fallback,bounds);
    p=owner.referencePanel={canvas,context,renderer,ratio};
  }
  p.renderer.realtime=owner.realtimeGrid;
  return p;
}
function clearMenu(owner,context,c){
  context.clearRect(0,0,960,720);
  if(!c.sceneBackground){
    context.fillStyle=owner.paint(context,c.bgColor,'#010101',{x:0,y:0,width:960,height:720});
    context.fillRect(0,0,960,720);
  }
}
// Draw into a contiguous row before sampling the panes. Reusing one
// canvas alternately as source and target forces a copy for every cell.
function gridStrip(p,count){
  const {width,height}=p.canvas;
  const strip=p.strip??=document.createElement('canvas');
  if(strip.width!==width*count || strip.height!==height){
    strip.width=width*count;strip.height=height;
  }
  const context=strip.getContext('2d');
  context.setTransform(p.ratio,0,0,p.ratio,0,0);
  const row=(target,paint)=>{
    target.save();
    for(let i=0;i<count;i++){
      paint(target,i);
      target.translate(960,0);
    }
    target.restore();
  };
  const draw=(ctx,i)=>ctx.drawImage(strip,i*width,0,width,height,0,0,720,540);
  return {context,row,draw};
}
export function selectionGrid(owner,panels,options,time,entrance){
  const p=panelTarget(owner),first=settings(owner,panels[0].option);
  if(first.trail && first.rollSpeed)p.renderer.prepareGrid(first,panels);
  first.entrance=entrance;
  const menu=prepareSelection(Math.max(0,time),options,first,false,p.stamps??=[]);
  // Before the press every pane displays exactly the same menu.
  if(menu.shared){
    clearMenu(owner,p.context,first);
    menu.draw(p.context,panels[0].option.id);
    return ctx=>ctx.drawImage(p.canvas,0,0,720,540);
  }
  const {context,row,draw}=gridStrip(p,panels.length);
  // Motion is sampled at 30Hz. Reuse the image at higher playback rates
  // and throughout the press plateau, but never across a style or text edit.
  const key=JSON.stringify([p.ratio,Math.max(15,menu.frame),first,options,panels.map(v=>v.option.id)]);
  if(key!==p.menuKey){
    row(context,(target,i)=>{
      target.save();
      target.beginPath();target.rect(0,0,960,720);target.clip();
      clearMenu(owner,target,first);
      menu.draw(target,panels[i].option.id);
      target.restore();
    });
    p.menuKey=key;
  }
  return draw;
}
export function rollGrid(owner,panels,time){
  const f=Math.round(time*30*1e6)/1e6;
  if(f>=455)return null;
  const first=settings(owner,panels[0].option);
  if(f<164 && first.trail && first.rollSpeed){
    panelTarget(owner).renderer.prepareGrid(first,panels);
  }
  const {theme}=first;
  if(first.brightness!==100 || first.sceneBackground || first.textColor!=='#c8c8c8' || (!first.sharedGlow && hasCustomGlow(theme.glowColor)) ||
    (theme.textColor && theme.textColor!=='#e0e0e0'))return null;
  const titles=panels.map(({option})=>optionText(option));
  const items=titles.map(text=>({...first,...text}));
  // Short and long titles have different falloff until the hold ends.
  if(f>94 && f<197 && items.some(c=>(c.mainText.length>2)!==(first.mainText.length>2)))return null;
  const p=panelTarget(owner);
  p.menuKey=null;
  // Entry cuts alternate F77/F78, exit cuts hold F421. Keep only the
  // unprocessed sheets for the current burst, including on random seeks.
  const frame=Math.floor(f+1e-6);
  const hold=first.glitch>0 ? effects.heldExposure(frame) : null;
  let held;
  if(hold!==null){
    const key=JSON.stringify([hold===421,p.ratio,first,titles]);
    if(p.held?.key!==key)p.held={key,frames:new Map()};
    held=p.held.frames.get(hold);
    if(!held){
      held=p.renderer.rollGrid(hold,items,true);
      if(!held)return null;
      p.held.frames.set(hold,held);
    }
  }else if((frame<78 || frame>90) && (frame<421 || frame>433))p.held=null;
  const draw=f===hold ? held : p.renderer.rollGrid(f,items);
  if(!draw)return null;
  if(!first.glitch || !effects.hasEffects(frame)){
    return (ctx,i)=>draw(ctx,i,720,540);
  }
  if(effects.canBatchEffects(frame,first)){
    // Pack cells horizontally: the vertical channel shifts retain their
    // full padded rows and never read a different panel's pixels.
    const strip=gridStrip(p,items.length);
    strip.row(strip.context,draw);
    effects.apply(strip.context,f/30,first,p.renderer,held ? target=>strip.row(target,held) : null,items.length);
    return strip.draw;
  }
  return (ctx,i)=>{
    draw(p.context,i);
    effects.apply(p.context,f/30,items[i],p.renderer,held ? target=>held(target,i) : null);
    ctx.drawImage(p.canvas,0,0,720,540);
  };
}
function panel(owner,ctx,option,options,time,entrance){
  const p=panelTarget(owner);
  const c=settings(owner,option), frame=Math.round(time*30*1e6)/1e6;
  if(frame<74){
    clearMenu(owner,p.context,c);
    c.entrance=entrance;
    selection(p.context,Math.max(0,frame)/30,options,option.id,c,false);
  }else{
    p.renderer.render(frame,c);
    if(frame<455)effects.apply(p.context,frame/30,c,p.renderer);
  }
  const zoom=frame>=74 ? owner.panelZoom??1 : 1;
  ctx.drawImage(p.canvas,360*(1-zoom),270*(1-zoom),720*zoom,540*zoom);
}
function interference(owner,output,time,effect){
  const d=owner.design;
  if(d.noiseDensity!==120 || d.noiseBlockSize!==30 || d.noiseBandStrength!==.4){
    owner.drawPreRollNoise(output,time);
    owner.pixelContext(output);
  }
  if(effect.glitch){
    output.save();
    output.globalAlpha=Math.min(1,effect.glitch*.4);
    output.drawImage(owner.frame,Math.sin(119*time)*effect.glitch*36,0);
    output.restore();
  }
}
export function distortionSettings(d) {
  // The reference pass already contains the default pulses. Fade in each
  // custom pass independently instead of switching on a full second pulse
  // one slider step away from the reference (or at a keyframe crossing).
  const delta=(key,span)=>Math.abs(d[key]-DEFAULT_DESIGN[key])/span;
  const mix=x=>x>=1 ? 1 : x*x*(3-2*x);
  const chromaticStrength=d.chromaticStrength*mix(Math.max(
    delta('chromaticStrength',.2),delta('chromaticOffset',4),delta('chromaticBandHeight',12)));
  const shakeAmplitude=d.shakeAmplitude*mix(Math.max(
    delta('shakeAmplitude',8),delta('shakeDuration',.06),delta('shakeStart',.2),
    delta('shakeRepeatStart',.2),delta('shakeEdge',.2),delta('shakeShoulder',.2)));
  return chromaticStrength || shakeAmplitude ? {...d,chromaticStrength,shakeAmplitude} : null;
}

export { sourceFor, panel, interference };
