import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas,GlobalFonts} from '@napi-rs/canvas';
import {DEFAULT_DESIGN,validateDesign} from '../dist/design.js';
import {validateOption} from '../dist/config.js';
import {normalizeKeyframe} from '../dist/keyframes.js';
import {legacyProject} from '../dist/project-migration.js';
import {createDefaultProject,parseProject,serializeProject} from '../dist/project-model.js';
import {decode} from '../dist/signal-settings.js';
import {createProjectRenderState} from '../dist/project-runtime.js';
import {SignalRenderer} from '../dist/engine.js';
import {distortionSettings,panel} from '../dist/studio-motion.js';
import {BUILTIN_THEME_BY_ID,createCanvasColorStyle} from '../dist/themes.js';
import {createExportRenderer} from '../dist/render-export.js';

globalThis.document={createElement:()=>createCanvas(1,1)};
for(const weight of ['Light','ExtraBold'])GlobalFonts.registerFromPath('dist/assets/Saira-'+weight+'.ttf','ReferenceSaira');
const options=[{id:'ez',label:'EZ',value:'10'},{id:'hd',label:'HD',value:'14'}];
const keyframe=(property,value)=>normalizeKeyframe({id:'kf',time:1,path:'options.ez.'+property,value});
const example=options[0];

test('option and keyframe text share one normalization and length policy',()=>{
  for(const raw of ['－Ａz７','-017','1e3','Ｂ２','-x','-0']){
    const option=validateOption({...example,value:raw});
    assert.equal(keyframe('value',raw).value,option.value);
  }
  for(const [name,raw] of [['value',''],['value','-'],['value','a-b'],['value','-0001'],['value','ABCDE'],
    ['value','!'],['label',' '],['label','A'.repeat(13)],['leftText','A'.repeat(21)],['rightText',12]]){
    assert.throws(()=>validateOption({...example,[name]:raw}));
    assert.throws(()=>keyframe(name,raw));
  }
  assert.equal(keyframe('leftText','').value,'');
});

test('migration never silently chops a valid character or changes a signed number',()=>{
  const old=mainText=>legacyProject({version:2,keys:['AT'],presets:{AT:{mainText}}}).options[0].value;
  assert.equal(old('你好2026'),'2026');
  assert.equal(legacyProject({version:2,keys:['AT'],presets:{AT:{audioMode:'custom'}}}).audio.source,'custom');
  const labeled=leftText=>legacyProject({version:2,keys:['AT'],presets:{AT:{leftText}}});
  assert.throws(()=>labeled('A'.repeat(21)));
  assert.equal(labeled('🎵'.repeat(20)).options[0].leftText,'🎵'.repeat(20));
  assert.equal(old('−Ａz７'),'-Az7');
  for(const raw of ['-1234','ABCDE','00001','-0001','-','ABC!DE','--12','12.5','1+2','1,2','A!B'])assert.throws(()=>old(raw),/无损/);
});

test('out-of-bounds label intensity cannot reach a render loop, including via keyframes',()=>{
  for(const value of [1e100,1e20,-1,Infinity,NaN]){
    assert.throws(()=>validateDesign({labelGlowStrength:value}));
    assert.throws(()=>normalizeKeyframe({id:'bad',path:'design.labelGlowStrength',time:0,value}));
  }
  assert.equal(validateDesign({labelGlowStrength:4}).labelGlowStrength,4);
});

