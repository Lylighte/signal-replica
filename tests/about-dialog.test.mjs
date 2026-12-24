import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initAboutDialog} from '../dist/about-dialog.js';

const html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');
const styles=await readFile(new URL('../dist/styles.css',import.meta.url),'utf8');
const studio=await readFile(new URL('../dist/studio.js',import.meta.url),'utf8');

function extractAboutDialog(){
  const start=html.indexOf('<dialog id="about-dialog"');
  assert.notEqual(start,-1,'missing #about-dialog');
  const end=html.indexOf('</dialog>',start);
  assert.notEqual(end,-1,'unclosed #about-dialog');
  return html.slice(start,end+'</dialog>'.length);
}

class FakeTarget{
  constructor(name='el',documentRef=null){
    this.name=name;
    this.nodeType=1;
    this.documentRef=documentRef;
    this.listeners=new Map();
    this.attributes=new Map();
    this.focusCalls=0;
    this.disabled=false;
    this.hidden=false;
    this.open=false;
    this.scrollTop=0;
    this.focusables=[];
  }
  addEventListener(type,fn){
    const list=this.listeners.get(type)??[];
    list.push(fn);
    this.listeners.set(type,list);
  }
  removeEventListener(type,fn){
    const list=this.listeners.get(type)??[];
    this.listeners.set(type,list.filter(item=>item!==fn));
  }
  dispatch(type,event={}){
    let defaultPrevented=false;
    const evt={
      type,
      target:this,
      key:'',
      shiftKey:false,
      preventDefault(){defaultPrevented=true;},
      get defaultPrevented(){return defaultPrevented;},
      ...event
    };
    for(const fn of [...(this.listeners.get(type)??[])])fn(evt);
    return evt;
  }
  setAttribute(name,value){this.attributes.set(name,String(value));}
  getAttribute(name){return this.attributes.get(name)??null;}
  focus(){
    this.focusCalls++;
    if(this.documentRef)this.documentRef.activeElement=this;
  }
  closest(){return null;}
  querySelectorAll(){return this.focusables;}
  showModal(){this.open=true;this.showModalCalls=(this.showModalCalls??0)+1;}
  close(){this.open=false;this.dispatch('close');}
}

function createHarness(){
  const doc=new FakeTarget('document');
  doc.activeElement=null;
  doc.contains=()=>true;
  const trigger=new FakeTarget('about-open',doc);
  trigger.setAttribute('aria-expanded','false');
  const dialog=new FakeTarget('about-dialog',doc);
  const closeTop=new FakeTarget('about-close',doc);
  const link=new FakeTarget('about-link',doc);
  const closeFooter=new FakeTarget('about-close-footer',doc);
  const body=new FakeTarget('about-body',doc);
  body.scrollTop=120;
  dialog.focusables=[closeTop,link,closeFooter];
  doc.activeElement=trigger;
  const controller=initAboutDialog({
    dialog,
    trigger,
    closeButtons:[closeTop,closeFooter],
    body,
    documentRef:doc
  });
  return {doc,trigger,dialog,closeTop,link,closeFooter,body,controller};
}

test('about dialog trigger and markup follow placement and accessibility contracts',()=>{
  const triggerMatch=html.match(/<button id="about-open"[^>]*>关于<\/button>/);
  assert.ok(triggerMatch,'missing #about-open trigger');
  assert.match(triggerMatch[0],/aria-haspopup="dialog"/);
  assert.match(triggerMatch[0],/aria-controls="about-dialog"/);
  assert.match(triggerMatch[0],/aria-expanded="false"/);

  const exportEnd=html.indexOf('</dialog>',html.indexOf('<dialog id="frame-export-dialog"'));
  const aboutStart=html.indexOf('<dialog id="about-dialog"');
  const audioStart=html.indexOf('<audio id="soundtrack"');
  assert.ok(exportEnd>-1&&aboutStart>exportEnd&&aboutStart<audioStart,'#about-dialog must appear after #frame-export-dialog and before #soundtrack');

  const about=extractAboutDialog();
  assert.doesNotMatch(about,/^<dialog[^>]*\sopen(?:\s|>)/,'#about-dialog must be closed by default');
  assert.match(about,/aria-labelledby="about-title"/);
  assert.match(about,/aria-describedby="about-subtitle"/);
  assert.match(about,/id="about-close"/);
  assert.match(about,/id="about-close-footer"/);

  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual(ids.filter((id,index)=>ids.indexOf(id)!==index),[],'HTML ids must be unique');
});

