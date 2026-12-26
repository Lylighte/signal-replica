import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {once} from 'node:events';
import {server} from '../../serve.mjs';
import {chromium} from 'playwright';
import {createShareUrl} from '../../dist/share-config.js';
import {createDefaultProject} from '../../dist/project-model.js';

let browser,origin;
before(async()=>{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  origin='http://127.0.0.1:'+server.address().port+'/';
  const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const executablePath=process.env.CHROMIUM_PATH || (existsSync(edge)?edge:undefined);
  browser=await chromium.launch({executablePath,headless:true});
});
after(async()=>{server.close();await browser?.close();});

async function studio(t,{offline=false,hash='',storage={},width=1200,height=800}={}){
  const errors=[];
  const page=await browser.newPage({viewport:{width,height}});
  t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(values=>{
    for(const [key,value] of Object.entries(values))localStorage.setItem(key,value);
  },storage);
  await page.goto(offline?new URL('../../offline/index.html',import.meta.url).href:origin+hash,{timeout:15000});
  await page.waitForFunction(()=>window.ReplicaApp?.getState().ready && document.querySelector('#theme-number'));
  return page;
}

for(const offline of [false,true]){
  test(offline?'file URL with bundled soundtrack and templates':'deployed module entry point',async t=>{
    const page=await studio(t,{offline});
    await page.waitForFunction(()=>document.querySelector('#soundtrack').readyState>=1,null,{timeout:10000});
    const result=await page.evaluate(()=>{
      const app=window.ReplicaApp;
      const input=document.querySelector('.number-input');
      input.value='−Ａz７';
      input.dispatchEvent(new Event('input'));
      app.seek(6.3);
      const ctx=document.querySelector('#scene').getContext('2d');
      const data=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height).data;
      return {value:app.getProject().options[0].value,visible:data.some((v,i)=>i%4===0&&v>95),
        duration:document.querySelector('#soundtrack').duration,
        audio:document.querySelector('#soundtrack').currentSrc.slice(0,64),
        templates:document.querySelectorAll('.template-card').length};
    });
    assert.equal(result.value,'-Az7');
    assert.ok(result.visible);
    assert.ok(result.templates>0);
    assert.ok(Math.abs(result.duration-17.5078458)<.001);
    if(offline)assert.ok(result.audio.startsWith('data:audio/wav;base64,'));
    else assert.equal(result.audio,origin+'assets/audio.wav');
  });
}

test('opening and editing a shared project never rewrites local drafts',async t=>{
  const local=createDefaultProject({options:[{id:'private',label:'LOCAL',value:'-X2'}]});
  const shared=createDefaultProject({options:[{id:'other',label:'SHARED',value:'AB'}]});
  const storage={'signal-studio-full-project-v2':JSON.stringify(local),
    'signal-design-v2':JSON.stringify(local.design),
    'signal-custom-options-v1':JSON.stringify(local.options)};
  const page=await studio(t,{storage,hash:new URL(createShareUrl(shared,origin).url).hash});
  const result=await page.evaluate(keys=>{
    const app=ReplicaApp;
    const label=app.getProject().options[0].label;
    app.setDesign({numberBrightness:120});
    app.setOptions([{id:'other',label:'CHANGED',value:'8'}]);
    document.querySelector('#reset').click();
    return {label,saved:Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)]))};
  },Object.keys(storage));
  assert.equal(result.label,'SHARED');
  assert.deepEqual(result.saved,storage);
});

test('returning to focus retargets both the suggested text and the new keyframe',async t=>{
  const page=await studio(t);
  const result=await page.evaluate(()=>{
    const $=id=>document.getElementById(id);
    const change=(id,v)=>{$(id).value=v;$(id).dispatchEvent(new Event('change'));};
    const app=window.ReplicaApp;
    app.setView('single','at');
    const paths=[];
    for(const toolbar of [true,false]){
      if(toolbar)$('view-grid').click();else change('display-mode','grid');
      change('side-option','in');
      change('keyframe-property','options.selected.leftText');
      if(toolbar)$('view-single').click();else change('display-mode','focus');
      const target=$('side-option').value,suggestion=$('keyframe-value').value;
      $('keyframe-value').value='NEW';
      $('keyframe-add').click();
      paths.push([target,suggestion,app.getProject().timeline.keyframes.at(-1).path]);
      $('keyframe-delete').click();
    }
    app.updateProject({layout:{mode:'focus',selectedId:'ez'}});
    $('keyframe-add').click();
    paths.push([$('side-option').value,$('keyframe-value').value,app.getProject().timeline.keyframes.at(-1).path]);
    return paths;
  });
  assert.deepEqual(result,[...Array(2).fill(['at','<AT','options.at.leftText']),['ez','<EZ','options.ez.leftText']]);
});

