// DOM and state only. All media, canvas and WebGL calls are stubbed.
const {JSDOM}=require('jsdom');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const noop=()=>{};
const errors=[];
function create(file){
  const dom=new JSDOM(read(file),{url:'https://local.invalid/'+file,runScripts:'outside-only'});
  const w=dom.window, d=w.document;
  Object.assign(w,{structuredClone,TextEncoder,TextDecoder,Response,Request,Blob,fetch,
    matchMedia:()=>({matches:false,addEventListener:noop}),requestAnimationFrame:()=>1,cancelAnimationFrame:noop,
    requestIdleCallback:noop,ResizeObserver:class{observe(){}disconnect(){}}});
  w.console.error=(...args)=>errors.push(args.join(' '));
  w.addEventListener('error',e=>errors.push(e.error?.stack??e.message));
  for(const name of ['play','pause','load'])w.HTMLMediaElement.prototype[name]=async()=>{};
  Object.assign(w.HTMLDialogElement.prototype,{show(){this.open=true;},showModal(){this.open=true;},close(){this.open=false;}});
  d.fonts={ready:Promise.resolve(),load:async()=>[],check:()=>true,add:noop,delete:noop};
  w.HTMLCanvasElement.prototype.getContext=function(type){
    if(type!=='2d')return null;
    const gradient=()=>({addColorStop:noop});
    return this.mock??=new Proxy({canvas:this,filter:'none',createRadialGradient:gradient,createLinearGradient:gradient,
      measureText:()=>({width:80,actualBoundingBoxAscent:65,actualBoundingBoxDescent:5,actualBoundingBoxLeft:40,actualBoundingBoxRight:40}),
      getImageData:()=>({data:new Uint8ClampedArray(4)}),createImageData:()=>({data:new Uint8ClampedArray(4)})},
      {get:(obj,key)=>key in obj?obj[key]:noop});
  };
  return {w,d,load(){for(const script of d.querySelectorAll('script[src]'))w.eval(read(script.getAttribute('src')));}};
}
const wait=()=>new Promise(r=>setTimeout(r,50));
async function check(){
  const {w,d,load}=create('index.html');
  const $=id=>d.getElementById(id);
  w.localStorage.setItem('signal-motion-lab.v1',read('analysis/exported.json'));
  load();await wait();
  if(errors.length)throw Error(errors.join('\n'));
  const api=w.ReplicaApp;
  assert.ok(api && $('loading').hidden,$('form-status').textContent);
  assert.equal(api.getProject().options.at(-1).value,'2026',$('form-status').textContent);
  const original=new JSDOM(read('dist/index.html')).window.document;
  const missing=[...original.querySelectorAll('[id]')].filter(el=>!$(el.id)).map(el=>el.id);
  assert.deepEqual(missing,[]);
  const defaults=JSON.parse(read('dist/default-settings.js').split('DEFAULT_SETTINGS = ')[1].split(';')[0]);
  const fields=Object.keys(defaults.design);
  assert.deepEqual(fields.filter(key=>!$('design-'+key)),[]);
  const tabs=d.querySelectorAll('#studio-tabs button');
  assert.equal(tabs.length,5);
  $('advanced-open').click();
  for(const tab of tabs){tab.click();assert.equal($(tab.dataset.panel).hidden,false);assert.equal(tab.getAttribute('aria-pressed'),'true');}
  $('advanced-close').click();
  const input=d.querySelector('.number-input');
  const type=v=>{input.value=v;input.dispatchEvent(new w.Event('input'));};
  type('-');assert.equal(input.value,'-');
  type('-7');assert.equal(api.getProject().options[0].value,'-7');
  type('-1234');assert.equal(input.value,'-123');
  type('−０１７');assert.equal(input.value,'-017');
  assert.equal(JSON.parse(api.exportSettings()).options[0].value,'-017');
  for(const value of ['-A','-abc','-A1','-Az7']){
    type(value);
    assert.equal(input.value,value);
    assert.equal(JSON.parse(api.exportSettings()).options[0].value,value);
  }
  for(const value of ['-','--42','A-1','-a-','A1-','-1234','-12345']){
    assert.throws(()=>api.setOptions([{id:'bad',label:'BAD',value}]));
  }
  input.value='A中z7-9Z';input.dispatchEvent(new w.Event('input'));
  assert.equal(input.value,'Az79');assert.equal(api.getProject().options[0].value,'Az79');
  assert.ok(Math.abs(api.getProject().timeline.duration-17.507845804988662)<1e-7);
  const pick=id=>{$('side-option').value=id;$('side-option').dispatchEvent(new w.Event('change'));};
  const side=(name,v)=>{$('side-'+name).value=v;$('side-'+name).dispatchEvent(new w.Event('input'));};
  pick('ez');assert.equal($('side-left').value,'<EZ');assert.equal($('side-right').value,'>');
  side('left','HELLO');side('right','右侧');
  input.value='7878';input.dispatchEvent(new w.Event('input'));
  assert.equal(api.getProject().options[0].rightText,'右侧');
  pick('in');assert.equal($('side-left').value,'<IN');assert.equal($('side-right').value,'>');
  side('right','');pick('ez');assert.equal($('side-left').value,'HELLO');
  const seen=[],render=w.SignalCore.SignalRenderer.prototype.render;
  w.SignalCore.SignalRenderer.prototype.render=function(f,c){seen.push([f,c.leftText,c.rightText,c.mainText]);};
  const negatives=[];
  w.ReferenceEffects.apply=(_ctx,time)=>negatives.push(Math.round(time*30));
  const change=(id,v)=>{$(id).value=v;$(id).dispatchEvent(new w.Event('change'));};
  const entrance=[],selection=w.SignalSelection.selection;
  w.SignalSelection.selection=(...args)=>{entrance.push(args[4].entrance);return selection(...args);};
  api.seek(0);assert.equal(seen.length,0);
  const design=api.getProject().design;
  // Capture glyph centres only. F202 at 60 fps maps to selection frame 37.
  function glyphs(options,active,frame){
    const draws=[];
    const output={save:noop,restore:noop,fillRect:noop,drawImage(image,x,y,width,height){
      if(height===48)draws.push({image,x:x+width/2});
    }};
    selection(output,frame/30,options,active,{studio:design,labelGlow:1},false);
    return draws;
  }
  const hd=glyphs([{id:0,label:'HD'}],0,0)[1].image;
  for(let count=2;count<=16;count++){
    const cases=count===4?[[1,1]]:[[0,1],[count-1,-1]];
    if(count>4)cases.push([1,1],[Math.floor(count/2),-1]);
    for(const [active,direction] of cases){
      const options=Array.from({length:count},(_,id)=>({id,label:id===active?'HD':'IN'}));
      const separation=frame=>{
        const row=glyphs(options,active,frame);
        const h=row.findIndex(g=>g.image===hd);
        const i=h-1+direction*4;
        return row[i+3].x-row[i].x;
      };
      const initial=separation(15);
      for(const [frame,extra] of [[30,31.8],[34,94.1],[37,162.3]]){
        assert.ok(Math.abs(separation(frame)-initial-extra)<1e-6,
          'exit spread at frame '+frame+', count '+count+', direction '+direction);
      }
      // Halos keep off-canvas draws alive past the 24px ink radius.
      assert.equal(glyphs(options,active,49).filter(g=>g.x>-24 && g.x<984).length,4);
    }
  }
  console.log('PASS: calibrated character spread and full exit for 2–16 options.');
  assert.equal(entrance.at(-1).scale,design.introSize);
  assert.equal(entrance.at(-1).spread,design.introSpread);
  assert.equal(entrance.at(-1).blur,design.introBlur);
  assert.equal($('preview-frame').value,'0000');
  assert.equal(design.introDuration,.9);
  // The original quadratic ease-out completes 75% of the change at half time.
  change('preview-fps','60');
  for(const tick of [9,18,27,36,45]){
    api.seek(tick/60);
    const remaining=(1-tick/54)**2;
    const current=entrance.at(-1);
    for(const [key,start,end] of [['scale',design.introSize,1],['blur',design.introBlur,0],
      ['spread',design.introSpread,1],['alpha',.78,1]]){
      assert.ok(Math.abs(current[key]-(end+(start-end)*remaining))<1e-6,key+' easing at '+tick);
    }
  }
  change('preview-fps','30');
  api.seek(26/30);assert.ok(entrance.at(-1).scale>1);
  api.seek(27/30);
  assert.equal(entrance.at(-1).scale,1);
  assert.equal(entrance.at(-1).blur,0);
  assert.equal(entrance.at(-1).spread,1);
  assert.equal(design.pressStart,64/30);
  for(const fps of [30,60]){
    change('preview-fps',String(fps));
    for(let tick=61*fps/30;tick<=77*fps/30;tick++){
      api.seek(tick/fps);
      const f=tick*30/fps;
      const depth=Math.max(0,Math.min(1,(f-64)/3,(76-f)/3));
      const expected=1-depth*(1-design.pressOpacity);
      assert.ok(Math.abs(entrance.at(-1).selectedOpacity-expected)<1e-7,'press at '+tick+' / '+fps);
    }
  }
  change('preview-fps','30');
  api.seek(137/30);assert.equal(seen.length,0);
  w.SignalSelection.selection=selection;
  api.seek(138/30);assert.equal(seen.at(-1)[0],74);
  api.seek(139/30);assert.equal($('preview-frame').value,'0139');assert.deepEqual(seen.at(-1),[75,'HELLO','右侧','7878']);
  assert.equal(negatives.at(-1),75);
  api.seek(463/30);assert.equal(seen.at(-1)[0],399);
  change('preview-fps','60');
  assert.equal($('preview-frame').value,'0926');
  change('preview-frame','927');assert.equal(seen.at(-1)[0],399.5);
  $('timeline').dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
  assert.equal($('preview-frame').value,'0926');
  change('preview-fps','500');assert.equal($('preview-fps').value,'165');
  change('preview-fps','30');
  change('preview-frame','99999');assert.equal($('preview-frame').value,'0525');
  api.seek(184/30);type('-017');
  assert.equal(seen.at(-1)[3],'-017');
  type('7878');
  w.SignalCore.SignalRenderer.prototype.render=render;
  api.seek(4);
  $('side-left-reset').click();assert.equal($('side-left').value,'<EZ');
  $('keyframe-value').value='300';$('keyframe-add').click();
  assert.equal(api.getProject().timeline.keyframes.length,1,$('advanced-status').textContent);
  $('layer-add').click();assert.equal(api.getProject().layers.length,1,$('advanced-status').textContent);
  $('batch-variants').value='EX|-Az7\nEZ|-017';$('batch-add-variants').click();
  assert.ok($('batch-list').children.length>=2,$('advanced-status').textContent);
  assert.ok($('template-gallery').children.length);
  const rename=d.querySelector('#option-list .option-row input');
  rename.value='NEW';rename.dispatchEvent(new w.Event('input'));
  assert.equal($('side-left').value,'<NEW');
  assert.equal($('side-right').value,'右侧');
  const audioURL=$('soundtrack').getAttribute('src');
  assert.ok(audioURL.startsWith('data:audio/wav;base64,'));
  assert.ok(Buffer.from(audioURL.split(',')[1],'base64').equals(
    fs.readFileSync(path.resolve(__dirname,'../../dist/assets/audio.wav'))));
  const currentInput=d.querySelector('.number-input');
  currentInput.value='-017';
  currentInput.dispatchEvent(new w.Event('input'));
  const before=JSON.parse(api.exportSettings()); api.importSettings(JSON.stringify(before));
  assert.equal(api.getProject().options[0].value,'-017');
  assert.equal(d.querySelector('.number-input').value,'-017');
  assert.deepEqual(JSON.parse(api.exportSettings()),before);
  const previous=structuredClone(before);
  previous.options[0].value='-0017';
  api.importSettings(JSON.stringify(previous));
  assert.equal(api.getProject().options[0].value,'-017');
  assert.equal(JSON.parse(w.localStorage.getItem('signal-studio-full-project-v2')).layers.length,1);
  assert.equal($('export-format').options.length,3);
  assert.equal(api.getProject().options[0].rightText,'右侧');
  assert.equal(api.getProject().options[2].rightText,'');
  assert.ok(!('leftText' in api.getProject().options[0]));
  api.setView('single','ez');
  const addSideKey=(time,property,expected,text)=>{
    api.seek(time);
    change('keyframe-property','options.selected.'+property);
    assert.equal($('keyframe-value').value,expected);
    $('keyframe-value').value=text;
    $('keyframe-add').click();
    assert.ok(api.getProject().timeline.keyframes.some(k=>k.path==='options.ez.'+property &&
      k.time===time && k.value===text),$('advanced-status').textContent);
  };
  addSideKey(6,'leftText','<NEW','<左');
  addSideKey(6,'rightText','右侧','14>');
  addSideKey(7,'rightText','14>','');
  api.importSettings(api.exportSettings());
  w.SignalCore.SignalRenderer.prototype.render=function(f,c){seen.push([c.leftText,c.rightText]);};
  for(const [time,l,r] of [[179/30,'<NEW','右侧'],[6,'<左','14>'],[7,'<左',''],[5,'<NEW','右侧']]){
    api.seek(time);
    assert.deepEqual(seen.at(-1),[l,r]);
  }
  w.SignalCore.SignalRenderer.prototype.render=render;
  console.log('PASS: independent side text keyframes, empty text and seeking across import.');
  // Count logical panels without rasterizing the grid.
  const panels=[];
  w.SignalStudioMotion.panel=(_renderer,_ctx,option)=>panels.push(option.id);
  while(api.getProject().options.length<16){
    const count=api.getProject().options.length;
    $('add-option').click();
    assert.equal(api.getProject().options.length,count+1);
  }
  assert.equal($('option-count').textContent,'16 / 16');
  assert.ok($('add-option').disabled);
  const sixteen=api.exportSettings();
  api.importSettings(sixteen);
  assert.equal(api.getProject().options.length,16);
  assert.throws(()=>api.setOptions([...api.getProject().options,{id:'extra',label:'17',value:'17'}]));
  api.setView('grid');
  for(const aspect of ['4:3','16:9','1:1','9:16']){
    api.setAspect(aspect);
    panels.length=0;
    api.seek(4);
    assert.equal(new Set(panels).size,16,aspect+' must show all sixteen options');
  }
  d.querySelector('.remove-option').click();
  assert.ok(!$('add-option').disabled);
  assert.equal($('option-count').textContent,'15 / 16');
  console.log('PASS: 16-option add, import, capacity, removal and all four grid aspects.');
  const saved=JSON.parse(api.exportSettings());
  for(const [start,expected] of [[61/30,64/30],[1.5,1.5]]){
    saved.design.pressStart=start;
    api.importSettings(JSON.stringify(saved));
    assert.equal(api.getProject().design.pressStart,expected);
  }
  console.log('PASS: option press F64–76 at 30/60 fps, old defaults and custom timing.');
  console.log('PASS: F0139, F0463, preview FPS, subframes, stepping, keyframes, per-option side labels and empty overrides survive import.');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS: all upstream IDs, '+fields.length+' settings, '+tabs.length+' advanced tabs, mixed-case input, saved project, legacy import, layer, batch and templates.');
  w.close();
}
check().catch(e=>{console.error(e);process.exitCode=1;});