test('legacy preset controls and per-panel overrides survive a v2 round trip',()=>{
  const input={version:2,keys:['EZ','AT'],selected:'AT',presets:{
    EZ:{mainText:'9',rollText:'ab',labelY:13,labelExit:169,flash:15,tear:31,numberSize:260,rollSpeed:2},
    AT:{mainText:'18',rollText:'XYZ',textColor:'#eeaa11',bgColor:'#010203',fontStyle:'mono',
      labelLeft:-40,labelRight:24,pressDepth:0,haloHeight:140,gatherTime:36,expandTime:18,
      introSize:90,vignette:75,inversion:20,tear:55,flash:32,ending:'hold',speed:1.5}
  }};
  const project=parseProject(serializeProject(legacyProject(input)));
  assert.equal(project.theme.colors.number,'#eeaa11');
  assert.equal(project.theme.colors.background,'#010203');
  assert.equal(project.typography.number.family,'Consolas');
  assert.equal(project.design.pressOpacity,1);
  assert.equal(project.design.labelLeft,30);
  assert.equal(project.design.labelRight,678);
  const back=decode(project);
  for(const key of input.keys)for(const [field,value] of Object.entries(input.presets[key])){
    assert.equal(back.presets[key][field],value,key+'.'+field);
  }
  const state=createProjectRenderState(project,6);
  const session={...owner(),design:state.design,sceneStyle:state.scene};
  draw(session,116,state.options[0]);
  const ez=session.referencePanel.renderer.type;
  assert.equal(ez.numberSize,260);
  assert.equal(ez.labelY,13);
  assert.equal(ez.rollText,'ab');
  assert.equal(ez.fonts.numberFamily,'Saira');
  draw(session,116,state.options[1]);
  assert.equal(session.referencePanel.renderer.type.rollText,'XYZ');
  assert.equal(session.referencePanel.renderer.type.tear,55);
});

test('legacy palette endpoints and integer conversion residuals survive migration',()=>{
  const input={keys:['AT'],presets:{AT:{labelLeft:2,labelSize:18,finalGap:208,
    textColor:'#ffffff',bgColor:'#000000',glitch:30,flash:42}}};
  const migrated=parseProject(serializeProject(legacyProject(input)));
  assert.deepEqual(decode(migrated).presets.AT,decode(input).presets.AT);
  assert.ok(!legacyProject({keys:['AT'],presets:{AT:{}}}).options[0].legacy);
});

test('distortion controllers approach the reference continuously from both directions',()=>{
  assert.equal(distortionSettings(DEFAULT_DESIGN),null);
  for(const key of ['chromaticStrength','chromaticBandHeight','chromaticOffset','shakeAmplitude',
    'shakeDuration','shakeStart','shakeRepeatStart','shakeEdge','shakeShoulder']){
    for(const sign of [-1,1]){
      const result=distortionSettings({...DEFAULT_DESIGN,[key]:DEFAULT_DESIGN[key]+sign*1e-6});
      assert.ok(Math.abs(result?.shakeAmplitude??0)<1e-5,key);
      assert.ok(Math.abs(result?.chromaticStrength??0)<1e-5,key);
    }
  }
  const shake=distortionSettings({...DEFAULT_DESIGN,shakeAmplitude:40});
  assert.equal(shake.shakeAmplitude,40);
  assert.equal(shake.chromaticStrength,0);
  const color=distortionSettings({...DEFAULT_DESIGN,chromaticStrength:1});
  assert.equal(color.shakeAmplitude,0);
  assert.equal(color.chromaticStrength,1);
});

test('narrow all-panel layouts keep all 16 options visible and diagnose low readability',()=>{
  const items=Array.from({length:16},(_,i)=>({...example,id:String(i)}));
  const p=createDefaultProject({options:items,layout:{mode:'grid',spacing:240},preview:{aspect:'9:16',framing:'crop',view:'grid'}});
  const {layout}=createProjectRenderState(p,1);
  assert.equal(layout.visibleCount,16);
  assert.ok(layout.panels.every(item=>item.scale>0));
  assert.ok(layout.diagnostics.some(d=>d.code==='panel-too-small'&&!d.message.includes('显式')));
});

