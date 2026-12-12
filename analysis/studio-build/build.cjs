// Build the upstream Studio as a standalone classic script. Keep the clone
// untouched. Fail on source drift instead of silently losing an adaptation.
const fs=require('node:fs'), path=require('node:path'), esbuild=require('esbuild');
const root=path.resolve(__dirname,'../..'), src=path.join(root,'dist');
const read=file=>fs.readFileSync(path.join(src,file),'utf8').replaceAll('\r\n','\n');
const write=(file,body)=>fs.writeFileSync(path.join(root,file),body);
const files={};
function edit(file,from,to){
  const s=files[file]??read(file);
  if(!s.includes(from))throw Error('Upstream code changed: '+from);
  files[file]=s.replace(from,()=>to);
}
const html='index.html';
edit(html,'<span>选项</span><span>数字</span>','<span>选项</span><span>字母数字 ≤4</span>');
edit(html,'标签|数字','标签|字母数字');
edit(html,'<script type="module" src="studio.js"></script>',[
  '  <script src="reel-symbols.js"></script>',
  '  <script src="signal-settings.js"></script>',
  '  <script src="studio.bundle.js"></script>'
].join('\n'));
edit(html,'<link rel="stylesheet" href="styles.css">','<link rel="stylesheet" href="studio.css">');
edit(html,'<audio id="soundtrack" src="assets/audio.wav"','<audio id="soundtrack"');
const studio='studio.js';
// Use one limit for the content editor, import validation and layout.
edit('config.js','maxOptions: 16','maxOptions: window.SignalSettings.MAX_OPTIONS');
edit('studio-layout.js','MAX_STUDIO_OPTIONS=16','MAX_STUDIO_OPTIONS=window.SignalSettings.MAX_OPTIONS');
edit('studio-layout.js',"for(const candidate of candidates){",
  "for(const candidate of candidates){\n    if(config.mode==='grid' && candidate.capacity<count)continue;");
edit(studio,"$('option-count').textContent="+String.fromCharCode(96)+'${state.options.length} 项'+String.fromCharCode(96)+';',
  "$('option-count').textContent=state.options.length+' / '+APP_CONFIG.maxOptions;");
edit(studio,"$('add-option').disabled=state.options.length>=APP_CONFIG.maxOptions;",
  "$('add-option').disabled=state.options.length>=APP_CONFIG.maxOptions;$('add-option').textContent=$('add-option').disabled?'已达 '+APP_CONFIG.maxOptions+' 项上限':'＋ 添加选项';");
edit(studio,"const $=id=>document.getElementById(id)", "import {originalTrack} from './reference-tracks.js';\nconst $=id=>document.getElementById(id)");
edit(studio,"'assets/audio.wav':source", "originalTrack(state.options,state.selectedId):source");
edit(studio,"rebuildPreviewRenderer();$('timeline').max=", "audio.src=originalTrack(state.options,state.selectedId);\nrebuildPreviewRenderer();$('timeline').max=");
edit(studio,"value.inputMode='numeric';value.maxLength=4;", "value.inputMode='text';value.autocapitalize='off';value.spellcheck=false;value.title='1–4 位英文字母或数字，区分大小写';");
edit(studio,'} 数字'+String.fromCharCode(96), '} 字母或数字'+String.fromCharCode(96));
edit(studio,"input.addEventListener('input',()=>{\n        if(locked)return;",[
  "const editValue=event=>{",
  "        if(locked||event.isComposing)return;",
  "        const clean=window.SignalSymbols.displayText(value.value);",
  "        if(clean!==value.value)value.value=clean;"
].join('\n'));
edit(studio,"      });\n      input.addEventListener('blur',()=>{if(!error.hidden)return;",[
  "      };",
  "      input.addEventListener('input',editValue);",
  "      input.addEventListener('compositionend',editValue);",
  "      input.addEventListener('blur',()=>{if(!error.hidden){error.hidden=true;label.removeAttribute('aria-invalid');value.removeAttribute('aria-invalid');}"
].join('\n'));
edit(studio,'const imported=parseProject(text,{fallback:state.project});',[
  'const input=JSON.parse(text);',
  '  const imported=input?.presets ? legacyProject(input) : migrateClock(parseProject(text,{fallback:state.project}));'
].join('\n'));
edit(studio,'function registerTools(){',fs.readFileSync(path.join(__dirname,'studio-extension.js'),'utf8')+'\nfunction registerTools(){');
edit(studio,'try{\n  renderDesignEditor();await','async function startStudio(){\ntry{\n  renderDesignEditor();await');
edit(studio,'state.ready=true;renderEditor();setView','state.ready=true;restoreLocalProject();renderEditor();setView');
files[studio]+='\n}\nvoid startStudio();\n';
edit('config.js','/^\\d{1,4}$/','/^[A-Za-z0-9]{1,4}$/');
edit('config.js','数字需为 1–4 位非负整数。','请输入 1–4 位数字或英文字母。');
edit('engine.js','initialDigit:primary?Number(value[sourceIndex]):0,',[
  'initialSymbol:primary?value[sourceIndex]:window.SignalSymbols.alphabet(value[0])[0],',
  'initialDigit:primary&&/^[0-9]$/.test(value[sourceIndex])?Number(value[sourceIndex]):0,'
].join(''));
edit('engine.js','modulo(column.initialDigit+whole+k,10)','window.SignalSymbols.symbolAt(column.initialSymbol,whole+k)');
edit('studio-features.js','/^\\d{1,4}$/','/^[a-zA-Z0-9]{1,4}$/');
edit('studio-features.js','行数字需为 1–4 位。','行需为 1–4 位英文字母或数字。');
files['studio-features.js']=files['studio-features.js'].replaceAll('标签|数字','标签|字母数字');

