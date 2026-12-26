import * as motion from './studio-motion.js';
import * as symbols from './reel-symbols.js';
import {APP_CONFIG,MOTION,REFERENCE_OFFSET} from './config.js';
import {DEFAULT_DESIGN,validateDesign} from './design.js';
import {ScreenCurve} from './screen-curve.js';
import {createCanvasColorStyle,useReferenceScanlines} from './themes.js';
import {SignalDistortion} from './signal-distortion.js';
export const WIDTH=1920, HEIGHT=1080;
export const VIEWPORTS=Object.freeze({
  '16:9':Object.freeze({width:1920,height:1080}),
  '4:3':Object.freeze({width:1440,height:1080}),
  '1:1':Object.freeze({width:1080,height:1080}),
  '9:16':Object.freeze({width:1080,height:1920})
});
export const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export const numberSettleEnd=(count,design=DEFAULT_DESIGN)=>MOTION.numberSettle+(count-1)*design.settleStagger;
export function getPhase(t,design=DEFAULT_DESIGN,digits=2){return t<design.introDuration?'选项入场':t<MOTION.selectStart?(selectedOptionOpacity(t,design)<1?'选项按下 · 消失再显示':'难度选择'):t<MOTION.expandStart?'选项居中':entryState(t).flash?'展开 · 撕裂反色':t<MOTION.expandStart+design.expandDuration?'展开 · 数字滚入':t<numberSettleEnd(digits,design)?'缓动就位':t<MOTION.rollStart?'稳定显示':t<MOTION.sideStart?'逐渐加速':t<MOTION.sideStart+design.pushDuration?'高位渐入 · 右推':t<MOTION.exitStart?'高速滚动':'故障消隐';}
export const easeInOutQuad=t=>{t=clamp(t,0,1);return t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;};
export function expansionEase(t,design=DEFAULT_DESIGN){
  t=clamp(t,0,1);
  if(t===0||t===1)return t;
  if(design.easingCurve==='quadratic')return easeInOutQuad(t);
  if(design.easingCurve==='sigmoid'){
    const logistic=x=>1/(1+Math.exp(-design.sigmoidSteepness*(x-.5)));
    const low=logistic(0),high=logistic(1);
    return (logistic(t)-low)/(high-low);
  }
  return t<.5?Math.pow(2*t,design.easingPower)/2:1-Math.pow(2*(1-t),design.easingPower)/2;
}
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const modulo=(n,m)=>((n%m)+m)%m;
const noise=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
export function preRollNoise(time){
  const burst=MOTION.noiseBursts.find(([start,end])=>time>=start&&time<end);
  return burst?.[2]??0;
}
export function reelPosition(t){
  const u=Math.max(0,t-MOTION.rollStart);
  return .52*u*u+.06*u*u*u+.035*Math.pow(Math.max(0,u-2),4);
}
export function reelSpeed(t){
  const u=Math.max(0,t-MOTION.rollStart);
  return 1.04*u+.18*u*u+.14*Math.pow(Math.max(0,u-2),3);
}
export function placeSpeedMultiplier(time,place,design=DEFAULT_DESIGN){
  const end=MOTION.rollStart+design.speedConverge,start=Math.min(end-.25,MOTION.rollStart+1.6+place*design.placeStagger);
  const p=smooth((time-start)/(end-start));
  return Math.pow(design.placeRatio,place)+(1-Math.pow(design.placeRatio,place))*p;
}
export function placeReelPosition(time,place,design=DEFAULT_DESIGN){
  if(place===0)return reelPosition(time)*design.rollSpeed;
  const end=Math.max(MOTION.rollStart,time),rampEnd=MOTION.rollStart+design.speedConverge,rampStart=Math.min(rampEnd-.25,MOTION.rollStart+1.6+place*design.placeStagger);
  // Four-point Gaussian integration is exact for each polynomial interval.
  const bounds=[MOTION.rollStart,...[MOTION.rollStart+2,rampStart,rampEnd].filter(x=>x>MOTION.rollStart&&x<end),end].sort((a,b)=>a-b);
  const nodes=[-.8611363115940526,-.3399810435848563,.3399810435848563,.8611363115940526],weights=[.3478548451374538,.6521451548625461,.6521451548625461,.3478548451374538];
  let position=0;
  for(let i=1;i<bounds.length;i++){
    const half=(bounds[i]-bounds[i-1])/2,mid=(bounds[i]+bounds[i-1])/2;
    for(let j=0;j<4;j++){const t=mid+half*nodes[j];position+=half*weights[j]*reelSpeed(t)*placeSpeedMultiplier(t,place,design);}
  }
  return position*design.rollSpeed;
}
export function optionEntrance(time,design=DEFAULT_DESIGN){
  const p=1-Math.pow(1-clamp(time/design.introDuration,0,1),2);
  return {spread:1+(design.introSpread-1)*(1-p),scale:1+(design.introSize-1)*(1-p),blur:design.introBlur*(1-p),alpha:.78+.22*p};
}
export function selectedOptionOpacity(time,design=DEFAULT_DESIGN){
  // Default press starts at F64, holds through F73 and releases by F76.
  const start=design.pressStart,end=Math.min(MOTION.selectStart,start+design.pressDuration);
  if(time<=start||time>=end)return 1;
  const fade=Math.min(design.pressFade,(end-start)/2);
  const visible=clamp(Math.max(1-(time-start)/fade,1-(end-time)/fade),0,1);
  return design.pressOpacity+(1-design.pressOpacity)*visible;
}
export function optionPositions(time,count,selectedIndex,design=DEFAULT_DESIGN){
  const intro=optionEntrance(time,design);
  const spacing=Math.min(design.optionGap,540/Math.max(1,count-1));
  return Array.from({length:count},(_,index)=>{
    const selected=index===selectedIndex,delay=selected?.22:Math.min(.22,.11*(count-1-Math.abs(index-selectedIndex)));
    const p=easeInOutQuad((time-MOTION.selectStart-delay)/(design.selectDuration-delay));
    const start=360+(index-(count-1)/2)*spacing*intro.spread;
    return {x:selected?start+(360-start)*p:start+(index<selectedIndex?-1:1)*820*p,y:270,selected,exitProgress:selected?0:p,exitExpand:selected?0:easeInOutQuad((time-MOTION.selectStart-delay)/design.exitExpandDuration)};
  });
}
export const expansionProgress=(time,design=DEFAULT_DESIGN)=>expansionEase((time-MOTION.expandStart)/design.expandDuration,design);
export function entryGlitch(time){
  const window=MOTION.flashes.find(([a,b])=>time>=a&&time<b);
  if(!window)return 'none';
  const frame=Math.floor((time-window[0])*30+1e-8);
  const phases=window===MOTION.flashes[0]?['wash','invert','wash','tear','tear','tear','tear','tear']:['tear','tear','tear','invert','invert','invert','invert','invert','wash'];
  return phases[Math.min(frame,phases.length-1)];
}
export function entryState(time){
  return {visible:time>=MOTION.numberAppear,flash:entryGlitch(time)!=='none'};
}
export function labelPositions(time,design=DEFAULT_DESIGN){
  const p=easeInOutQuad((time-MOTION.rollStart)/design.labelExitDuration);
  return {left:design.labelLeft-design.labelExitLeft*p,right:design.labelRight+design.labelExitRight*p};
}
export const reelPitch=(scaleY,design=DEFAULT_DESIGN)=>Math.max(design.rowPitch,270+(design.numberSize*.72+Math.max(8,design.numberGlowRadius*6))/2*scaleY+4);
function rawEntryPosition(column,time,design){
  const remaining=14/reelPitch(column.scaleY,design);
  let entrance;
  if(time<MOTION.flashEnd){
    const p=clamp((time-MOTION.flashes[0][0])/(MOTION.flashEnd-MOTION.flashes[0][0]),0,1);
    entrance=-remaining-(column.entryDistance-remaining)*Math.pow(1-p,column.entryPower);
  }else{
    const p=clamp((time-MOTION.flashEnd)/(MOTION.numberSettle-MOTION.flashEnd),0,1);
    entrance=-remaining*Math.pow(1-p,3);
  }
  return entrance;
}
function smoothEarlier(a,b,width){
  const k=Math.min(width,Math.max(Math.abs(a),Math.abs(b)));
  if(k===0)return 0;
  const h=Math.max(k-Math.abs(a-b),0)/k;
  return Math.min(a,b)-h*h*k/4;
}
function orderedEntryPosition(column,time,design){
  if(time>=MOTION.numberSettle+column.entryIndex*design.settleStagger-1e-12)return 0;
  let entrance=rawEntryPosition(column,time,design);
  if(column.primary&&column.entryIndex>0){
    const width=(14/reelPitch(column.scaleY,design))*design.settleWindow/(MOTION.numberSettle-MOTION.flashEnd);
    // Keep the original roll-in until the columns draw level. At that point
    // the right column follows a slightly delayed left trajectory and cannot pass it.
    const index=column.entryIndex-1;
    const earlier={...column,entryIndex:index,entryPower:2+index/(column.entryCount-1),entryDistance:.44+.56*index/(column.entryCount-1)};
    const previous=orderedEntryPosition(earlier,time-design.settleStagger,design);
    entrance=smoothEarlier(entrance,previous,width);
  }
  return entrance;
}
export function columnPosition(column,time,design=DEFAULT_DESIGN){
  return orderedEntryPosition(column,time,design)+placeReelPosition(time,column.place,design);
}
export function numberColumns(value,time,design=DEFAULT_DESIGN){
  const count=value.length,total=Math.max(count,design.finalColumns),progress=easeInOutQuad((time-MOTION.sideStart)/design.pushDuration);
  const leftExtra=total-count,initialScale=Math.min(1,2/count),finalScale=count===1?design.finalWidth/design.singleScale:design.finalWidth;
  const columns=[];
  for(let slot=0;slot<total;slot++){
    const source=slot-leftExtra,primary=source>=0&&source<count;
    const sourceIndex=clamp(source,0,count-1),place=total-1-slot;
    const delay=Math.min(design.pushDuration-.1,Math.max(0,leftExtra-1-slot)*design.revealStagger);
    const opacity=primary?1:smooth((time-MOTION.sideStart-delay)/(design.pushDuration-delay));
    if(!primary&&opacity<=0)continue;
    const gap=design.finalColumnGap,initialX=(sourceIndex-(count-1)/2)*design.numberGap*initialScale,finalX=(slot-(total-1)/2)*gap;
    const x=primary?initialX+(finalX-initialX)*progress:finalX-gap*(1-progress);
    columns.push({initialSymbol:primary?value[sourceIndex]:symbols.alphabet(value[0])[0],initialDigit:primary&&/^[0-9]$/.test(value[sourceIndex])?Number(value[sourceIndex]):0,place,rate:Math.pow(design.placeRatio,place),entryPower:count===1?3:2+sourceIndex/(count-1),entryDistance:count===1?1:.44+.56*sourceIndex/(count-1),entryIndex:sourceIndex,entryCount:count,settleAhead:primary?-sourceIndex*design.settleStagger:0,x,opacity,scaleX:initialScale+(finalScale-initialScale)*progress,scaleY:count===1?design.singleScale:1,primary});
  }
  return columns;
}
export function layoutPanels(options,view,selectedId,{width=WIDTH,height=HEIGHT,columns,spacing=0,page=0,pageSize}={}){
  const active=view==='single'?[options.find(x=>x.id===selectedId)??options[0]]:options;
  const requestedColumns=Number.isInteger(columns)?clamp(columns,1,4):undefined;
  const cols=requestedColumns??(active.length===1?1:active.length<=4?2:active.length<=6?3:4);
  const effectivePageSize=pageSize??Math.max(cols,cols*4),first=Math.max(0,page)*effectivePageSize;
  const visible=active.length>effectivePageSize?active.slice(first,first+effectivePageSize):active;
  const rows=Math.max(1,Math.ceil(visible.length/cols));
  const safeWidth=Math.min(1440,width),safeLeft=(width-safeWidth)/2;
  const availableWidth=Math.max(1,safeWidth-Math.max(0,cols-1)*spacing),availableHeight=Math.max(1,height-Math.max(0,rows-1)*spacing);
  const scale=Math.min(availableWidth/(cols*720),availableHeight/(rows*540));
  const blockHeight=rows*540*scale+(rows-1)*spacing,top=(height-blockHeight)/2;
  return visible.map((option,index)=>{
    const row=Math.floor(index/cols),itemsInRow=Math.min(cols,visible.length-row*cols);
    const rowWidth=itemsInRow*720*scale+(itemsInRow-1)*spacing;
    return {option,index:first+index,scale,x:safeLeft+(safeWidth-rowWidth)/2+(index%cols)*(720*scale+spacing),y:top+row*(540*scale+spacing)};
  });
}
export const panelSelectionOptions=(options,_option)=>options;
function makeCanvas(w,h){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;}

