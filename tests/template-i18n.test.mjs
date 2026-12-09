import test from 'node:test';
import assert from 'node:assert/strict';
import {localizedTemplateError,templateMessage} from '../dist/template-i18n.js';

test('template library labels and author credits match supported locales',()=>{
  assert.equal(templateMessage('zh-CN','libraryTitle'),'模板库');
  assert.equal(templateMessage('zh-CN','categoryOfficial'),'官方');
  assert.equal(templateMessage('zh-CN','categoryCommunity'),'社区');
  assert.equal(templateMessage('zh-CN','createdByPrefix')+'ZONE','作者：ZONE');
  assert.equal(templateMessage('zh-TW','libraryTitle'),'模板庫');
  assert.equal(templateMessage('zh-Hant','categoryCommunity'),'社群');
  assert.equal(templateMessage('en-US','libraryTitle'),'Template library');
  assert.equal(templateMessage('en','createdByPrefix')+'ZONE','Created by ZONE');
});

test('template status and known validation messages are localized',()=>{
  assert.equal(templateMessage('zh-CN','applySuccess',{name:'Milthm ver.'}),'已应用模板“Milthm ver.”。');
  assert.equal(localizedTemplateError(new Error('内置模板不能删除。'),'en'),'Built-in templates cannot be deleted.');
  assert.equal(localizedTemplateError(new Error('社区模板资源载入失败：/community-templates/milthm-ver.json'),'en'),'Community template resource failed to load: /community-templates/milthm-ver.json');
  assert.equal(localizedTemplateError(new Error('unrecognized error'),'zh-CN'),'unrecognized error');
});