test('16-panel playback reuses frozen cuts, invalidates edits and tracks the full-quality frame',async t=>{
  const page=await studio(t);
  const result=await page.evaluate(async()=>{
    const {SignalRenderer}=await import('/engine.js');
    const options=Array.from({length:16},(_,i)=>({id:'o'+i,label:'OPT'+i,value:String(10+i)}));
    const canvas=document.createElement('canvas');
    canvas.width=960;canvas.height=540;
    const renderer=new SignalRenderer(canvas);
    renderer.setDesign({screenCurve:'flat'});
    const render=(frame,realtime=true)=>renderer.render(frame/30,options,'grid','o0',{realtime});
    const pixels=()=>renderer.ctx.getImageData(0,0,canvas.width,canvas.height).data;
    render(8);
    const inner=renderer.referencePanel.renderer,roll=inner.rollGrid.bind(inner),captures=[];
    inner.rollGrid=(frame,items,hold)=>{
      if(hold)captures.push(frame);
      return roll(frame,items,hold);
    };
    const differences=[];
    for(const frame of [8,68,91,143,144,145,150,151]){
      render(frame);
      const live=pixels();
      render(frame,false);
      const still=pixels();
      let error=0;
      for(let i=0;i<live.length;i+=4){
        for(let ch=0;ch<3;ch++)error+=Math.abs(live[i+ch]-still[i+ch]);
      }
      differences.push([frame,error/(live.length*.75)]);
    }
    options[0].value='99';
    render(151);
    renderer.dispose();
    return {captures,differences};
  });
  assert.deepEqual(result.captures,[77,78,77]);
  for(const [frame,error] of result.differences)assert.ok(error<3,'F'+frame+' mean RGB error '+error);
});

test('an explicit F61 press survives project import, export and draft restore',async t=>{
  const page=await studio(t);
  const press=await page.evaluate(()=>{
    ReplicaApp.setDesign({pressStart:61/30});
    ReplicaApp.importSettings(ReplicaApp.exportSettings());
    return JSON.parse(ReplicaApp.exportSettings()).design.pressStart;
  });
  assert.equal(press,61/30);
  await page.reload();
  await page.waitForFunction(()=>window.ReplicaApp?.getState().ready && document.querySelector('#theme-number'));
  assert.equal(await page.evaluate(()=>ReplicaApp.getProject().design.pressStart),61/30);
});

test('side editor target, keyframes at 2 fps and preset isolation',async t=>{
  const page=await studio(t);
  const result=await page.evaluate(()=>{
    const $=id=>document.getElementById(id);
    const change=(id,v)=>{$(id).value=v;$(id).dispatchEvent(new Event('change'));};
    change('preview-fps','2');ReplicaApp.seek(6.49);
    change('side-option','in');change('keyframe-property','options.selected.leftText');
    const suggestion=$('keyframe-value').value;
    $('keyframe-value').value='LEFT';$('keyframe-add').click();
    const project=ReplicaApp.getProject();
    const saved=localStorage.getItem('signal-studio-full-project-v2');
    ReplicaApp.setOptionSource({mode:'preset',presetId:'ez-zero'});
    const locked=$('side-left').disabled;
    $('side-left').value='PRESET';$('side-left').dispatchEvent(new Event('input'));
    ReplicaApp.setDesign({numberBrightness:100});
    const intact=localStorage.getItem('signal-studio-full-project-v2')===saved;
    ReplicaApp.setOptionSource({mode:'custom'});
    return {suggestion,project,restored:ReplicaApp.getProject(),locked,intact};
  });
  assert.equal(result.suggestion,'<IN');
  assert.equal(result.project.timeline.keyframes.at(-1).path,'options.in.leftText');
  assert.equal(result.project.timeline.keyframes.at(-1).time,6);
  assert.ok(result.locked&&result.intact);
  assert.deepEqual(result.restored,result.project);
});