export function createViewportMapping(pixelWidth,pixelHeight,{aspect='16:9',framing='reflow'}={}){
  if(!Object.hasOwn(VIEWPORTS,aspect))throw new Error('画面比例无效。');
  if(!['crop','fit','reflow'].includes(framing))throw new Error('画幅适配方式无效。');
  const logical=framing==='reflow'?VIEWPORTS[aspect]:VIEWPORTS['16:9'];
  const scale=(framing==='crop'?Math.max:Math.min)(pixelWidth/logical.width,pixelHeight/logical.height);
  return Object.freeze({pixelWidth,pixelHeight,logicalWidth:logical.width,logicalHeight:logical.height,scale,offsetX:(pixelWidth-logical.width*scale)/2,offsetY:(pixelHeight-logical.height*scale)/2,aspect,framing});
}

export class SignalRenderer {
  constructor(canvas,{aspect='16:9',framing='reflow'}={}){
    this.canvas=canvas;this.ctx=canvas.getContext('2d');
    if(!this.ctx)throw new Error('当前浏览器无法创建 2D 画布。');
    this.mapping=createViewportMapping(canvas.width,canvas.height,{aspect,framing});
    this.logicalWidth=this.mapping.logicalWidth;this.logicalHeight=this.mapping.logicalHeight;this.pixelScale=this.mapping.scale;
    this.screenCurve=new ScreenCurve();this.curvatureSupported=true;
    this.frame=makeCanvas(canvas.width,canvas.height);this.work=this.frame.getContext('2d');
    this.design={...DEFAULT_DESIGN};this.sceneStyle={};this.sceneStyleSignature='';this.setDesign({});
  }
  mapContext(ctx){const m=this.mapping;ctx.setTransform(m.scale,0,0,m.scale,m.offsetX,m.offsetY);return ctx;}
  pixelContext(ctx){ctx.setTransform(1,0,0,1,0,0);return ctx;}
  logicalRectToPixels(x,y,width,height){const m=this.mapping;return{x:m.offsetX+x*m.scale,y:m.offsetY+y*m.scale,width:width*m.scale,height:height*m.scale};}
  paint(ctx,value,fallback,bounds={x:0,y:0,width:this.canvas.width,height:this.canvas.height}){
    try{return createCanvasColorStyle(ctx,value??fallback,bounds);}catch{return fallback;}
  }
  setSceneStyle(style={}){
    const normalized={theme:style.theme??{},fonts:style.fonts??{}};
    const signature=JSON.stringify(normalized);
    if(signature===this.sceneStyleSignature)return false;
    this.sceneStyle=normalized;this.sceneStyleSignature=signature;return true;
  }
  setDesign(patch){
    const previous=this.design;
    const design=this.design=validateDesign(patch,previous);
    if(['noiseDensity','noiseBlockSize','noiseBandStrength'].some(key=>previous[key]!==design[key]))this.noiseSeed=-1;
    this.signalDistortion??=new SignalDistortion(this.canvas.width,this.canvas.height);
  }
  drawScanlines(output){
    const {scanLineStrength,scanLineSpacing,scanLineWidth}=this.design;
    const color=this.sceneStyle.theme?.scanlineColor;
    if(!scanLineStrength || useReferenceScanlines(color,scanLineWidth))return;
    const key=JSON.stringify([color,scanLineStrength,scanLineSpacing,scanLineWidth]);
    if(this.scanlineKey!==key){
      this.scanlines??=makeCanvas(this.canvas.width,this.canvas.height);
      const scan=this.pixelContext(this.scanlines.getContext('2d'));
      scan.clearRect(0,0,this.canvas.width,this.canvas.height);
      this.mapContext(scan);
      scan.fillStyle=this.paint(scan,color,'rgba(0,0,0,'+scanLineStrength+')',{x:0,y:0,width:this.logicalWidth,height:this.logicalHeight});
      for(let y=0;y<this.logicalHeight;y+=Math.max(1,scanLineSpacing)){
        scan.fillRect(0,y,this.logicalWidth,Math.min(scanLineWidth,scanLineSpacing-1));
      }
      this.scanlineKey=key;
    }
    output.save();
    output.globalCompositeOperation='source-atop';
    output.drawImage(this.scanlines,0,0);
    output.restore();
  }
  panel(ctx,option,allOptions,time){
    const entrance=time<MOTION.numberAppear ? this.menuEntrance(time,option.legacy) : null;
    motion.panel(this,ctx,option,allOptions,time-REFERENCE_OFFSET,entrance);
  }
  menuEntrance(time,legacy){
    const design=legacy ? {...this.design} : this.design;
    if(legacy?.pressDepth!=null)design.pressOpacity=(1000-9*legacy.pressDepth)/1000;
    if(legacy?.introSize!=null)design.introSize=legacy.introSize*1.7/100;
    return {...optionEntrance(time,design),selectedOpacity:selectedOptionOpacity(time,design)};
  }
  drawPreRollNoise(output,time){
    const amount=preRollNoise(time)*this.design.noiseStrength;
    if(!amount)return;
    const seed=Math.floor(time*30),design=this.design;
    if(seed!==this.noiseSeed){
      if(!this.noiseTexture)this.noiseTexture=makeCanvas(this.canvas.width,this.canvas.height);
      const texture=this.mapContext(this.noiseTexture.getContext('2d'));texture.fillStyle='#fff';texture.fillRect(0,0,this.logicalWidth,this.logicalHeight);
      const contentWidth=Math.min(1440,this.logicalWidth),contentLeft=(this.logicalWidth-contentWidth)/2;
      for(let i=0;i<design.noiseDensity;i++){
        const key=seed*1777+i*13,x=contentLeft+noise(key)*contentWidth,y=noise(key+1)*this.logicalHeight;
        const w=design.noiseBlockSize*(.4+noise(key+2)*3),h=design.noiseBlockSize*(.25+noise(key+3)*1.5);
        texture.fillStyle=`rgba(0,0,0,${.15+noise(key+4)*.6})`;texture.fillRect(x,y,w,h);
        texture.fillStyle='rgba(0,0,0,.45)';
        for(let line=0;line<h;line+=3)texture.fillRect(x,y+line,w*noise(key+line+5),1);
      }
      for(let i=0;i<14;i++){
        const key=seed*97+i*7;texture.fillStyle=`rgba(0,0,0,${design.noiseBandStrength*(.3+noise(key))})`;
        texture.fillRect(contentLeft+noise(key+1)*contentWidth*.5,noise(key+2)*this.logicalHeight,Math.min(contentWidth,120+noise(key+3)*600),2+noise(key+4)*18);
      }
      this.noiseSeed=seed;
    }
    this.pixelContext(output);output.globalCompositeOperation='multiply';output.globalAlpha=amount;output.drawImage(this.noiseTexture,0,0);
    output.globalCompositeOperation='source-over';output.globalAlpha=1;
  }
  render(time,options,view='grid',selectedId=options[0].id,scene={}){
    this.setSceneStyle(scene);
    const design=this.design,ctx=this.work,output=this.ctx,t=clamp(scene.signalTime??time,0,APP_CONFIG.duration);
    const effect=scene.beatEffect??{},shake=Number(effect.shake)||0,jump=Number(effect.numberJump)||0;
    const shakeX=shake?Math.sin(time*91.73)*shake*18:0,shakeY=shake?Math.sin(time*67.19+1.7)*shake*12:0;
    const panels=scene.panels??layoutPanels(options,view,selectedId,{width:this.logicalWidth,height:this.logicalHeight,...scene.layout});
    this.pixelContext(ctx);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.clearRect(0,0,this.canvas.width,this.canvas.height);ctx.fillStyle=this.paint(ctx,scene.theme?.backgroundColor,'#000');ctx.fillRect(0,0,this.canvas.width,this.canvas.height);
    // One surface per renderer. Use the largest physical panel in the frame
    // so a 4K export draws new ink rather than magnifying a 960 px bitmap.
    const largest=Math.max(0,...panels.map(({scale})=>scale));
    this.realtimeGrid=!!scene.realtime && panels.length>1;
    const ratio=largest*this.pixelScale*.75;
    // Playback only needs the physical size of a grid cell. Paused frames
    // and exports retain the full-resolution sampling.
    this.panelRatio=this.realtimeGrid
      ? clamp(Math.ceil(ratio*8)/8,.25,1)
      : clamp(Math.ceil(ratio*4)/4,1,4);
    this.mapContext(ctx);ctx.translate(shakeX,shakeY);
    // Legacy panels may have different palettes, reel clocks or spacing.
    const batch=this.realtimeGrid && !panels.some(({option})=>option.legacy) && (t<MOTION.numberAppear
      ? motion.selectionGrid(this,panels,options,t-REFERENCE_OFFSET,this.menuEntrance(t))
      : motion.rollGrid(this,panels,t-REFERENCE_OFFSET));
    if(t<MOTION.blankAt)panels.forEach(({option,x,y,scale,opacity=1,rotation=0},index)=>{
      const transform=scene.optionTransforms?.[option.id]??{};
      ctx.save();ctx.globalAlpha*=clamp((transform.opacity??1)*opacity,0,1);ctx.translate(x+(transform.x??0),y+(transform.y??0)-jump*28);ctx.rotate((rotation+(transform.rotation??0))*Math.PI/180);ctx.scale(scale*(transform.scale??1),scale*(transform.scale??1));
      const places=option.value.length;
      this.panelZoom=panels.length===1 && places>=3 ? clamp(this.logicalWidth/(720*scale),1,places===4?1.32:1.20):1;
      ctx.beginPath();ctx.rect(360-360*this.panelZoom,0,720*this.panelZoom,540);ctx.clip();
      if(batch)batch(ctx,index);
      else this.panel(ctx,option,panelSelectionOptions(options,option),t);
      ctx.restore();
    });
    this.pixelContext(output);output.globalCompositeOperation='source-over';output.globalAlpha=1;
    output.clearRect(0,0,this.canvas.width,this.canvas.height);
    output.drawImage(this.frame,0,0);
    motion.interference(this,output,t,effect);
    const entranceGlitch=entryGlitch(t);
    const rgb=clamp(Number(effect.rgbSplit)||0,0,1);
    if(rgb){output.save();output.globalCompositeOperation='screen';output.globalAlpha=.22*rgb;output.filter='sepia(1) saturate(8) hue-rotate(125deg)';output.drawImage(this.frame,Math.max(1,8*this.pixelScale*rgb),0);output.filter='sepia(1) saturate(8) hue-rotate(300deg)';output.drawImage(this.frame,-Math.max(1,8*this.pixelScale*rgb),0);output.restore();}
    this.drawScanlines(output);
    if(typeof scene.drawLayers==='function')scene.drawLayers({ctx:output,time,pixelWidth:this.canvas.width,pixelHeight:this.canvas.height,mapping:this.mapping});
    const flash=clamp(Number(effect.flash)||0,0,1);if(flash){output.fillStyle=`rgba(255,255,255,${flash*.42})`;output.fillRect(0,0,this.canvas.width,this.canvas.height);}
    const distortion=motion.distortionSettings(design);
    if(distortion)this.signalDistortion.apply(this.canvas,output,t,distortion,entranceGlitch,this.pixelScale);
    if(t>MOTION.fadeStart){output.fillStyle=`rgba(0,0,0,${smooth((t-MOTION.fadeStart)/.12)})`;output.fillRect(0,0,this.canvas.width,this.canvas.height);}
    this.curvatureSupported=design.screenCurve!=='curved'||this.screenCurve.apply(this.canvas,output,design.screenCurvature);
  }
  dispose(){
    this.referencePanel?.renderer.dispose();
    this.referencePanel=null;
    this.screenCurve.dispose();
    this.signalDistortion?.dispose();
    for(const canvas of [this.canvas,this.frame,this.scanlines,this.noiseTexture]){
      if(canvas){canvas.width=1;canvas.height=1;}
    }
  }
}