// Relative fetch() is disallowed under file://. Embed the same resources
// for the template registry, original soundtrack and MP4 audio muxer.
const community=Object.fromEntries(fs.readdirSync(path.join(src,'community-templates'))
  .filter(name=>name.endsWith('.json')).map(name=>[name,JSON.parse(read('community-templates/'+name))]));
edit('studio-features.js','await loadCommunityTemplates()', 'await loadCommunityTemplates(async url=>({ok:true,json:async()=>('+JSON.stringify(community)+')[url.pathname.split("/").pop()]}))');
edit('video-export.js',"const AUDIO_URL=new URL('./assets/audio.wav',import.meta.url);","import {originalTrack} from './reference-tracks.js';");

// Integrate calibrated motion at the common renderer boundary. Studio
// preview, template gallery, frame ZIP, GIF and MP4 share this path.
edit(html,'<script src="reel-symbols.js"></script>',[
  'reel-symbols','motion-data','selection','signal-renderer','reference-effects','studio-motion'
].map(name=>'<script src="'+name+'.js"></script>').join('\n  '));
edit(html,'<details class="studio-group" open><summary>颜色主题</summary>',[
  '<details class="studio-group" open><summary>左右标签</summary>',
  '<label class="full-control">编辑选项<select id="side-option"></select></label>',
  '<div class="control-grid"><label>左侧标签<input id="side-left" type="text" maxlength="20" autocomplete="off"></label>',
  '<label>右侧标签<input id="side-right" type="text" maxlength="20" autocomplete="off"></label></div>',
  '<div class="button-row"><button id="side-left-reset" type="button">左侧恢复默认</button><button id="side-right-reset" type="button">右侧恢复默认</button></div>',
  '<p class="advanced-note">默认左侧跟随选项名，右侧显示 &gt;。留空可隐藏对应标签。</p></details>',
  '<details class="studio-group" open><summary>颜色主题</summary>'
].join('\n'));
edit(html,'>字母数字 ≤4</span>', '>字母数字（≤4）</span>');
edit('config.js','return { id: option.id, label, value };',[
  'const result = {id:option.id,label,value};',
  "  for(const key of ['leftText','rightText'])if(typeof option[key]==='string')result[key]=Array.from(option[key]).slice(0,20).join('');",
  "  if(['EZ','HD','IN','AT'].includes(option.sourcePreset))result.sourcePreset=option.sourcePreset;",
  '  return result;'
].join('\n'));
edit('config.js','duration: 17.507845804988662, stillTime: at(4.5)','duration: 17.4, stillTime: 4');
edit('config.js','selectStart:2.93, selectEnd:3.63, expandStart:at(2.12), expandEnd:at(3.42), numberAppear:at(74/30), flashEnd:at(94/30), numberSettle:at(3.55)',
  'selectStart:.5, selectEnd:58/30, expandStart:58/30, expandEnd:85/30, numberAppear:74/30, flashEnd:94/30, numberSettle:110/30');
edit('config.js','[[at(73/30),at(81/30)],[at(85/30),at(94/30)]]','[[74/30,82/30],[86/30,95/30]]');
edit('config.js','rollStart:at(5.9), sideStart:at(8.8), sideEnd:at(11.1), labelExitEnd:at(11.6), exposureStart:at(10), exitStart:16.0, exitEnd:17.42, fadeStart:17.35, blankAt:17.45',
  'rollStart:164/30, sideStart:262/30, sideEnd:358/30, labelExitEnd:321/30, exposureStart:350/30, exitStart:417/30, exitEnd:455/30, fadeStart:455/30, blankAt:457/30');
// Use the original studio layout, option transforms, layer compositor and beat effects.
const engine='engine.js';
function replaceBlock(file,begin,end,body){
  const s=files[file]??read(file),a=s.indexOf(begin),b=s.indexOf(end,a+1);
  if(a<0||b<0)throw Error('Upstream block changed: '+begin);
  edit(file,s.slice(a,b),body);
}
replaceBlock(engine,'  panel(ctx,option,allOptions,time){','  glitchIntensity(time){',
  '  panel(ctx,option,allOptions,time){window.SignalStudioMotion.panel(this,ctx,option,allOptions,time);}\n');