test('mobile transport fits without covering controls',async t=>{
  const page=await studio(t);
  for(const [width,height] of [[320,640],[375,812],[480,800],[600,360],[812,375]]){
    await page.setViewportSize({width,height});
    const overlap=await page.evaluate(()=>{
      const controls=['#play','.time','#timeline','#preview-fps','#preview-frame','#sound','#export-frames'];
      const rects=controls.map(id=>[id,document.querySelector(id)?.getBoundingClientRect()]);
      const issues=[];
      for(const [id,r] of rects){
        if(!r||!r.width||r.left<0||r.right>innerWidth||r.bottom>innerHeight){issues.push([id,r?.x,r?.right]);continue;}
        for(const [other,s] of rects){
          if(id!==other&&s&&Math.min(r.right,s.right)-Math.max(r.left,s.left)>1&&Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top)>1)issues.push([id,other]);
        }
      }
      return issues;
    });
    assert.deepEqual(overlap,[],width+'px '+JSON.stringify(overlap));
  }
});

test('startup preserves malformed drafts, invalid input is reported without truncation',async t=>{
  const key='signal-studio-full-project-v2';
  const page=await studio(t,{storage:{[key]:'{invalid'}});
  const result=await page.evaluate(key=>{
    const input=document.querySelector('.number-input');
    const original=ReplicaApp.getProject().options[0].value;
    input.value='AB-12';
    input.dispatchEvent(new Event('input'));
    return {original,value:ReplicaApp.getProject().options[0].value,invalid:input.getAttribute('aria-invalid'),
      saved:localStorage.getItem(key)};
  },key);
  assert.equal(result.original,result.value);
  assert.equal(result.invalid,'true');
  assert.equal(result.saved,'{invalid');
  const recovered=await page.evaluate(key=>{
    const app=ReplicaApp,warning=document.getElementById('draft-warning');
    app.setDesign({numberBrightness:145});
    try{app.importSettings('{bad');}catch{}
    const protectedDraft=!warning.hidden && localStorage.getItem(key)==='{invalid';
    app.importSettings(app.exportSettings());
    app.setDesign({numberBrightness:162});
    return {protectedDraft,resumed:warning.hidden,saved:JSON.parse(localStorage.getItem(key)).design.numberBrightness};
  },key);
  assert.deepEqual(recovered,{protectedDraft:true,resumed:true,saved:162});
});

test('real browser canvas reproduces a held frame at 120 fps after out-of-order seeks',async t=>{
  const page=await studio(t);
  const equal=await page.evaluate(async()=>{
    const {createExportRenderer}=await import('./render-export.js');
    const {REFERENCE_OFFSET}=await import('./config.js');
    const project=ReplicaApp.getProject();
    project.design.screenCurve='flat';
    project.preview.view='single';
    project.layout.mode='focus';
    const renderer=createExportRenderer({project,aspect:'4:3',resolution:{width:960,height:720},framing:'reflow'});
    const frame=f=>{
      renderer.render(REFERENCE_OFFSET+f/120);
      return renderer.canvas.getContext('2d').getImageData(0,0,960,720).data;
    };
    try{
      const a=frame(79*4+2);
      frame(421*4+1);frame(79*4+1);
      const b=frame(79*4+2);
      return a.some((v,i)=>i%4===0&&v>90)&&a.every((v,i)=>v===b[i]);
    }finally{renderer.dispose();}
  });
  assert.ok(equal);
});

