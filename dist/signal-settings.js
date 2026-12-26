/* Shared definitions for the local editor, saved templates and legacy JSON. */
const ORIGINAL_KEYS = ['EZ', 'HD', 'IN', 'AT'];
const NUMBERS = {EZ:'10', HD:'14', IN:'17', AT:'18'};
const MAX_OPTIONS = 16;
// [label, default, min, max, unit (default %), step (default 1)]
const groups = [
  ['数字外观与光晕', {
    numberSize: ['数字字号',320,200,450,'px'],
    numberWidth: ['数字宽度',100,50,160],
    glow: ['光晕强度',60,0,100],
    glowRadius: ['数字光晕半径',17,0,32,'px'],
  }],
  ['滚动与列间距', {
    numberGap: ['初始横向间距',225,140,320,'px'],
    rowPitch: ['纵向数字间距',520,320,780,'px'],
    rollSpeed: ['滚轮速度',1,.25,2,'×',.05],
    finalColumns: ['高速段最多列数',5,2,5,'列'],
    finalGap: ['高速段列间距',229,140,320,'px'],
    trail: ['运动拖影',70,0,100],
  }],
  ['开场标签与缓动', {
    introSize: ['开场字号比例',100,50,150],
    introGap: ['选项间距比例',100,50,130],
    haloHeight: ['光晕高度',100,25,180],
    pressDepth: ['按下变暗程度',100,0,100],
    gatherTime: ['收拢时长',43,20,43,'帧'],
    expandTime: ['展开时长',15,5,26,'帧'],
  }],
  ['两侧标签', {
    labelSize: ['标签字号',32,12,64,'px'],
    labelLeft: ['左侧水平偏移',0,-160,160,'px'],
    labelRight: ['右侧水平偏移',0,-160,160,'px'],
    labelY: ['垂直偏移',0,-280,280,'px'],
    labelExit: ['开始退场',195,165,270,'帧'],
  }],
  ['反色与闪屏', {
    inversion: ['反色强度',100,0,100],
    flashBrightness: ['反色背景亮度',216,0,255,''],
    flash: ['灰屏强度',65,0,100],
    washBrightness: ['灰屏亮度',108,0,255,''],
    tear: ['撕裂强度',100,0,100],
    glitch: ['RGB 错位',75,0,100],
  }],
  ['画面亮度与纹理', {
    brightness: ['发光亮度',100,0,160],
    vignette: ['暗角强度',100,0,160],
    grain: ['噪点强度',25,0,100],
    scan: ['扫描线强度',25,0,100],
    scanSpacing: ['扫描线间距',2,1,10,'px'],
  }],
];
const playback = {speed:['播放速度',1,.5,2,'×',.05], volume:['音量',75,0,100]};
const design = Object.assign({}, ...groups.map(([, fields]) => fields));
const ranges = {...design, ...playback};
const values = Object.fromEntries(Object.entries(ranges).map(([k, [,value]]) => [k,value]));
// Keep the old storage limit for lossless imports. displayText() limits
// both new edits and the visible title to four characters.
const textFields = {mainText:24, leftText:20, rightText:20, menuText:16, rollText:240};
const enums = {sourcePreset:ORIGINAL_KEYS, fontStyle:['heavy','condensed','mono'],
  ending:['black','hold','loop'], audioMode:['original','custom','silent']};

function defaults(key) {
  const label = ORIGINAL_KEYS.includes(key) ? key : 'NEW';
  return {mainText:NUMBERS[key] || '10', leftText:'<' + label, rightText:'>', menuText:label,
    sourcePreset:label === 'NEW' ? 'EZ' : label, rollText:'', fontStyle:'heavy',
    textColor:'#c8c8c8', bgColor:'#010101', ending:'black', audioMode:'original', ...values};
}
function sanitize(value, key) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('预设格式错误');
  const result = defaults(key);
  for (const [field,max] of Object.entries(textFields)) {
    if (typeof value[field] === 'string') result[field] = value[field].slice(0,max);
  }
  for (const [field,[,,min,max,,step=1]] of Object.entries(ranges)) {
    if (!Number.isFinite(value[field])) continue;
    const v = Math.max(min,Math.min(max,value[field]));
    result[field] = step === 1 ? Math.round(v) : v;
  }
  // Old saves tied scan lines to grain and tears to the grey flash.
  // Full-frame inversions are deliberately independent, even for flash=0.
  if (!Number.isFinite(value.scan)) result.scan = result.grain;
  if (!Number.isFinite(value.tear)) result.tear = Math.min(100,Math.round(result.flash*100/65));
  for (const [field,options] of Object.entries(enums)) if (options.includes(value[field])) result[field] = value[field];
  for (const field of ['textColor','bgColor']) if (/^#[\da-f]{6}$/i.test(value[field])) result[field] = value[field];
  return result;
}

