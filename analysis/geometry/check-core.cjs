const fs=require('fs'),vm=require('vm'),assert=require('assert');
const {createCanvas,GlobalFonts}=require(require.resolve('@napi-rs/canvas',{paths:[process.cwd(),require('node:path').join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]}));
for(const weight of ['Light','ExtraBold'])GlobalFonts.registerFromPath('assets/Saira-'+weight+'.ttf','Saira');
global.document={createElement:()=>createCanvas(1,1)};global.window={};
for(const file of ['reel-symbols.js','selection.js','motion-data.js','signal-renderer.js','reference-effects.js']){
 vm.runInThisContext(fs.readFileSync(file,'utf8'),{filename:file});
}
const out=createCanvas(960,720),ctx=out.getContext('2d'),renderer=new window.SignalCore.SignalRenderer(out);
const options=['EZ','HD','IN','AT'].map((id,i)=>({id,label:id,value:['10','14','17','18'][i]}));
function render(f,id='AT',patch={}){
 const c={numberSize:320,numberGap:225,fontStyle:'heavy',textColor:'#c8c8c8',bgColor:'#010101',glow:60,grain:25,flash:65,glitch:75,trail:70,sourcePreset:id,mainText:options.find(v=>v.id===id).value,rollText:'',leftText:'<'+id,rightText:'>',...patch};
 if(f<74){
   ctx.fillStyle=c.bgColor;ctx.fillRect(0,0,960,720);
   window.SignalSelection.selection(ctx,f/30,options,id,c,false);
 }else{
   renderer.render(f,c);
   if(f<455)window.ReferenceEffects.apply(ctx,f/30,c,renderer);
 }
 return out;
}
module.exports=render;
if(require.main===module){
 console.log(Object.keys(window));
 for(const id of ['AT','IN','HD','EZ']){
   const frames=id==='AT'?[0,31,39,64,73,74,75,77,79,82,85,90,95,110,120,155,164,180,190,210,230,240,250,260,270,280,290,300,310,320,330,340,350,360,370,380,390,400,410,420,430,440,444,450,455,460]:[120,190,240,270,300,330,380];
   for(const f of frames){
     const t=performance.now();render(f,id);
     if(id==='AT')console.log(f,Math.round(performance.now()-t));
     fs.writeFileSync('analysis/geometry/out'+id+f+'.png',out.toBuffer('image/png'));
   }
 }
}
