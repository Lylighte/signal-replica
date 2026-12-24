import test from 'node:test';
import assert from 'node:assert/strict';
import {DESIGN_FIELDS,validateDesign} from '../dist/design.js';
import {interpolateKeyframeTrack} from '../dist/keyframes.js';
import {createDefaultProject,evaluateProjectAtTime} from '../dist/project-model.js';
import {createProjectRenderState} from '../dist/project-runtime.js';
import {
  CUSTOM_TEMPLATE_STORAGE_KEY,createTemplateFromProject,loadCustomTemplates,readCustomTemplates,
  saveCustomTemplates
} from '../dist/templates.js';

function memoryStorage(initial={}){
  const values=new Map(Object.entries(initial));
  return{
    getItem:key=>values.has(key)?values.get(key):null,
    setItem:(key,value)=>values.set(key,String(value)),
    removeItem:key=>values.delete(key)
  };
}

test('integer design keyframes snap every interpolated frame to an integer',()=>{
  const fields=DESIGN_FIELDS.filter(field=>!field.options&&field.step>=1);
  assert.ok(fields.length>0);
  for(const field of fields){
    const track=[
      {id:'from',path:`design.${field.key}`,time:0,value:field.value,easing:'linear'},
      {id:'to',path:`design.${field.key}`,time:2,value:field.value+1,easing:'linear'}
    ];
    for(const time of [0,.25,.5,.75,1,1.5,2,3]){
      const value=interpolateKeyframeTrack(track,time);
      assert.ok(Number.isInteger(value),`${field.key} @ ${time} = ${value}`);
      assert.ok(value>=field.value&&value<=field.value+1,`${field.key} @ ${time} = ${value}`);
      assert.doesNotThrow(()=>validateDesign({[field.key]:value}));
    }
  }
});

test('a linear numberSize track from 300 to 301 renders a valid frame at every time',()=>{
  const project=createDefaultProject({
    design:{numberSize:300},
    timeline:{keyframes:[
      {id:'size-start',path:'design.numberSize',time:0,value:300,easing:'linear'},
      {id:'size-end',path:'design.numberSize',time:17.5,value:301,easing:'linear'}
    ]}
  });
  for(let time=0;time<=17.5;time+=.37){
    const evaluated=evaluateProjectAtTime(project,time);
    assert.ok(Number.isInteger(evaluated.project.design.numberSize));
    assert.doesNotThrow(()=>validateDesign(evaluated.project.design));
    const frame=createProjectRenderState(project,time);
    assert.ok(Number.isInteger(frame.design.numberSize));
  }
});

test('one legacy out-of-limit template does not hide the valid custom templates',()=>{
  const valid=createTemplateFromProject(createDefaultProject(),{id:'normal-one',name:'正常模板'});
  const legacyProject=createDefaultProject();
  legacyProject.design.labelGlowStrength=9;
  legacyProject.options[0].label='这是一个旧版的长标签名字';
  const legacy={id:'legacy-one',name:'旧版模板',builtin:false,category:'local',project:legacyProject};
  const storage=memoryStorage({[CUSTOM_TEMPLATE_STORAGE_KEY]:JSON.stringify([legacy,valid])});

  assert.deepEqual(loadCustomTemplates(storage).map(template=>template.id),['normal-one']);
  const library=readCustomTemplates(storage);
  assert.deepEqual(library.invalid.map(entry=>entry.id),['legacy-one']);
  assert.deepEqual(library.invalid[0].raw,legacy);
});

test('saving custom templates keeps invalid stored entries verbatim while updating valid ones',()=>{
  const valid=createTemplateFromProject(createDefaultProject(),{id:'normal-one',name:'正常模板'});
  const legacyProject=createDefaultProject();
  legacyProject.design.labelGlowStrength=9;
  const legacy={id:'legacy-one',name:'旧版模板',note:'keep-me',project:legacyProject};
  const storage=memoryStorage({[CUSTOM_TEMPLATE_STORAGE_KEY]:JSON.stringify([legacy,valid])});

  const loaded=loadCustomTemplates(storage);
  const added=createTemplateFromProject(createDefaultProject({meta:{name:'新项目'}}),{id:'new-one',name:'新模板'});
  saveCustomTemplates([...loaded,added],storage);
  let stored=JSON.parse(storage.getItem(CUSTOM_TEMPLATE_STORAGE_KEY));
  assert.deepEqual(stored.map(template=>template.id),['normal-one','new-one','legacy-one']);
  assert.deepEqual(stored.at(-1),legacy);
  assert.deepEqual(loadCustomTemplates(storage).map(template=>template.id),['normal-one','new-one']);

  // Deleting a valid template must not remove the preserved legacy entry.
  saveCustomTemplates([added],storage);
  stored=JSON.parse(storage.getItem(CUSTOM_TEMPLATE_STORAGE_KEY));
  assert.deepEqual(stored.map(template=>template.id),['new-one','legacy-one']);
  assert.deepEqual(stored.at(-1),legacy);
});
