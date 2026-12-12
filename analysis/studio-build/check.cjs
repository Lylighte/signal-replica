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
    return this.mock??=new Proxy({canvas:this,createRadialGradient:gradient,createLinearGradient:gradient,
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
  input.value='A中z7-9Z';input.dispatchEvent(new w.Event('input'));
  assert.equal(input.value,'Az79');assert.equal(api.getProject().options[0].value,'Az79');
  assert.equal(api.getProject().timeline.duration.toFixed(2),'17.40');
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
  api.seek(2.51);assert.deepEqual(seen.at(-1),[75,'HELLO','右侧','7878']);
  assert.equal(negatives.at(-1),75);
  api.seek(13.30);assert.equal(seen.at(-1)[0],399);
  w.SignalCore.SignalRenderer.prototype.render=render;
  api.seek(4);
  $('side-left-reset').click();assert.equal($('side-left').value,'<EZ');
  $('keyframe-value').value='300';$('keyframe-add').click();
  assert.equal(api.getProject().timeline.keyframes.length,1,$('advanced-status').textContent);
  $('layer-add').click();assert.equal(api.getProject().layers.length,1,$('advanced-status').textContent);
  $('batch-variants').value='EX|A7z9';$('batch-add-variants').click();
  assert.ok($('batch-list').children.length,$('advanced-status').textContent);
  assert.ok($('template-gallery').children.length);
  const rename=d.querySelector('#option-list .option-row input');
  rename.value='NEW';rename.dispatchEvent(new w.Event('input'));
  assert.equal($('side-left').value,'<NEW');
  assert.equal($('side-right').value,'右侧');
  assert.ok($('soundtrack').getAttribute('src').startsWith('data:audio/mp4;'));
  const before=JSON.parse(api.exportSettings()); api.importSettings(JSON.stringify(before));
  assert.deepEqual(JSON.parse(api.exportSettings()),before);
  assert.equal(JSON.parse(w.localStorage.getItem('signal-studio-full-project-v2')).layers.length,1);
  assert.equal($('export-format').options.length,3);
  assert.equal(api.getProject().options[0].rightText,'右侧');
  assert.equal(api.getProject().options[2].rightText,'');
  assert.ok(!('leftText' in api.getProject().options[0]));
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
  console.log('PASS: F075, F399, keyframes, per-option side labels and empty overrides survive import.');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS: all upstream IDs, '+fields.length+' settings, '+tabs.length+' advanced tabs, mixed-case input, saved project, legacy import, layer, batch and templates.');
  w.close();
  const local=create('replica.html');
  const track=new local.w.Audio();
  local.w.Audio=function(){return track;};
  local.load();await wait();
  assert.equal(local.d.querySelector('video, #sourceView, #compare'),null);
  assert.match(track.src,/\/assets\/(AT|EZ|HD|IN)\.m4a$/);
  const value=local.d.querySelector('.number-input');
  value.value='123四ab';value.dispatchEvent(new local.w.Event('input'));
  assert.equal(value.value,'123a');assert.equal(errors.length,0,errors.join('\n'));
  local.w.close();
  console.log('PASS: calibrated editor initializes and rejects non-alphanumeric input.');
}
check().catch(e=>{console.error(e);process.exitCode=1;});
