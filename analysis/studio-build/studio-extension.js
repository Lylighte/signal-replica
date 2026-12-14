// Included inside studio.js by build.cjs. Use the upstream project model
// for local persistence too, including keyframes, layers, theme and audio.
const fullProjectKey = 'signal-studio-full-project-v2';
let savingEnabled = false;
function legacyProject(data) {
  const old = window.SignalSettings.decode(data);
  const options = old.keys.map(key => {
    const c = old.presets[key];
    const option={id:key.toLowerCase(), label:Array.from(c.menuText.trim() || key).slice(0,12).join(''),
      value:window.SignalSymbols.displayText(window.SignalSymbols.fromProject(c.mainText)).replace(/^-$/,'') || '0',sourcePreset:c.sourcePreset};
    if(c.leftText!=='<'+c.menuText)option.leftText=c.leftText;
    if(c.rightText!=='>')option.rightText=c.rightText;
    return option;
  });
  const selectedId=old.selected.toLowerCase(), c=old.presets[old.selected];
  const aspect=Object.hasOwn(ASPECTS,old.aspect)?old.aspect:'16:9';
  const design={
    numberSize:Math.round(c.numberSize*400/320),numberWidth:c.numberWidth*1.15/100,
    numberGap:Math.round(c.numberGap*260/225),rowPitch:Math.round(c.rowPitch*300/520),
    numberGlowRadius:Math.round(c.glowRadius*45/17),numberGlowStrength:c.glow*.85/60,
    labelSize:Math.round(c.labelSize*24/32),optionGap:Math.round(c.introGap*105/100),
    finalColumns:c.finalColumns,finalColumnGap:Math.round(c.finalGap*170/229),rollSpeed:c.rollSpeed,
    motionBlur:c.trail*1.75/70,glitchStrength:c.glitch*1.5/75,flashBrightness:c.flashBrightness,
    washBrightness:c.washBrightness,numberBrightness:Math.round(c.brightness*2),
    noiseStrength:c.grain*.8/25,scanLineStrength:c.scan*.09/25,scanLineSpacing:c.scanSpacing*3
  };
  return createDefaultProject({options,design,preview:{view:old.view,selectedId,aspect,framing:'crop'},
    layout:{mode:old.view==='grid'?'grid':'focus',selectedId,aspect,framing:'crop',order:options.map(o=>o.id)},
    audio:{source:c.audioMode==='silent'?'none':'original',volume:c.volume/100}});
}
function restoreLocalProject(){
  try{
    const saved=localStorage.getItem(fullProjectKey);
    const old=localStorage.getItem('signal-motion-lab.v1');
    if(saved)applyProject(migrateClock(parseProject(saved)),'');
    else if(old&&!localStorage.getItem(OPTION_STORAGE_KEY))applyProject(legacyProject(JSON.parse(old)),'已读取旧配置，原片复刻保留各选项的独立参数。');
  }catch(error){announce('上次配置未能恢复：'+error.message);}
  savingEnabled=true;
}
function migratePress(design){
  return design.pressStart===61/30 ? {...design,pressStart:DEFAULT_DESIGN.pressStart} : design;
}
function migrateClock(project){
  project={...project,design:migratePress(project.design)};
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

// Absent fields follow the option name automatically. Empty strings are
// explicit overrides, so either side can be hidden independently.
let previousSelection;
function reflectSides(){
  const picker=$('side-option');
  const id=state.selectedId!==previousSelection ? state.selectedId : picker.value;
  previousSelection=state.selectedId;
  picker.replaceChildren(...state.options.map(o=>new Option(o.label+' · '+o.value,o.id)));
  picker.value=state.options.some(o=>o.id===id)?id:state.selectedId;
  const option=state.options.find(o=>o.id===picker.value);
  if(!option)return;
  $('side-left').value=option.leftText??'<'+option.label;
  $('side-right').value=option.rightText??'>';
}
function editSide(field,value){
  const option=state.options.find(o=>o.id===$('side-option').value);
  if(!option)return;
  if(value===undefined)delete option[field];else option[field]=value;
  state.project=normalizeProject({...state.project,options:state.options});
  customDraft=structuredClone(state.options);
  saveCustomOptions(customDraft);
  draw();emitProjectChange();
}
$('side-option').onchange=()=>{
  if(state.view==='single'||state.view==='focus')setView('single',$('side-option').value);
  else reflectSides();
};
for(const side of ['left','right']){
  const field=side+'Text';
  $('side-'+side).oninput=e=>editSide(field,e.target.value);
  $('side-'+side+'-reset').onclick=()=>editSide(field,undefined);
}
window.addEventListener('signal-project-change',reflectSides);
window.addEventListener('signal-project-change',()=>{
  if(!savingEnabled)return;
  try{localStorage.setItem(fullProjectKey,serializeProject(state.project));}
  catch{announce('浏览器无法保存项目，请使用导出配置。');}
});