const owner=()=>({design:{...DEFAULT_DESIGN},sceneStyle:{},paint:(ctx,color,fallback,bounds)=>createCanvasColorStyle(ctx,color??fallback,bounds)});
const capture=createCanvas(960,720);
const target=capture.getContext('2d');
target.scale(4/3,4/3);
function draw(renderer,frame,option=example){
  target.clearRect(0,0,720,540);
  panel(renderer,target,option,[option],frame/30,null);
  return Buffer.from(capture.data());
}
test('subframe freeze is independent of seeking, the first exposure and the previous option',()=>{
  for(const frame of [79,86,421]){
    const direct=draw(owner(),frame+.5);
    const session=owner();
    draw(session,frame-1,options[1]);
    draw(session,frame+.25);
    assert.ok(draw(session,frame+.5).equals(direct));
    draw(session,frame+4);
    assert.ok(draw(session,frame+.5).equals(direct));
  }
});
test('the normalized original palette keeps the same exposure and scanlines as the preset',()=>{
  const project=createDefaultProject({layout:{mode:'focus',selectedId:'at'},preview:{view:'single',selectedId:'at'}});
  const canvas=createCanvas(1280,720),engine=new SignalRenderer(canvas);
  const {glow,scanline}=BUILTIN_THEME_BY_ID.original.colors;
  function render(f,colors){
    const a=createProjectRenderState(project,f/30);
    engine.setDesign({...a.design,screenCurve:'flat'});
    engine.render(a.signalTime,a.options,a.view,a.selectedId,{...a.scene,theme:{...a.scene.theme,...colors}});
    return Buffer.from(canvas.data());
  }
  try{
    for(const f of [75,155,156,157,193,314,439]){
      const reference=render(f,{glowColor:glow,scanlineColor:scanline});
      assert.ok(render(f).equals(reference),'preset changed at Studio F'+f);
    }
    const normal=render(157);
    assert.ok(!render(157,{glowColor:'rgba(255, 60, 60, 0.85)'}).equals(normal));
    assert.ok(!render(157,{scanlineColor:'#00ff00'}).equals(normal));
  }finally{engine.dispose();}
});

test('transparent panels never accumulate previous panels or previous renders',()=>{
  for(const backgroundColor of ['rgba(0,0,0,0)','rgba(60,90,120,0.5)']){
    const canvas=createCanvas(960,540);
    const renderer=new SignalRenderer(canvas);
    renderer.setDesign({screenCurve:'flat'});
    const scene={theme:{backgroundColor,scanlineColor:'rgba(0,0,0,0.09)'}};
    const frame=()=>{renderer.render(6.4,options,'grid','ez',scene);return Buffer.from(canvas.data());};
    const first=frame();
    renderer.render(4.8,[{...example,value:'ABC'}],'single','ez',scene);
    assert.ok(frame().equals(first));
    assert.ok(Math.abs(first[3]-(backgroundColor.endsWith('0)')?0:128))<=1);
    const single=owner();single.sceneStyle=scene;
    for(const f of [10,79.5,120,164,240]){
      const a=draw(single,f);
      draw(single,f+1,options[1]);
      assert.ok(draw(single,f).equals(a),'revisit F'+f);
    }
    renderer.dispose();
  }
});

test('opening, static and rolling phases respect sides, font family and independent glow',()=>{
  for(const f of [10,129,240]){
    const normal=draw(owner(),f);
    for(const patch of [{leftText:''},{rightText:'END'},{leftText:'',rightText:''}]){
      assert.ok(!normal.equals(draw(owner(),f,{...example,...patch})));
    }
    for(const style of [{fonts:{textFamily:'serif'}},{theme:{textColor:'#ff0000'}},{theme:{glowColor:'#33ff44'}}]){
      const custom=owner();custom.sceneStyle=style;
      assert.ok(!normal.equals(draw(custom,f)));
    }
  }
  const custom=owner();
  custom.sceneStyle={theme:{glowColor:'#33ff44'}};
  assert.ok(!draw(custom,360).equals(draw(owner(),360)));
});

test('all 62 symbols and the minus stay resident across two mixed-alphabet passes',()=>{
  const session=owner();
  draw(session,120);
  const {renderer}=session.referencePanel;
  const alphabet=Array.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz−');
  const first=alphabet.map(ch=>renderer.glyph(ch));
  alphabet.forEach((ch,i)=>assert.equal(renderer.glyph(ch)===first[i],true));
  assert.equal(renderer.glyphs.size,63);
  const label=renderer.glyph('<EZ',true);
  renderer.setDesign({...renderer.type,labelGlow:1.75});
  assert.notEqual(renderer.glyph('<EZ',true)===label,true);
  alphabet.forEach((ch,i)=>assert.ok(renderer.glyph(ch)===first[i]));
  const changedLabel=renderer.glyph('<EZ',true);
  const released=[];
  renderer.previewShutter={release:sum=>released.push(sum)};
  const oldest=renderer.glyphs.values().next().value;
  oldest.sum=new Uint32Array(1);
  renderer.glyph('extra');
  assert.equal(released[0],oldest.sum);
  const remaining=renderer.glyphs.values().next().value;
  remaining.sum=new Uint32Array(2);
  renderer.setDesign({...renderer.type,numberWeight:800});
  assert.ok(released.includes(remaining.sum));
  assert.ok(renderer.glyph('<EZ',true)===changedLabel);
  assert.ok(renderer.glyph('1')!==first[1]);
});

