import * as settings from './signal-settings.js';
import * as symbols from './reel-symbols.js';
import {DEFAULT_SETTINGS} from './default-settings.js';
export const REFERENCE_OFFSET=64/30;
const at=time=>time+REFERENCE_OFFSET;
export const APP_CONFIG = Object.freeze({ optionSource: { mode: 'custom', presetId: 'four-difficulties' }, preview:DEFAULT_SETTINGS.preview, maxOptions: settings.MAX_OPTIONS, maxDigits: 4, maxLabelLength: 12, duration: 17.507845804988662, stillTime: at(4) });
export const MOTION = Object.freeze({ introEnd:.55, selectStart:2.93, selectEnd:3.63, expandStart:at(2.12), expandEnd:at(3.42), numberAppear:at(74/30), flashEnd:at(94/30), numberSettle:at(3.55), flashes:[[at(73/30),at(81/30)],[at(85/30),at(94/30)]], rollStart:at(5.9), sideStart:at(8.8), sideEnd:at(11.1), labelExitEnd:at(11.6), exposureStart:at(10), exitStart:16.0, exitEnd:17.42, fadeStart:17.35, blankAt:17.45, glitchBursts:[[224/30,228/30,.28]], noiseBursts:[[202/30,206/30,.55],[210/30,215/30,.6],[221/30,223/30,.35],[224/30,229/30,.65],[232/30,233/30,.45]] });
export const PRESETS = Object.freeze([
  { id: 'four-difficulties', name: '四难度同屏', options: DEFAULT_SETTINGS.options },
  { id: 'ez-zero', name: 'EZ 0', options: [{id:'ez',label:'EZ',value:'0'}] }
]);

export function validateOptionText(key,raw){
  if(key==='value'){
    if(typeof raw!=='string' && typeof raw!=='number')throw new Error('选项字符格式无效。');
    const value=symbols.normalize(raw);
    if(!symbols.valid(value))throw new Error('请输入字母或数字，开头可加一个 -，总长 1–4 个字符。');
    return value;
  }
  if(typeof raw!=='string')throw new Error('标签需为文字。');
  if(key==='label'){
    const label=raw.trim();
    if(!label||Array.from(label).length>APP_CONFIG.maxLabelLength)throw new Error('选项名称需为 1–12 个字符。');
    return label;
  }
  if(Array.from(raw).length>20)throw new Error('左右标签最多 20 个字符，留空可隐藏。');
  return raw;
}

export function validateOption(option) {
  if (!option || typeof option !== 'object') throw new Error('选项格式无效。');
  const label=validateOptionText('label',option.label);
  const value=validateOptionText('value',option.value);
  if (typeof option.id !== 'string' || !option.id.trim()) throw new Error('选项缺少有效标识。');
  const result = {id:option.id,label,value};
  if(option.legacy!==undefined)result.legacy=settings.presetOverrides(option.legacy);
  for(const key of ['leftText','rightText'])if(option[key]!==undefined)result[key]=validateOptionText(key,option[key]);
  if(['EZ','HD','IN','AT'].includes(option.sourcePreset))result.sourcePreset=option.sourcePreset;
  return result;
}

export function validateOptions(options) {
  if (!Array.isArray(options) || options.length < 1 || options.length > APP_CONFIG.maxOptions) throw new Error(`请设置 1–${APP_CONFIG.maxOptions} 个选项。`);
  const result = options.map(validateOption);
  if (new Set(result.map(x=>x.id)).size !== result.length) throw new Error('选项标识不能重复。');
  return result;
}

// Both development input and release presets resolve to the same renderer data.
export function resolveOptionSource(source, customOptions) {
  if (source?.mode === 'custom') return validateOptions(customOptions ?? PRESETS[0].options);
  if (source?.mode !== 'preset') throw new Error('未知选项来源。');
  const preset = PRESETS.find(p => p.id === source.presetId);
  if (!preset) throw new Error('未找到该选项预设。');
  return validateOptions(preset.options);
}