test('16 mixed reels reuse their masks even while the label glow changes',async t=>{
  const page=await studio(t);
  const counts=await page.evaluate(async()=>{
    const {SignalRenderer}=await import('./signal-renderer.js');
    const {REFERENCE_OFFSET}=await import('./config.js');
    const values=['aZ1B','1Qaz','H6yv','A2zp','9R2b','uE12','P5e8','A7x3',
      'y36V','c1Rw','JmL2','bDJ4','3Pvy','06Ny','Ab35','E9zA'];
    const options=values.map((value,i)=>({id:'test'+i,label:'OPT'+i,value}));
    ReplicaApp.setOptions(options);
    ReplicaApp.setView('grid');
    const original=SignalRenderer.prototype.glyph;
    let misses=0;
    const seen=new Set();
    SignalRenderer.prototype.glyph=function(symbol,label){
      if(!label){
        seen.add(symbol);
        if(!this.glyphs.has(symbol))misses++;
      }
      return original.call(this,symbol,label);
    };
    const play=()=>{
      misses=0;
      for(let f=310;f<314;f++)ReplicaApp.seek(REFERENCE_OFFSET+f/30);
      return misses;
    };
    try{
      const cold=play();
      misses=0;
      ReplicaApp.setDesign({labelGlowStrength:1.25});
      const onChange=misses;
      return {cold,onChange,warm:play(),symbols:seen.size};
    }finally{SignalRenderer.prototype.glyph=original;}
  });
  assert.ok(counts.symbols>36);
  assert.ok(counts.cold<=counts.symbols);
  assert.equal(counts.onChange,0);
  assert.equal(counts.warm,0);
});

test('grid playback batches moving masks and pause restores the exact frame',async t=>{
  const page=await studio(t);
  const result=await page.evaluate(async()=>{
    const {SignalRenderer}=await import('./engine.js');
    const {REFERENCE_OFFSET}=await import('./config.js');
    const app=window.ReplicaApp;
    app.setView('grid');
    app.setDesign({screenCurve:'flat'});
    if(app.getState().sound)document.getElementById('sound').click();
    const probe=document.createElement('canvas').getContext('webgl2',{failIfMajorPerformanceCaveat:true});
    const supported=!!probe?.getExtension('EXT_color_buffer_float');
    const ctx=document.getElementById('scene').getContext('2d');
    const read=()=>ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height).data;
    const original=SignalRenderer.prototype.render;
    let current;
    SignalRenderer.prototype.render=function(...args){
      current=this;
      return original.apply(this,args);
    };
    try{
      app.seek(REFERENCE_OFFSET+345/30);
      await app.play();
      for(let i=0;i<12 && !current.realtimeGrid;i++){
        await new Promise(resolve=>requestAnimationFrame(resolve));
      }
      const live=current.realtimeGrid;
      const gpu=current.referencePanel.renderer.previewShutter;
      const columns=gpu?.cols,glError=gpu?.gl?.getError();
      const preview=read();
      app.pause();
      const paused=read(),still=!current.realtimeGrid;
      app.seek(app.previewTime());
      const direct=read();
      let error=0;
      for(let i=0;i<direct.length;i+=4)error+=Math.abs(direct[i]-preview[i]);
      return {supported,columns,live,still,glError,mae:4*error/direct.length,
        visible:preview.some((v,i)=>i%4===0 && v>100),
        exact:paused.every((v,i)=>v===direct[i])};
    }finally{SignalRenderer.prototype.render=original;}
  });
  assert.ok(result.live && result.visible && result.still && result.exact);
  assert.ok(result.mae<2,JSON.stringify(result));
  if(result.supported){
    assert.equal(result.columns,2);
    assert.equal(result.glError,0);
  }
});

test('AT at Studio F157 retains the negative gradient in the digits',async t=>{
  const page=await studio(t);
  const readings=await page.evaluate(()=>{
    const app=window.ReplicaApp;
    app.setView('single','at');
    app.setDesign({screenCurve:'flat'});
    app.seek(157/30);
    const canvas=document.getElementById('scene');
    const ctx=canvas.getContext('2d');
    // Sample small patches inside the strokes, away from antialiased edges.
    const sample=(x,y)=>{
      const k=canvas.height/720;
      const left=Math.round(canvas.width/2+(x-480)*k)-5,top=Math.round(y*k)-5;
      const data=ctx.getImageData(left,top,11,11).data;
      let sum=0;
      for(let i=0;i<data.length;i+=4)sum+=data[i];
      return sum/121;
    };
    const measure=()=>({field:sample(475,136),one:sample(326,378),inside:sample(510,313),outside:sample(734,332)});
    const readings=[measure()];
    for(const glow of ['rgba(255,255,255,0.84)','rgba(255,180,80,0.84)']){
      app.updateProject({theme:{colors:{glow}}});
      readings.push(measure());
    }
    return readings;
  });
  for(const light of readings){
    assert.ok(light.field>200 && light.field<225,JSON.stringify(light));
    assert.ok(light.inside<20 && light.one>light.inside+8 && light.outside>light.one+15,JSON.stringify(light));
  }
});