test('4K export creates a physical 2880 by 2160 single panel and higher resolution glyphs',t=>{
  const project=createDefaultProject({options:[example],design:{screenCurve:'flat'},preview:{view:'single',selectedId:'ez'},layout:{mode:'focus',selectedId:'ez'}});
  const drawPanel=SignalRenderer.prototype.panel;
  let panel;
  t.mock.method(SignalRenderer.prototype,'panel',function(...args){
    drawPanel.apply(this,args);
    panel=this.referencePanel;
  });
  const renderer=createExportRenderer({project,aspect:'16:9',quality:'4k'});
  try{
    renderer.render(6.4);
    assert.equal(renderer.canvas.width,3840);
    assert.equal(panel.canvas.width,2880);
    assert.equal(panel.canvas.height,2160);
    const sprite=panel.renderer.glyphs.get('1');
    assert.equal(sprite.canvas.width,sprite.w*3);
    assert.ok(renderer.canvas.data().some((v,i)=>i%4===0&&v>100));
  }finally{renderer.dispose();}
});

test('grid playback falls back without WebGL and cannot alter paused or single renders',()=>{
  const canvas=createCanvas(960,540);
  const engine=new SignalRenderer(canvas);
  const project=createDefaultProject({layout:{mode:'grid'},preview:{view:'grid'}});
  const a=createProjectRenderState(project,12);
  engine.setDesign({...a.design,screenCurve:'flat'});
  const render=realtime=>{
    engine.render(a.signalTime,a.options,a.view,a.selectedId,{...a.scene,realtime});
    return Buffer.from(canvas.data());
  };
  try{
    const reference=render(false);
    const live=render(true);
    assert.ok(engine.realtimeGrid);
    assert.ok(engine.referencePanel.renderer.previewShutter.failed);
    assert.ok(live.some((v,i)=>i%4===0 && v>100));
    assert.ok(render(false).equals(reference));
    engine.render(12,options,'single','ez',{realtime:true});
    assert.equal(engine.realtimeGrid,false);
    assert.ok(render(false).equals(reference));
  }finally{engine.dispose();}
});

// Studio's first 64 frames precede the calibrated panel clock.
const pixel=(data,x,y)=>data[4*(960*y+x)];
const at={id:'at',label:'AT',value:'18'};
test('F193 separates wide letters, masks idle neighbors and leaves labels independently lit',()=>{
  const session=owner();
  session.design.numberGlowStrength=0;
  for(const value of ['WW','MM','ww','mm']){
    const data=draw(session,193-64,{...at,value});
    for(let y=240;y<480;y+=4){
      for(let x=470;x<=475;x++)assert.ok(pixel(data,x,y)<30,value+' at '+x+','+y);
    }
  }
  session.design.rowPitch=200;
  for(const value of ['8','18','123','1234']){
    const data=draw(session,193-64,{...at,value});
    for(let x=100;x<860;x+=5)for(const y of [24,64,656,696])assert.ok(pixel(data,x,y)<30,value);
  }
  session.design.numberBrightness=0;
  const data=draw(session,193-64,at);
  assert.ok(pixel(data,326,378)<10);
  assert.ok(data.some((v,i)=>i%4===0 && i/4%960<180 && v>80));
});

test('F414 custom white glow retains calibrated edge exposure',()=>{
  const session=owner(),normal=draw(session,414-64,at);
  session.sceneStyle.theme={glowColor:'rgba(255,255,255,0.84)'};
  const custom=draw(session,414-64,at);
  let delta=0,count=0;
  for(let y=0;y<720;y+=4)for(let x=0;x<960;x+=4){
    if(x>=160 && x<800)continue;
    delta+=Math.abs(pixel(custom,x,y)-pixel(normal,x,y));
    count++;
  }
  assert.ok(delta/count<3);
});

