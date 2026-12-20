import {SignalRenderer} from './signal-renderer.js';
import {selection} from './selection.js';
import {defaults} from './signal-settings.js';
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
  return {...n,...text,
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
export function rollGrid(owner,panels,time){
  const f=Math.round(time*30*1e6)/1e6;
  if(f>=455)return null;
  const first=settings(owner,panels[0].option);
  if(f<164 && first.trail && first.rollSpeed){
    panelTarget(owner).renderer.prepareGrid(first,panels);
  }
  if(f<95)return null;
  const {theme}=first;
  if(first.brightness!==100 || first.sceneBackground || first.textColor!=='#c8c8c8' || (!first.sharedGlow && hasCustomGlow(theme.glowColor)) ||
    (theme.textColor && theme.textColor!=='#e0e0e0'))return null;
  const titles=panels.map(({option})=>optionText(option));
  const items=titles.map(text=>({...first,...text}));
  // Short and long titles have different falloff until the hold ends.
  if(f<197 && items.some(c=>(c.mainText.length>2)!==(first.mainText.length>2)))return null;
  const p=panelTarget(owner);
  // Cuts hold the unprocessed F421. Capture the whole grid once instead
  // of rebuilding that same exposure for each panel on every torn frame.
  const frame=Math.floor(f+1e-6);
  const hold=first.glitch>0 && effects.holdsExitFrame(frame);
  if(hold){
    const key=JSON.stringify([p.ratio,first,titles]);
    if(p.held?.key!==key){
      const draw=p.renderer.rollGrid(421,items,true);
      if(!draw)return null;
      p.held={key,draw};
    }
  }else if(frame<421 || frame>433)p.held=null;
  const draw=hold && f===421 ? p.held.draw : p.renderer.rollGrid(f,items);
  if(!draw)return null;
  if(!effects.hasEffects(frame)){
    return (ctx,i)=>draw(ctx,i,720,540);
  }
  return (ctx,i)=>{
    draw(p.context,i);
    effects.apply(p.context,f/30,items[i],p.renderer,hold ? target=>p.held.draw(target,i) : null);
    ctx.drawImage(p.canvas,0,0,720,540);
  };
}
function panel(owner,ctx,option,options,time,entrance){
  const p=panelTarget(owner);
  const c=settings(owner,option), frame=Math.round(time*30*1e6)/1e6;
  if(frame<74){
    p.context.fillStyle=owner.paint(p.context,c.bgColor,'#010101',{x:0,y:0,width:960,height:720});
    p.context.clearRect(0,0,960,720);
    if(!c.sceneBackground)p.context.fillRect(0,0,960,720);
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
  const chromatic=d.chromaticStrength!==.6||d.chromaticOffset!==12||d.chromaticBandHeight!==36;
  const shake=d.shakeAmplitude!==32||d.shakeDuration!==.16||d.shakeStart!==7.5||d.shakeRepeatStart!==16||
    d.shakeEdge!==.2||d.shakeShoulder!==.6;
  if(!(chromatic && d.chromaticStrength) && !(shake && d.shakeAmplitude))return null;
  return {...d,chromaticStrength:chromatic?d.chromaticStrength:0,shakeAmplitude:shake?d.shakeAmplitude:0};
}

export { sourceFor, panel, interference };
