/* Bridge the calibrated 960 x 720 animation to the Studio layout and
 * timeline. The same panel callback is used by preview and every export. */
(() => {
  'use strict';
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  function sourceFor(option) {
    return [option.sourcePreset,option.id,option.label].map(s=>String(s).toUpperCase())
      .find(id=>['EZ','HD','IN','AT'].includes(id)) || 'EZ';
  }
  function settings(owner,option) {
    const d=owner.design, {theme={},fonts={}}=owner.sceneStyle;
    const sourcePreset=sourceFor(option);
    const n=window.SignalSettings.defaults(sourcePreset);
    // Preserve original measurements at the Studio defaults. Changing
    // editor units scales the measured trajectories rather than resetting them.
    return {...n,sourcePreset,mainText:option.value,menuText:option.label,
      leftText:option.leftText??'<'+option.label, rightText:option.rightText??'>',
      numberSize:clamp(d.numberSize*.8,12,1600),
      numberWidth:clamp(d.numberWidth*100/1.15,1,500),
      numberGap:clamp(d.numberGap*225/260,12,900),
      rowPitch:clamp(d.rowPitch*520/300,100,3000),
      numberWeight:d.numberWeight,labelWeight:d.labelWeight,
      glow:clamp(d.numberGlowStrength*60/.85,0,200),
      glowRadius:clamp(d.numberGlowRadius*17/45 + (fonts.numberShadow||0),0,64),
      singleScale:clamp(d.singleScale/1.45,.1,4),
      labelSize:clamp(d.labelSize*32/24,1,300),labelMaxWidth:d.labelMaxWidth*176/130,
      labelLeft:(d.labelLeft-60)*4/3,labelRight:(d.labelRight-660)*4/3,
      labelGlow:d.labelGlowStrength/2,labelRadius:d.labelGlowRadius/2+(fonts.textShadow||0),
      exitLeft:d.labelExitLeft/320,exitRight:d.labelExitRight/260,exitDuration:Math.max(.01,d.labelExitDuration/6.64),
      introSize:100*d.introSize/1.7,introGap:100*d.optionGap/105,
      gatherTime:clamp(Math.round(43*d.selectDuration/.85),1,60),
      expandTime:clamp(Math.round(15*d.expandDuration/.75),1,50),
      pressDepth:clamp(100*(1-d.pressOpacity)/.9,0,100),
      brightness:clamp(d.numberBrightness*.5*d.centerBrightness,0,300),
      vignette:clamp((d.centerBrightness-d.edgeBrightness)*250,0,300),
      scan:clamp(d.scanLineStrength*25/.09,0,150),
      scanSpacing:clamp(Math.round(d.scanLineSpacing/3),1,24),
      grain:clamp(d.noiseStrength*25/.8,0,100),
      finalColumns:clamp(Math.round(d.finalColumns),1,10),
      finalGap:clamp(d.finalColumnGap*229/170,1,960),
      rollSpeed:clamp(d.rollSpeed,0,10),trail:clamp(70*d.motionBlur/1.75,0,200),
      glitch:clamp(75*d.glitchStrength/1.5,0,100),
      tear:clamp(100*d.glitchStrength/1.5,0,100),
      flashBrightness:clamp(d.flashBrightness,0,255),washBrightness:clamp(d.washBrightness,0,255),
      bgColor:theme.backgroundColor==='#000000'?n.bgColor:theme.backgroundColor||n.bgColor,
      textColor:theme.numberColor==='#ffffff'?n.textColor:theme.numberColor||n.textColor,
      fonts,theme,studio:d};
  }
  function panel(owner,ctx,option,options,time){
    let p=owner.referencePanel;
    if(!p){
      const canvas=document.createElement('canvas');
      canvas.width=960;canvas.height=720;
      const context=canvas.getContext('2d',{alpha:false});
      const renderer=new window.SignalCore.SignalRenderer(canvas);
      renderer.paint=(context,value,fallback,bounds)=>owner.paint(context,value,fallback,bounds);
      p=owner.referencePanel={canvas,context,renderer};
    }
    const c=settings(owner,option), frame=Math.floor(time*30+1e-6);
    if(frame<74){
      p.context.fillStyle=owner.paint(p.context,c.bgColor,'#010101',{x:0,y:0,width:960,height:720});
      p.context.fillRect(0,0,960,720);
      window.SignalSelection.selection(p.context,frame/30,options,option.id,c,false);
    }else{
      p.renderer.render(frame,c);
      if(frame<455)window.ReferenceEffects.apply(p.context,frame/30,c,p.renderer);
    }
    const zoom=frame>=74 ? owner.panelZoom??1 : 1;
    ctx.drawImage(p.canvas,360*(1-zoom),270*(1-zoom),720*zoom,540*zoom);
  }
  function interference(owner,output,time,effect){
    const d=owner.design;
    if(d.noiseDensity!==120 || d.noiseBlockSize!==30 || d.noiseBandStrength!==.4){
      owner.drawPreRollNoise(output,time+64/30);
      owner.pixelContext(output);
    }
    if(effect.glitch){
      output.save();
      output.globalAlpha=Math.min(1,effect.glitch*.4);
      output.drawImage(owner.frame,Math.sin(119*time)*effect.glitch*36,0);
      output.restore();
    }
  }
  function useDistortion(d) {
    return d.chromaticStrength!==.6||d.chromaticOffset!==12||d.chromaticBandHeight!==36||
      d.shakeAmplitude!==32||d.shakeDuration!==.16||d.shakeStart!==7.5||d.shakeRepeatStart!==16||
      d.shakeEdge!==.2||d.shakeShoulder!==.6;
  }
  window.SignalStudioMotion={sourceFor,panel,interference,useDistortion};
})();