replaceBlock(engine,'    if(t>MOTION.rollStart+.3','    const rgb=clamp(',
  "    output.drawImage(this.frame,0,0);\n    window.SignalStudioMotion.interference(this,output,t,effect);\n    const entranceGlitch=entryGlitch(t);\n");
edit(engine,'    output.drawImage(this.scanlines,0,0);','    if(design.scanLineWidth!==1.5 || scene.theme?.scanlineColor!==\'rgba(0,0,0,0.09)\')output.drawImage(this.scanlines,0,0);');
edit(engine,'this.signalDistortion.apply(this.canvas,output,t,design,entranceGlitch,this.pixelScale);',
  "if(window.SignalStudioMotion.useDistortion(design))this.signalDistortion.apply(this.canvas,output,t,design,entranceGlitch,this.pixelScale);");
edit(engine,'ctx.beginPath();ctx.rect(0,0,720,540);ctx.clip();',
  'this.panelZoom=panels.length===1 && option.value.length>=3 ? clamp(this.logicalWidth/(720*scale),1,option.value.length===4?1.32:1.20):1;ctx.beginPath();ctx.rect(360-360*this.panelZoom,0,720*this.panelZoom,540);ctx.clip();');
edit(engine,'    this.screenCurve.dispose();','    this.referencePanel=null;\n    this.screenCurve.dispose();');
for(const file of ['studio.js','render-export.js']){
  for(const [group,field,weight] of [['number','numberWeight',900],['text','labelWeight',400]]){
    const prefix=file==='studio.js'?'frame.project.typography.'+group:group+'?';
    const condition=prefix+'.weight!=null';
    edit(file,condition,condition+'&&'+prefix+'.weight!=='+weight);
  }
}
edit(studio,'{...option,label:label.value,value:value.value}', '{...state.options[index],label:label.value,value:value.value}');
edit(studio,'function seek(time){','let firstStill=true;\nfunction seek(time){\n  firstStill=false;');
edit(studio,'if(state.time>=projectDuration())state.time=0;', 'if(firstStill||state.time>=projectDuration())state.time=0;firstStill=false;');
edit(studio,"document.fonts.load('400 24px Saira')","document.fonts.load('400 24px Saira'),document.fonts.load('300 32px ReferenceSaira'),document.fonts.load('800 320px ReferenceSaira')");
edit(studio,'function emitProjectChange(){window.dispatchEvent','function emitProjectChange(){syncProjectAudioElement();window.dispatchEvent');
edit('video-export.js','loadOriginalAudio({start,end,settings,projectDuration,signal})','loadOriginalAudio({start,end,settings,projectDuration,signal,options,selectedId})');
edit('video-export.js','fetch(AUDIO_URL,','fetch(originalTrack(options,selectedId),');
replaceBlock('video-export.js','  const source=createWavAudioBufferSlice(bytes,','\n}',[
  '  const codec=new OfflineAudioContext(2,1,44100);',
  '  const buffer=await codec.decodeAudioData(bytes);',
  '  return renderAudioProjectSegment(buffer,{start,end,settings,projectDuration,signal});'
].join('\n'));
edit('video-export.js','loadOriginalAudio({start,end,settings:resolvedAudioSettings','loadOriginalAudio({start,end,options,selectedId,settings:resolvedAudioSettings');

files['studio-features.js']=files['studio-features.js'].replaceAll('原版 audio.wav','原片音轨');
async function build(){
  const options={
    bundle:true,platform:'browser',format:'iife',target:'es2022',charset:'utf8',write:false,
    define:{'import.meta.url':'document.baseURI'},loader:{'.wav':'dataurl','.m4a':'dataurl'},
    plugins:[{name:'studio-overrides',setup(build){
      build.onResolve({filter:/reference-tracks\.js$/},()=>({path:path.join(__dirname,'reference-tracks.js')}));
      build.onLoad({filter:/\.js$/},args=>{
        if(path.dirname(args.path)!==src)return;
        const contents=files[path.basename(args.path)];
        if(contents)return {contents,loader:'js'};
      });
    }}]
  };
  const result=await esbuild.build({...options,entryPoints:[path.join(src,studio)]});
  const code=result.outputFiles[0].text;
  if(/\bimport\(\s*['"]\.\//.test(code))throw Error('Unbundled browser import');
  write('studio.bundle.js','/* Lylighte/signal-replica, MIT. See assets/signal-replica-LICENSE.txt. Includes Mediabunny, see assets/MPL-2.0.txt. */\n'+code);
  write('studio.css',read('styles.css')+'\n'+fs.readFileSync(path.join(__dirname,'studio-additions.css'),'utf8')+'\n');
  write('assets/MPL-2.0.txt',read('vendor/MPL-2.0.txt'));
  write(html,files[html]);
  console.log('Standalone Studio built.');
}
if(require.main===module)build().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={files,src};

