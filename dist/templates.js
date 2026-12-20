import {APP_CONFIG} from './config.js';
import {createDefaultProject,mapSignalTimeToProjectTime,normalizeProject,PROJECT_FORMAT} from './project-model.js';

export const TEMPLATE_FORMAT='signal-studio-template';
export const TEMPLATE_VERSION=1;
export const CUSTOM_TEMPLATE_STORAGE_KEY='signal-studio-custom-templates-v1';

const clone=value=>typeof structuredClone==='function'?structuredClone(value):JSON.parse(JSON.stringify(value));
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const child of Object.values(value))freeze(child);}return value;};
const idValue=(value,label='模板标识')=>{
  const result=String(value??'').trim();if(!result||result.length>96||!/^[\w-]+$/u.test(result))throw new Error(`${label}无效。`);return result;
};
const nameValue=value=>{const result=String(value??'').trim();if(!result||Array.from(result).length>96)throw new Error('模板名称无效。');return result;};
const normalizeAuthor=author=>{
  if(author==null)return null;
  if(!author||typeof author!=='object'||Array.isArray(author))throw new Error('模板作者信息无效。');
  let url=null;
  if(typeof author.url==='string'&&author.url.trim()){
    try{
      const parsed=new URL(author.url);
      const match=/^\/(\d+)\/?$/.exec(parsed.pathname);
      if(parsed.protocol==='https:'&&parsed.hostname==='space.bilibili.com'&&!parsed.port&&!parsed.username&&!parsed.password&&!parsed.search&&!parsed.hash&&match)
        url=`https://space.bilibili.com/${match[1]}`;
    }catch{}
  }
  return{name:nameValue(author.name),url};
};
const normalizePreview=preview=>{
  if(typeof preview!=='string'||!preview.trim())return null;
  try{
    const url=new URL(preview,import.meta.url),base=new URL('./community-templates/',import.meta.url);
    return url.origin===base.origin&&url.pathname.startsWith(base.pathname)&&!url.search&&!url.hash?url.href:null;
  }catch{return null;}
};

function projectWith(overrides){return createDefaultProject(overrides);}

const builtIns=[
  {
    id:'original-signal',name:'原版 SIGNAL',description:'保留原作动画、白色光晕与默认四难度数据。',
    project:projectWith({meta:{name:'原版 SIGNAL'},preview:{view:'single',selectedId:'at',aspect:'16:9',fitMode:'reflow'}})
  }
];

export const BUILT_IN_TEMPLATES=freeze(builtIns.map(template=>({...template,builtin:true,category:'official',author:null,preview:null,project:normalizeProject(template.project)})));

export function normalizeTemplate(template,{builtin=false}={}){
  if(!template||typeof template!=='object'||Array.isArray(template))throw new Error('模板格式无效。');
  const isBuiltin=Boolean(template.builtin??builtin),category=template.category??(isBuiltin?'official':'local');
  if(!['official','community','local'].includes(category))throw new Error('模板分类无效。');
  return{
    id:idValue(template.id),name:nameValue(template.name),description:String(template.description??'').trim().slice(0,500),
    builtin:isBuiltin,category,author:normalizeAuthor(template.author),preview:normalizePreview(template.preview),project:normalizeProject(template.project??template)
  };
}

export function createTemplateFromProject(project,{id,name,description=''}={}){
  return normalizeTemplate({id:idValue(id),name:nameValue(name),description,builtin:false,category:'local',project});
}

export function normalizeCustomTemplates(templates=[]){
  if(!Array.isArray(templates))throw new Error('自定义模板列表格式无效。');
  const normalized=templates.map(template=>normalizeTemplate({...template,builtin:false,category:'local'}));
  if(new Set(normalized.map(template=>template.id)).size!==normalized.length)throw new Error('自定义模板标识不能重复。');
  const builtInIds=new Set(BUILT_IN_TEMPLATES.map(template=>template.id));
  if(normalized.some(template=>builtInIds.has(template.id)))throw new Error('自定义模板不能使用内置模板标识。');
  return normalized;
}

export function listTemplates(customTemplates=[]){return[...clone(BUILT_IN_TEMPLATES),...normalizeCustomTemplates(customTemplates)];}

export function getTemplatePreviewTime(template){
  const project=normalizeProject(template?.project??template);
  return mapSignalTimeToProjectTime(APP_CONFIG.stillTime,project.timeline);
}

export function addCustomTemplate(templates,template){
  const current=normalizeCustomTemplates(templates),next=normalizeTemplate({...template,builtin:false,category:'local'});
  if(current.some(item=>item.id===next.id)||BUILT_IN_TEMPLATES.some(item=>item.id===next.id))throw new Error('模板标识已存在。');
  return[...current,next];
}