// Only carry validated preset fields through v2. In particular a legacy
// override cannot replace the Studio design, fonts or option identity.
export function presetOverrides(input){
  const clean=sanitize(input,'EZ');
  return Object.fromEntries(Object.entries(clean).filter(([key])=>
    !['mainText','menuText','leftText','rightText','sourcePreset'].includes(key) && Object.hasOwn(input,key)));
}

export const presetFamily=style=>style==='mono'?'Consolas':style==='condensed'?'Impact':'Saira';

// Map Studio's global design to per-option values. The two renderers
// use different coordinate systems, so normalize against their defaults.
export function studioPreset(data) {
  const d = data.design || {};
  const patch = {};
  const mappings = {
    numberSize:['numberSize',320/400], numberWidth:['numberWidth',100/1.15],
    numberGap:['numberGap',225/260], rowPitch:['rowPitch',520/300],
    glow:['numberGlowStrength',60/.85], glowRadius:['numberGlowRadius',17/45],
    labelSize:['labelSize',32/24], introGap:['optionGap',100/105],
    introSize:['introSize',100/1.7], finalColumns:['finalColumns',1],
    gatherTime:['selectDuration',43/.85],expandTime:['expandDuration',15/.75],
    finalGap:['finalColumnGap',229/170], rollSpeed:['rollSpeed',1],
    trail:['motionBlur',70/1.75], glitch:['glitchStrength',75/1.5], tear:['glitchStrength',100/1.5],
    flashBrightness:['flashBrightness',1], washBrightness:['washBrightness',1],
    brightness:['numberBrightness',100/200], grain:['noiseStrength',25/.8],
    scan:['scanLineStrength',25/.09], scanSpacing:['scanLineSpacing',2/6],
  };
  for (const [key,[source,factor]] of Object.entries(mappings)) {
    if (Number.isFinite(d[source])) patch[key] = d[source]*factor;
  }
  if(Number.isFinite(d.labelLeft))patch.labelLeft=(d.labelLeft-60)*4/3;
  if(Number.isFinite(d.labelRight))patch.labelRight=(d.labelRight-660)*4/3;
  if(Number.isFinite(d.pressOpacity))patch.pressDepth=(1-d.pressOpacity)*100/.9;
  if(Number.isFinite(d.edgeBrightness))patch.vignette=((d.centerBrightness??1)-d.edgeBrightness)*250;
  const colors=data.theme?.colors, family=data.typography?.number?.family;
  if(colors?.number && colors.number!=='#ffffff')patch.textColor=colors.number;
  if(colors?.background && colors.background!=='#000000')patch.bgColor=colors.background;
  if(family)patch.fontStyle=enums.fontStyle.find(style=>presetFamily(style)===family);
  if(data.audio?.source==='custom')patch.audioMode='custom';
  if (data.audio?.muted || data.audio?.source === 'none') patch.audioMode = 'silent';
  if (Number.isFinite(data.audio?.volume)) patch.volume = data.audio.volume*100;
  return sanitize(patch,'EZ');
}

function studioProject(data) {
  const patch=studioPreset(data),preview=data.preview??{};
  const keys = [], presets = {};
  let selected;
  for (const [i,option] of data.options.entries()) {
    if (typeof option?.label !== 'string' || !['string','number'].includes(typeof option.value)) throw Error('选项格式错误');
    const label = option.label, id = String(option.id ?? '').toUpperCase();
    const sourcePreset = [option.sourcePreset,id,label.toUpperCase()].find(k => ORIGINAL_KEYS.includes(k)) || 'EZ';
    const key = ORIGINAL_KEYS.includes(id) && !keys.includes(id) ? id : 'CUSTOM' + (i+1);
    keys.push(key);
    if (option.id != null && option.id === preview.selectedId) selected = key;
    presets[key] = {...patch,...presetOverrides(option.legacy??{}), mainText:String(option.value), menuText:label, leftText:option.leftText ?? '<' + label, rightText:option.rightText ?? '>', sourcePreset};
  }
  return {keys,presets,selected,view:preview.view,aspect:preview.aspect};
}

function decode(data) {
  if (!data || (data.version !== undefined && ![1,2].includes(data.version))) throw Error('配置版本无效');
  if (Array.isArray(data.options) && (!data.format || data.format === 'signal-studio')) data = studioProject(data);
  if (!data.presets) throw Error('配置缺少选项');
  const keys = data.keys ?? ORIGINAL_KEYS;
  if (!Array.isArray(keys) || !keys.length || keys.length > MAX_OPTIONS || new Set(keys).size !== keys.length ||
      keys.some(key => typeof key !== 'string' || !/^[A-Z][A-Z0-9_-]{0,23}$/.test(key))) throw Error('选项列表无效');
  const presets = Object.fromEntries(keys.map(key => [key,sanitize(data.presets[key],key)]));
  return {keys, presets, selected:keys.includes(data.selected) ? data.selected : keys[0],
    view:data.view === 'grid' ? 'grid' : 'single', aspect:data.aspect};
}

export { ORIGINAL_KEYS, NUMBERS, MAX_OPTIONS, groups, design, ranges, textFields, defaults, decode };