test('enlarged singles have no idle neighbors at normal pitch but still roll',()=>{
  const session=owner();
  session.design.singleScale=2.5;
  session.design.numberGlowStrength=0;
  for(const value of ['8','Z','-8']){
    const option={...at,value};
    const data=draw(session,129,option);
    for(const y of [12,32,688,708])for(let x=140;x<820;x+=6){
      assert.ok(pixel(data,x,y)<30,value+' at '+x+','+y);
    }
    const rolling=draw(session,245,option);
    assert.ok(!rolling.equals(data));
  }
});

test('actual panel lighting scales all color stops and retains transparent red without gray',()=>{
  const session=owner();
  session.design.numberGlowStrength=0;
  function render(numberColor,brightness=200){
    session.design.numberBrightness=brightness;
    session.sceneStyle.theme={numberColor};
    return draw(session,129,at);
  }
  assert.ok(render('#f48').equals(render('#ff4488')));
  for(const color of ['#f48','rgb(255,68,136)',...['rgb','cyber-neon'].map(id=>BUILTIN_THEME_BY_ID[id].colors.number)]){
    assert.ok(pixel(render(color),326,378)>pixel(render(color,60),326,378)*2,color);
  }
  const translucent=render('rgba(255,0,0,0.5)'),offset=4*(378*960+326);
  assert.ok(translucent[offset]>30 && translucent[offset]<150);
  assert.ok(translucent[offset+1]<10 && translucent[offset+2]<10);
});

test('zero effect controls suppress inversion, wash, custom scanlines and unrelated shake',()=>{
  const session=owner();
  session.design.glitchStrength=0;
  for(const frame of [74,93,94,455])assert.ok(pixel(draw(session,frame,at),85,135)<20);
  const canvas=createCanvas(960,540),renderer=new SignalRenderer(canvas);
  const render=patch=>{
    renderer.setDesign({...DEFAULT_DESIGN,screenCurve:'flat',scanLineStrength:0,...patch});
    renderer.render(7.58,[at],'single','at',{theme:{scanlineColor:'rgba(0,0,0,0.09)'}});
    return Buffer.from(canvas.data());
  };
  try{
    const normal=render({});
    assert.ok(render({chromaticStrength:0}).equals(normal));
    assert.ok(render({scanLineWidth:3}).equals(normal));
  }finally{renderer.dispose();}
});

test('Studio F228 retains the warm lift, cyan tail, ghost and narrow scan dropouts',()=>{
  const session=owner();
  const render=()=>draw(session,228-64,at);
  const data=render();
  function channel(x,y,i){
    let sum=0;
    for(let dx=0;dx<30;dx++)sum+=data[4*(960*y+x+dx)+i];
    return sum/30;
  }
  assert.ok(channel(345,70,0)>170 && channel(345,70,1)>22);
  assert.ok(channel(325,380,2)>channel(325,380,1)+12);
  assert.ok(channel(340,465,0)>38);
  const contrast=buf=>pixel(buf,352,250)-pixel(buf,352,251);
  assert.ok(contrast(data)>25);
  session.design.scanLineStrength=0;
  assert.ok(Math.abs(contrast(render()))<6);
  session.design.glitchStrength=0;
  assert.ok(pixel(render(),352,70)<10);
});

test('late reels stretch into the lower edge before the full-speed exposure',()=>{
  const session=owner();
  const frame=draw(session,352,at);
  // The 960 x 720 reference averages 76 in this part of the entering reel.
  let sum=0;
  for(let y=600;y<720;y++)for(let x=168;x<240;x++)sum+=pixel(frame,x,y);
  assert.ok(Math.abs(sum/(120*72)-76)<12);
  const moving=draw(session,383.5,at);
  draw(session,414,at);
  assert.ok(draw(session,383.5,at).equals(moving));
  session.design.motionBlur=0;
  assert.ok(!draw(session,383.5,at).equals(moving));
});