export function updateCustomTemplate(templates,id,patch){
  const current=normalizeCustomTemplates(templates),index=current.findIndex(template=>template.id===id);
  if(index<0)throw new Error('未找到该自定义模板。');
  if(patch?.id!==undefined&&patch.id!==id)throw new Error('更新模板时不能修改标识。');
  current[index]=normalizeTemplate({...current[index],...clone(patch),id,builtin:false,category:'local'});return current;
}

export function deleteCustomTemplate(templates,id){
  const current=normalizeCustomTemplates(templates),index=current.findIndex(template=>template.id===id);
  if(index<0)throw new Error('未找到该自定义模板。');
  return current.filter((_,itemIndex)=>itemIndex!==index);
}

export function duplicateTemplate(templates,id,{newId,name}={}){
  const current=normalizeCustomTemplates(templates),source=[...BUILT_IN_TEMPLATES,...current].find(template=>template.id===id);
  if(!source)throw new Error('未找到要复制的模板。');
  return addCustomTemplate(current,{...clone(source),id:idValue(newId,'新模板标识'),name:nameValue(name??`${source.name} 副本`),builtin:false,category:'local'});
}

export async function loadCommunityTemplates(fetchImpl=globalThis.fetch){
  if(typeof fetchImpl!=='function')throw new Error('当前环境无法载入社区模板。');
  const request=async url=>{
    // The offline build supplies the registry at build time. Both paths
    // continue through the same registry and project validation below.
    if(typeof SIGNAL_TEMPLATES!=='undefined')return SIGNAL_TEMPLATES[url.pathname.split('/').pop()];
    const response=await fetchImpl(url);
    if(!response?.ok)throw new Error(`社区模板资源载入失败：${url.pathname}`);
    return response.json();
  };
  const registry=await request(new URL('./community-templates/registry.json',import.meta.url));
  if(!Array.isArray(registry))throw new Error('社区模板注册表格式无效。');
  const templates=await Promise.all(registry.map(async entry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))throw new Error('社区模板注册信息无效。');
    const id=idValue(entry.id);
    if(entry.category!=='community'||entry.file!==`${id}.json`)throw new Error(`社区模板“${id}”注册信息无效。`);
    const project=await request(new URL(`./community-templates/${entry.file}`,import.meta.url));
    return normalizeTemplate({...entry,builtin:true,project,category:'community'});
  }));
  const ids=new Set(BUILT_IN_TEMPLATES.map(template=>template.id));
  for(const template of templates){
    if(ids.has(template.id))throw new Error(`社区模板标识“${template.id}”重复。`);
    ids.add(template.id);
  }
  return templates;
}

export function exportTemplate(template,{pretty=true}={}){
  const normalized=normalizeTemplate(template);
  return JSON.stringify({format:TEMPLATE_FORMAT,version:TEMPLATE_VERSION,template:{...normalized,builtin:false}},null,pretty?2:0)+(pretty?'\n':'');
}

export function importTemplate(text){
  let data;try{data=JSON.parse(String(text).replace(/^\uFEFF/,''));}catch{throw new Error('模板文件不是有效的 JSON。');}
  if(data?.format===TEMPLATE_FORMAT){
    if(data.version!==TEMPLATE_VERSION)throw new Error('不支持此模板文件版本。');
    return normalizeTemplate({...data.template,builtin:false});
  }
  if(data?.format===PROJECT_FORMAT)return createTemplateFromProject(data,{id:'imported-template',name:data.meta?.name??'导入模板'});
  throw new Error('此文件不是 SIGNAL 模板。');
}

export function serializeCustomTemplates(templates){return JSON.stringify(normalizeCustomTemplates(templates));}
export function parseCustomTemplates(text){
  if(!text)return[];
  let data;try{data=JSON.parse(text);}catch{throw new Error('本地模板数据已损坏。');}
  return normalizeCustomTemplates(data);
}

export function loadCustomTemplates(storage=globalThis.localStorage){
  if(!storage?.getItem)return[];return parseCustomTemplates(storage.getItem(CUSTOM_TEMPLATE_STORAGE_KEY));
}
export function saveCustomTemplates(templates,storage=globalThis.localStorage){
  const normalized=normalizeCustomTemplates(templates);if(!storage?.setItem)throw new Error('当前环境无法保存本地模板。');
  storage.setItem(CUSTOM_TEMPLATE_STORAGE_KEY,JSON.stringify(normalized));return normalized;
}

export function applyTemplate(template){return normalizeProject(normalizeTemplate(template).project);}