test('about dialog preserves author attribution, separates contributors, and includes required sections',()=>{
  const about=extractAboutDialog();
  const lylighteLink='<strong class="about-person-name"><a href="https://space.bilibili.com/349533390" target="_blank" rel="noopener noreferrer">Lylighte</a></strong>';
  const chujiamoLink='<strong class="about-person-name"><a href="https://space.bilibili.com/3546628797500221" target="_blank" rel="noopener noreferrer">chujiamo</a></strong>';
  const uzjhfLink='<strong class="about-person-name"><a href="https://space.bilibili.com/1330332851" target="_blank" rel="noopener noreferrer">uzjhf-836</a></strong>';

  for(const expected of [
    lylighteLink,
    '原作者',
    'Copyright (c) 2026 Lylighte',
    '维护者与贡献者',
    chujiamoLink,
    '维护者',
    '贡献浏览器端 MP4 导出，以及音频编辑、关键帧、图层、字体与模板等扩展功能。',
    uzjhfLink,
    '贡献者',
    '优化原片动画还原度、运动曲线及视觉特效，完善字符滚轮、独立左右标签与多选项同屏显示，新增逐帧预览控制，并改进渲染性能、离线构建、配置兼容性及自动化测试。',
    '非项目原作者',
    '特别鸣谢',
    'Phigros',
    'Desultory Signals',
    'Saira',
    'Mediabunny',
    '非官方同人声明',
    'assets/audio.wav',
    'MIT License',
    'SIL Open Font License 1.1',
    'Mozilla Public License 2.0'
  ])assert.ok(about.includes(expected),`missing expected content in #about-dialog: ${expected}`);

  const authorIndex=about.indexOf(lylighteLink);
  const maintainerIndex=about.indexOf(chujiamoLink);
  const contributorIndex=about.indexOf(uzjhfLink);
  assert.ok(authorIndex>-1&&maintainerIndex>authorIndex&&contributorIndex>maintainerIndex,'order must be author, maintainer chujiamo, contributor uzjhf-836');
  assert.match(about.slice(authorIndex,maintainerIndex),/<span class="about-role about-role-author">原作者<\/span>/,'Lylighte must be labeled as 原作者');
  assert.match(about.slice(maintainerIndex,contributorIndex),/<span class="about-role">维护者<\/span>/,'chujiamo must be labeled as 维护者');
  assert.match(about.slice(contributorIndex),/<span class="about-role">贡献者<\/span>/,'uzjhf-836 must be labeled as 贡献者');

  assert.doesNotMatch(about,/维护者与 GitHub 贡献者|about-links-title|相关链接|about-link-card/i,'removed heading word and links section must not be present');
  assert.doesNotMatch(about,/PR #9|pull\/9|graphs\/contributors|查看 GitHub 完整贡献者列表|about-person-links/i,'removed contributor links must not be present');
  assert.doesNotMatch(about,/共同作者|联合作者|co-?author|主要贡献者|核心贡献者|major contributor|main contributor|core contributor|SSIM/i,'contributors must not be labeled as co-authors or use restricted terms');

  const footerStart=html.indexOf('<div class="editor-footer">');
  const footerEnd=html.indexOf('</aside>',footerStart);
  const editorFooter=html.slice(footerStart,footerEnd);
  assert.match(editorFooter,/作者：.*Lylighte/);
  assert.match(editorFooter,/感谢.*chujiamo/);

  const externalLinks=[...about.matchAll(/<a\b[^>]*href="https?:\/\/[^"]+"[^>]*>/g)].map(match=>match[0]);
  assert.ok(externalLinks.length>=8,'expected external links in #about-dialog');
  for(const anchor of externalLinks){
    assert.match(anchor,/target="_blank"/,`external link missing target="_blank": ${anchor}`);
    assert.match(anchor,/rel="noopener noreferrer"/,`external link missing safe rel: ${anchor}`);
  }
});

test('about dialog CSS keeps closed dialogs hidden and includes mobile responsive rules',()=>{
  assert.match(styles,/\.about-dialog\[open\]\{[^}]*display:flex/);
  assert.doesNotMatch(styles,/\.about-dialog\{[^}]*display:flex/);
  assert.match(styles,/\.about-card-list\{display:grid;gap:10px\}/);
  assert.match(styles,/@media\(max-width:480px\),\(max-width:820px\) and \(max-height:520px\)\{[\s\S]*\.about-dialog\{/);
  assert.match(studio,/import \{initAboutDialog\} from '\.\/about-dialog\.js';/);
  assert.match(studio,/if\(aboutDialog\.isOpen\(\)\)return;if\(event\.key==='Escape'&&advancedDialog\.open\)/);
});

test('open, close buttons, cancel, Escape and backdrop click manage focus and aria state',()=>{
  const h=createHarness();

  h.trigger.dispatch('click');
  assert.equal(h.dialog.open,true);
  assert.equal(h.dialog.showModalCalls,1);
  assert.equal(h.trigger.getAttribute('aria-expanded'),'true');
  assert.equal(h.body.scrollTop,0);
  assert.equal(h.doc.activeElement,h.closeTop);

  h.closeTop.dispatch('click');
  assert.equal(h.dialog.open,false);
  assert.equal(h.trigger.getAttribute('aria-expanded'),'false');
  assert.equal(h.doc.activeElement,h.trigger);

  h.trigger.dispatch('click');
  h.closeFooter.dispatch('click');
  assert.equal(h.dialog.open,false);
  assert.equal(h.doc.activeElement,h.trigger);

  h.trigger.dispatch('click');
  const cancelEvent=h.dialog.dispatch('cancel');
  assert.equal(cancelEvent.defaultPrevented,true);
  assert.equal(h.dialog.open,false);
  assert.equal(h.trigger.getAttribute('aria-expanded'),'false');
  assert.equal(h.doc.activeElement,h.trigger);

  h.trigger.dispatch('click');
  const escEvent=h.doc.dispatch('keydown',{key:'Escape'});
  assert.equal(escEvent.defaultPrevented,true);
  assert.equal(h.dialog.open,false);
  assert.equal(h.doc.activeElement,h.trigger);

  h.trigger.dispatch('click');
  h.dialog.dispatch('pointerdown',{target:h.link});
  h.dialog.dispatch('click',{target:h.dialog});
  assert.equal(h.dialog.open,true,'dragging from inside dialog to backdrop must not close it');

  h.dialog.dispatch('pointerdown',{target:h.dialog});
  h.dialog.dispatch('click',{target:h.dialog});
  assert.equal(h.dialog.open,false,'clicking directly on backdrop must close dialog');
  assert.equal(h.doc.activeElement,h.trigger);

  h.controller.dispose();
});

test('Tab and Shift+Tab wrap focus within the open about dialog',()=>{
  const h=createHarness();
  h.trigger.dispatch('click');
  assert.equal(h.doc.activeElement,h.closeTop);

  const backWrap=h.dialog.dispatch('keydown',{key:'Tab',shiftKey:true});
  assert.equal(backWrap.defaultPrevented,true);
  assert.equal(h.doc.activeElement,h.closeFooter);

  const forwardWrap=h.dialog.dispatch('keydown',{key:'Tab',shiftKey:false});
  assert.equal(forwardWrap.defaultPrevented,true);
  assert.equal(h.doc.activeElement,h.closeTop);

  h.link.focus();
  const middleTab=h.dialog.dispatch('keydown',{key:'Tab',shiftKey:false});
  assert.equal(middleTab.defaultPrevented,false);

  h.controller.dispose();
});