test('preset playback releases its own file and restores the custom buffer and URL',async t=>{
  const page=await studio(t);
  const result=await page.evaluate(async()=>{
    const app=ReplicaApp,player=document.getElementById('soundtrack');
    const bytes=await (await fetch('./assets/audio.wav')).arrayBuffer();
    const load=name=>app.setCustomAudioFile(new File([bytes],name,{type:'audio/wav'}));
    await load('A.wav');
    const buffer=app.getCustomAudioBuffer(),url=player.src;
    app.setOptionSource({mode:'preset',presetId:'ez-zero'});
    await load('B.wav');
    const changed=app.getCustomAudioBuffer()!==buffer;
    app.setOptionSource({mode:'custom'});
    const restored=app.getCustomAudioBuffer()===buffer && player.src===url && (await fetch(url)).ok;
    app.importSettings(JSON.stringify({version:2,keys:['AT'],presets:{AT:{mainText:'18',audioMode:'custom'}}}));
    return {changed,restored,source:app.getProject().audio.source,missing:!app.getCustomAudioBuffer(),
      prompt:document.getElementById('audio-name').textContent};
  });
  assert.ok(result.changed && result.restored && result.missing);
  assert.equal(result.source,'custom');
  assert.match(result.prompt,/重新选择/);
});

test('rapid timeline scrubbing keeps the fill attached and commits the final frame',async t=>{
  const page=await studio(t);
  const slider=page.locator('#timeline');
  const box=await slider.boundingBox();
  await page.mouse.move(box.x+box.width*.95,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width+50,box.y+40);
  await page.mouse.up();
  const end=await page.evaluate(()=>{
    const app=ReplicaApp,range=document.getElementById('timeline');
    return {value:range.valueAsNumber,time:app.getState().time,duration:app.getProject().timeline.duration};
  });
  assert.equal(end.time,end.duration,JSON.stringify(end));
  const result=await page.evaluate(async()=>{
    const {SignalRenderer}=await import('./engine.js');
    const app=ReplicaApp,range=document.getElementById('timeline');
    const original=SignalRenderer.prototype.render;
    const calls=[];
    SignalRenderer.prototype.render=function(...args){
      calls.push(app.previewTime());
      return original.apply(this,args);
    };
    try{
      const move=value=>{
        range.value=value;
        range.dispatchEvent(new Event('input',{bubbles:true}));
      };
      for(const time of [14,15,16.88,0,13.5])move(time);
      const immediate={count:calls.length,time:app.getState().time,fill:range.style.background};
      await new Promise(requestAnimationFrame);
      move(16.88);
      move(range.max);
      range.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(requestAnimationFrame);
      return {immediate,calls,time:app.getState().time,frame:app.previewTime(),fill:range.style.background};
    }finally{SignalRenderer.prototype.render=original;}
  });
  assert.equal(result.immediate.count,0);
  assert.equal(result.immediate.time,13.5);
  assert.match(result.immediate.fill,/77\.1/);
  assert.deepEqual(result.calls,[13.5,result.frame]);
  assert.equal(result.time,end.duration);
  assert.match(result.fill,/100%/);
});

test('a saved numberSize track from 300 to 301 boots and keeps auto-saving',async t=>{
  const key='signal-studio-full-project-v2';
  const base=createDefaultProject({design:{numberSize:300}});
  const draft=createDefaultProject({
    design:{numberSize:300},
    timeline:{duration:base.timeline.duration,keyframes:[
      {id:'size-start',path:'design.numberSize',time:0,value:300,easing:'linear'},
      {id:'size-end',path:'design.numberSize',time:base.timeline.duration,value:301,easing:'linear'}
    ]}
  });
  const page=await studio(t,{storage:{[key]:JSON.stringify(draft)}});
  const result=await page.evaluate(key=>{
    const app=ReplicaApp,loading=document.getElementById('loading'),warning=document.getElementById('draft-warning');
    const before={ready:app.getState().ready,loadingHidden:loading.hidden,loadingText:loading.textContent,
      warningHidden:warning.hidden,brightness:app.getProject().design.numberBrightness};
    app.seek(4);app.seek(13);
    app.setDesign({numberBrightness:123});
    return {before,afterBrightness:app.getProject().design.numberBrightness,
      savedBrightness:JSON.parse(localStorage.getItem(key)).design.numberBrightness,
      keyframes:JSON.parse(localStorage.getItem(key)).timeline.keyframes.length};
  },key);
  assert.deepEqual(result.before,{ready:true,loadingHidden:true,loadingText:result.before.loadingText,warningHidden:true,brightness:200});
  assert.doesNotMatch(result.before.loadingText,/字体加载失败/);
  assert.equal(result.afterBrightness,123);
  assert.equal(result.savedBrightness,123);
  assert.equal(result.keyframes,2);
});

