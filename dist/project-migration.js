import * as settings from './signal-settings.js';
import {normalize,valid} from './reel-symbols.js';
import {ASPECTS} from './editor-data.js';
import {createDefaultProject} from './project-model.js';

// Legacy titles sometimes include a non-reel caption before the digits.
// Never discard a valid letter, digit, leading zero or sign to make it fit.
function legacyValue(raw,key){
  const value=normalize(raw).replace(/^\p{Script=Han}+/u,'');
  if(!valid(value))throw new Error(key+' 的旧标题不能无损转换，请先改为 1–4 个字符，负号仅限开头。');
  return value;
}
export function legacyProject(data) {
  const old = settings.decode(data);
  const selectedId=old.selected.toLowerCase(), c=old.presets[old.selected];
  const aspect=Object.hasOwn(ASPECTS,old.aspect)?old.aspect:'16:9';
  const design={
    numberSize:Math.round(c.numberSize*400/320),numberWidth:c.numberWidth*1.15/100,
    numberGap:Math.round(c.numberGap*260/225),rowPitch:Math.round(c.rowPitch*300/520),
    numberGlowRadius:Math.round(c.glowRadius*45/17),numberGlowStrength:c.glow*.85/60,
    labelSize:Math.round(c.labelSize*24/32),optionGap:Math.round(c.introGap*105/100),
    labelLeft:Math.round(60+c.labelLeft*.75),labelRight:Math.round(660+c.labelRight*.75),
    introSize:c.introSize*1.7/100,pressOpacity:(1000-9*c.pressDepth)/1000,
    selectDuration:c.gatherTime*.85/43,expandDuration:c.expandTime*.75/15,
    edgeBrightness:1-c.vignette/250,
    finalColumns:c.finalColumns,finalColumnGap:Math.round(c.finalGap*170/229),rollSpeed:c.rollSpeed,
    motionBlur:c.trail*1.75/70,glitchStrength:c.glitch*1.5/75,flashBrightness:c.flashBrightness,
    washBrightness:c.washBrightness,numberBrightness:Math.round(c.brightness*2),
    noiseStrength:c.grain*.8/25,scanLineStrength:c.scan*.09/25,scanLineSpacing:c.scanSpacing*3
  };
  const colors={};
  if(c.textColor!=='#c8c8c8')colors.number=colors.text=c.textColor;
  if(c.bgColor!=='#010101')colors.background=c.bgColor;
  const theme=Object.keys(colors).length ? {preset:'custom',colors} : undefined;
  const typography={number:{family:settings.presetFamily(c.fontStyle)}};
  const audio={source:c.audioMode==='silent'?'none':c.audioMode,volume:c.volume/100};
  // Compare with what Studio can actually represent, including integer
  // rounding and the original palette's white/black sentinels. Only keep
  // differences, so matching fields still respond to global design edits.
  const base=settings.studioPreset({design,theme,typography,audio});
  const options = old.keys.map(key => {
    const c = old.presets[key];
    const raw = data.presets[key];
    for(const field of ['menuText','leftText','rightText']){
      if(typeof raw[field]==='string')c[field]=raw[field];
    }
    const option={id:key.toLowerCase(), label:c.menuText.trim() || key,
      value:legacyValue(raw.mainText ?? c.mainText,key),sourcePreset:c.sourcePreset};
    if(c.leftText!=='<'+c.menuText)option.leftText=c.leftText;
    if(c.rightText!=='>')option.rightText=c.rightText;
    const overrides=Object.entries(settings.presetOverrides(c)).filter(([k,v])=>v!==base[k]);
    if(overrides.length)option.legacy=Object.fromEntries(overrides);
    return option;
  });
  return createDefaultProject({options,design,theme,typography,audio,
    preview:{view:old.view,selectedId,aspect,framing:'crop'},
    layout:{mode:old.view==='grid'?'grid':'focus',selectedId,aspect,framing:'crop',order:options.map(o=>o.id)}});
}
export function migrateClock(project){
  // An explicit pressStart (including the former default, F61) is user
  // timing. Missing values already inherit the current default in validateDesign.
  const t=project.timeline;
  // Only migrate the previous unedited short clock. Keep custom timing.
  const old={intro:.5,select:59/30,roll:188/30,stable:96/30,glitch:59/30,exit:3.5};
  if(Math.abs(t.duration-17.4)<1e-7 && Object.entries(old).every(([k,v])=>Math.abs(t.stages[k]-v)<1e-7)
    && !t.keyframes.length && !project.layers.length && project.audio.source==='original'){
    const timeline=createDefaultProject().timeline;
    return {...project,timeline:{...t,duration:timeline.duration,stages:timeline.stages}};
  }
  return project;
}
