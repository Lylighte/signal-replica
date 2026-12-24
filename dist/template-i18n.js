const messages={
  'zh-CN':{
    openLibrary:'模板',libraryEyebrow:'模板库',libraryTitle:'模板库',libraryDescription:'浏览官方与社区模板，选择后应用至当前项目。',
    closeLibrary:'关闭模板库',galleryLabel:'模板列表',apply:'应用',saveCurrent:'保存当前',
    copy:'复制',delete:'删除',import:'导入',export:'导出',fileInput:'导入模板文件',
    categoryOfficial:'官方',categoryCommunity:'社区',categoryLocal:'本机',createdByPrefix:'作者：',
    previewAlt:'{name} 动画预览',previewUnavailable:'预览暂不可用',templateMissing:'模板不存在。',
    templateNamePrompt:'模板名称',copyName:'{name} 副本',applySuccess:'已应用模板“{name}”。',
    saveSuccess:'模板已保存在本机。',copySuccess:'模板副本已创建。',deleteSuccess:'自定义模板已删除。',
    importSuccess:'模板已导入。',builtinDelete:'内置模板不能删除。',duplicateTemplate:'模板标识已存在。',
    invalidTemplateJson:'模板文件不是有效的 JSON。',unsupportedTemplateVersion:'不支持此模板文件版本。',
    invalidTemplateFile:'此文件不是 SIGNAL 模板。',invalidTemplateName:'模板名称无效。',
    communityLoadError:'社区模板载入失败：{message}',communityRegistryError:'社区模板注册表格式无效。',
    communityRegistrationError:'社区模板注册信息无效。',communityEntryError:'社区模板“{id}”注册信息无效。',
    duplicateCommunity:'社区模板标识“{id}”重复。',communityResourceError:'社区模板资源载入失败：{path}',
    preservedInvalidTemplates:'{count} 个旧版或异常模板无法读取，原始数据已保留。'
  },
  'zh-TW':{
    openLibrary:'模板',libraryEyebrow:'模板庫',libraryTitle:'模板庫',libraryDescription:'瀏覽官方與社群模板，選擇後套用至目前專案。',
    closeLibrary:'關閉模板庫',galleryLabel:'模板列表',apply:'套用',saveCurrent:'儲存目前內容',
    copy:'複製',delete:'刪除',import:'匯入',export:'匯出',fileInput:'匯入模板檔案',
    categoryOfficial:'官方',categoryCommunity:'社群',categoryLocal:'本機',createdByPrefix:'作者：',
    previewAlt:'{name} 動畫預覽',previewUnavailable:'預覽暫時無法使用',templateMissing:'找不到模板。',
    templateNamePrompt:'模板名稱',copyName:'{name} 副本',applySuccess:'已套用模板「{name}」。',
    saveSuccess:'模板已儲存在本機。',copySuccess:'已建立模板副本。',deleteSuccess:'已刪除自訂模板。',
    importSuccess:'已匯入模板。',builtinDelete:'無法刪除內建模板。',duplicateTemplate:'模板識別碼已存在。',
    invalidTemplateJson:'模板檔案不是有效的 JSON。',unsupportedTemplateVersion:'不支援此模板檔案版本。',
    invalidTemplateFile:'此檔案不是 SIGNAL 模板。',invalidTemplateName:'模板名稱無效。',
    communityLoadError:'社群模板載入失敗：{message}',communityRegistryError:'社群模板註冊表格式無效。',
    communityRegistrationError:'社群模板註冊資訊無效。',communityEntryError:'社群模板「{id}」註冊資訊無效。',
    duplicateCommunity:'社群模板識別碼「{id}」重複。',communityResourceError:'社群模板資源載入失敗：{path}',
    preservedInvalidTemplates:'{count} 個舊版或異常模板無法讀取，原始資料已保留。'
  },
  en:{
    openLibrary:'Templates',libraryEyebrow:'Template library',libraryTitle:'Template library',
    libraryDescription:'Browse official and community templates, then apply one to the current project.',
    closeLibrary:'Close template library',galleryLabel:'Template list',apply:'Apply',
    saveCurrent:'Save current',copy:'Copy',delete:'Delete',import:'Import',export:'Export',
    fileInput:'Import template file',categoryOfficial:'Official',categoryCommunity:'Community',
    categoryLocal:'Local',createdByPrefix:'Created by ',previewAlt:'{name} animation preview',
    previewUnavailable:'Preview unavailable',templateMissing:'Template does not exist.',
    templateNamePrompt:'Template name',copyName:'{name} copy',applySuccess:'Applied template “{name}”.',
    saveSuccess:'Template saved on this device.',copySuccess:'Template copy created.',
    deleteSuccess:'Custom template deleted.',importSuccess:'Template imported.',
    builtinDelete:'Built-in templates cannot be deleted.',duplicateTemplate:'Template ID already exists.',
    invalidTemplateJson:'Template file is not valid JSON.',unsupportedTemplateVersion:'This template file version is not supported.',
    invalidTemplateFile:'This is not a SIGNAL template file.',invalidTemplateName:'Template name is invalid.',
    communityLoadError:'Community templates failed to load: {message}',communityRegistryError:'The community template registry is invalid.',
    communityRegistrationError:'A community template registration is invalid.',communityEntryError:'Community template “{id}” has an invalid registration.',
    duplicateCommunity:'Community template ID “{id}” is duplicated.',communityResourceError:'Community template resource failed to load: {path}',
    preservedInvalidTemplates:'{count} legacy or invalid template(s) could not be loaded. Their original data was preserved.'
  }
};

function localeKey(locale='zh-CN'){
  const normalized=String(locale).trim().toLowerCase();
  if(normalized.startsWith('zh-tw')||normalized.startsWith('zh-hant')||normalized.startsWith('zh-hk')||normalized.startsWith('zh-mo'))return'zh-TW';
  if(normalized.startsWith('en'))return'en';
  return'zh-CN';
}

export function templateMessage(locale,key,values={}){
  const message=messages[localeKey(locale)][key];
  if(typeof message!=='string')throw new Error(`Unknown template UI message: ${key}`);
  return message.replace(/\{([a-z]+)\}/gi,(_match,name)=>String(values[name]??''));
}

const errorKeys={
  '社区模板注册表格式无效。':'communityRegistryError',
  '社区模板注册信息无效。':'communityRegistrationError',
  '模板不存在。':'templateMissing',
  '内置模板不能删除。':'builtinDelete',
  '模板标识已存在。':'duplicateTemplate',
  '模板文件不是有效的 JSON。':'invalidTemplateJson',
  '不支持此模板文件版本。':'unsupportedTemplateVersion',
  '此文件不是 SIGNAL 模板。':'invalidTemplateFile',
  '模板名称无效。':'invalidTemplateName'
};

export function localizedTemplateError(error,locale){
  const message=String(error?.message??error),key=errorKeys[message];
  if(key)return templateMessage(locale,key);
  const resource=/^社区模板资源载入失败：(.*)$/.exec(message);
  if(resource)return templateMessage(locale,'communityResourceError',{path:resource[1]});
  const entry=/^社区模板“([^”]+)”注册信息无效。$/.exec(message);
  if(entry)return templateMessage(locale,'communityEntryError',{id:entry[1]});
  const duplicate=/^社区模板标识“([^”]+)”重复。$/.exec(message);
  if(duplicate)return templateMessage(locale,'duplicateCommunity',{id:duplicate[1]});
  return message;
}
