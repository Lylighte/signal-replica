import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {APP_CONFIG} from '../dist/config.js';
import {mapProjectTimeToSignalTime,serializeProject} from '../dist/project-model.js';
import {BUILT_IN_TEMPLATES,applyTemplate,getTemplatePreviewTime,loadCommunityTemplates,normalizeTemplate} from '../dist/templates.js';

const registryText=await readFile(new URL('../dist/community-templates/registry.json',import.meta.url),'utf8');
const projectText=await readFile(new URL('../dist/community-templates/milthm-ver.json',import.meta.url),'utf8');

async function loadSubmittedTemplate(registry=JSON.parse(registryText)){
  return loadCommunityTemplates(async url=>{
    const path=new URL(url).pathname;
    if(path.endsWith('/registry.json'))return{ok:true,json:async()=>registry};
    if(path.endsWith('/milthm-ver.json'))return{ok:true,json:async()=>JSON.parse(projectText)};
    throw new Error(`Unexpected template request: ${path}`);
  });
}

test('community registry loads the submitted v2 project without changing its animation data',async()=>{
  const [template]=await loadSubmittedTemplate(),project=applyTemplate(template),submitted=JSON.parse(projectText);
  assert.equal(template.id,'milthm-ver');
  assert.equal(template.name,'Milthm ver.');
  assert.equal(template.description,'Phigros 第九章雷霆大字（Milthm ver.）');
  assert.equal(template.category,'community');
  assert.equal(template.author.name,'ZONE');
  assert.equal(template.author.url,'https://space.bilibili.com/1732675686');
  assert.equal(mapProjectTimeToSignalTime(getTemplatePreviewTime(template),template.project.timeline),APP_CONFIG.stillTime);
  assert.deepEqual(project.options,[
    {id:'ez',label:'DZ',value:'4'},
    {id:'hd',label:'SK',value:'9'},
    {id:'in',label:'CB',value:'13'},
    {id:'at',label:'CL',value:'14'}
  ]);
  assert.deepEqual(project.design,submitted.design);
  assert.deepEqual(project.timeline.stages,submitted.timeline.stages);
  assert.equal(project.timeline.duration,17.507845804988662);
  assert.deepEqual(project.audio,submitted.audio);
  assert.equal(project.meta.name,'Phigros 第九章雷霆大字（Milthm ver.）');
  assert.equal(project.meta.description,'Phigros 第九章雷霆大字的 Milthm ver. 配置。');
  assert.equal(project.layers.length,0);
  assert.doesNotMatch(serializeProject(project),/ZONE|space\.bilibili\.com/);
  assert.equal(template.builtin,true);
  assert.deepEqual(BUILT_IN_TEMPLATES.map(item=>item.name),['原版 SIGNAL']);
  assert.ok(BUILT_IN_TEMPLATES.every(item=>item.category==='official'&&item.author===null));
});

test('author links accept only canonical HTTPS Bilibili UID pages',()=>{
  const base={id:'safe-author',name:'署名',project:{}};
  for(const url of [
    'https://evil.example/1732675686',
    'http://space.bilibili.com/1732675686',
    'https://space.bilibili.com/1732675686?from=tracking',
    'https://space.bilibili.com/1732675686/path'
  ]){
    assert.equal(normalizeTemplate({...base,author:{name:'ZONE',url}}).author.url,null);
  }
  assert.deepEqual(normalizeTemplate({...base,author:{name:'无主页'}}).author,{name:'无主页',url:null});
});

test('community registrations reject unsafe project paths and non-community categories',async()=>{
  const unsafe=JSON.parse(registryText);
  unsafe[0].file='../milthm-ver.json';
  await assert.rejects(loadSubmittedTemplate(unsafe),/注册信息无效/);
  const wrongCategory=JSON.parse(registryText);
  wrongCategory[0].category='official';
  await assert.rejects(loadSubmittedTemplate(wrongCategory),/注册信息无效/);
});