test('the template library keeps valid templates when a legacy template exceeds new limits',async t=>{
  const key='signal-studio-custom-templates-v1';
  const valid=(await import('../../dist/templates.js')).createTemplateFromProject(createDefaultProject(),{id:'good-template',name:'正常模板'});
  const legacyProject=createDefaultProject();
  legacyProject.design.labelGlowStrength=9;
  const legacy={id:'legacy-template',name:'旧版模板',note:'original-data',project:legacyProject};
  const page=await studio(t,{storage:{[key]:JSON.stringify([legacy,valid])}});
  const before=await page.evaluate(()=>({
    ids:[...document.querySelectorAll('.template-card-select')].map(button=>button.dataset.templateId),
    status:document.getElementById('template-status').textContent,
    stored:JSON.parse(localStorage.getItem('signal-studio-custom-templates-v1'))
  }));
  assert.ok(before.ids.includes('good-template'));
  assert.ok(!before.ids.includes('legacy-template'));
  assert.match(before.status,/1 个旧版或异常模板无法读取/);
  await page.evaluate(()=>{window.prompt=()=> '新保存的模板';document.getElementById('template-save').click();});
  const after=await page.evaluate(async()=>{
    const {loadCustomTemplates}=await import('./templates.js');
    const stored=JSON.parse(localStorage.getItem('signal-studio-custom-templates-v1'));
    return {stored,loaded:loadCustomTemplates(localStorage).map(template=>template.id),
      status:document.getElementById('template-status').textContent};
  });
  assert.deepEqual(after.stored.at(-1),legacy);
  assert.ok(after.stored.some(template=>template.id==='good-template'));
  assert.ok(after.stored.some(template=>template.id.startsWith('custom-')));
  assert.deepEqual(after.loaded.slice(0,2),['good-template',after.stored.find(template=>template.id.startsWith('custom-')).id]);
  assert.match(after.status,/模板已保存在本机/);
});

test('a draft that fails during rendering falls back to a usable editor and stays untouched',async t=>{
  const key='signal-studio-full-project-v2';
  const broken=createDefaultProject({meta:{name:'损坏的草稿'},options:[{id:'bad',label:'BAD',value:'1'}],timeline:{keyframes:[
    {id:'unknown-design',path:'design.notARealField',time:0,value:1,easing:'linear'}
  ]}});
  const original=JSON.stringify(broken);
  const page=await studio(t,{storage:{[key]:original}});
  const result=await page.evaluate(key=>{
    const app=ReplicaApp,loading=document.getElementById('loading'),warning=document.getElementById('draft-warning');
    const before={ready:app.getState().ready,loadingHidden:loading.hidden,loadingText:loading.textContent,
      warningHidden:warning.hidden,warningText:warning.textContent,name:app.getProject().meta.name,stored:localStorage.getItem(key)};
    app.setDesign({numberBrightness:145});
    const after=localStorage.getItem(key);
    app.importSettings(app.exportSettings());
    app.setDesign({numberBrightness:162});
    return {before,after,resumed:warning.hidden,saved:JSON.parse(localStorage.getItem(key)).design.numberBrightness};
  },key);
  assert.equal(result.before.ready,true);
  assert.equal(result.before.loadingHidden,true);
  assert.doesNotMatch(result.before.loadingText,/字体加载失败/);
  assert.equal(result.before.warningHidden,false);
  assert.match(result.before.warningText,/原草稿已保留/);
  assert.notEqual(result.before.name,'损坏的草稿');
  assert.equal(result.before.stored,original);
  assert.equal(result.after,original);
  assert.equal(result.resumed,true);
  assert.equal(result.saved,162);
});
