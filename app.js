/* SIGNAL / Motion Lab — dependency-free, local-first Canvas reconstruction. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {displayText, MAX_CHARS} = window.SignalCore;
  const {ORIGINAL_KEYS, NUMBERS, MAX_OPTIONS, defaults, decode, ranges, groups, design, textFields} = window.SignalSettings;
  const KEYS = [...ORIGINAL_KEYS];
  const DURATION = 17.4;
  const STORAGE_KEY = 'signal-motion-lab.v1';
  let presets = Object.fromEntries(KEYS.map(key => [key, defaults(key)]));
  let selected = 'AT', storageAvailable = true;
  const dimensions = {'16:9':[1920,1080], '4:3':[1440,1080], '1:1':[1080,1080], '9:16':[1080,1920]};
  let view = 'single', aspect = '16:9';
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) {
      const project = decode(saved);
      KEYS.splice(0, KEYS.length, ...project.keys);
      ({presets,selected,view} = project);
      if (Object.hasOwn(dimensions,project.aspect)) aspect = project.aspect;
    }
  } catch { storageAvailable = false; }
  // Local media URLs cannot survive a reload. Fall back honestly to the original track.
  for (const key of KEYS) if (presets[key].audioMode === 'custom') presets[key].audioMode = 'original';
  const customAudio = {};
  let time = 4, initialStill = true, playing = false, mode = 'render', muted = false;
  let lastNow = performance.now(), dirty = true, toastTimer;
  const scene = $('scene'), sceneContext = scene.getContext('2d', {alpha:false});
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 720;
  const ctx = canvas.getContext('2d', {alpha:false});
  const renderer = new window.SignalCore.SignalRenderer(canvas);
  let fontsReady = false;
  const frameAt = t => Math.floor(t * 30 + 1e-7);
  const audio = new Audio(); audio.preload = 'auto';
  const reference = $('reference');
  let audioToken = 0;
  const cfg = () => presets[selected];
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  function toast(message) { $('toast').textContent = message; $('toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 3200); }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(projectData())); storageAvailable = true; }
    catch { storageAvailable = false; }
    $('form-status').textContent = storageAvailable ? '' : '浏览器无法保存，请导出配置备份';
  }
  function buildControls() {
    function addRange(parent, field) {
      const [label,,min,max,unit='%',step=1] = ranges[field];
      const row = document.createElement('div');
      row.className = 'design-field';
      row.innerHTML = '<div class="design-field-header"><label></label><div class="design-value"><input type="number"><span></span></div></div><input type="range">';
      const [number, slider] = row.querySelectorAll('input');
      number.id = field + 'Value';
      slider.id = field;
      slider.setAttribute('aria-label', label + '滑块');
      for (const input of [number, slider]) Object.assign(input, {min, max, step});
      const title = row.querySelector('label');
      title.textContent = label;
      title.htmlFor = number.id;
      row.querySelector('span').textContent = unit;
      number.addEventListener('input', () => {
        if (!number.validity.valid || !number.value) return;
        slider.value = number.value;
        slider.dispatchEvent(new Event('input'));
      });
      number.addEventListener('change', () => { number.value = slider.value; });
      parent.append(row);
    }
    function group(parent, name, fields, open = false) {
      const details = document.createElement('details');
      details.className = 'design-group';
      details.open = open;
      const title = document.createElement('summary');
      title.textContent = name;
      details.append(title);
      for (const key of Object.keys(fields)) addRange(details, key);
      $(parent).append(details);
    }
    for (const [index,[name,fields]] of groups.entries()) {
      group(index < 4 ? 'design-groups' : 'effects', name, fields, index === 0);
    }
    addRange($('playback-fields'), 'speed');
    addRange($('playback-fields'), 'volume');
  }
  function syncForm() {
    const c = cfg();
    for (const field of Object.keys(c)) {
      if (!$(field)) continue;
      $(field).value = c[field];
      if (ranges[field]) $(field + 'Value').value = c[field];
    }
    $('selected-option').value = selected;
    $('audioName').textContent = c.audioMode === 'silent' ? '无声' : c.audioMode === 'custom' && customAudio[selected] ? customAudio[selected].name : c.sourcePreset + ' / 原片音轨';
    $('uploadHint').textContent = customAudio[selected] ? '已载入 ' + customAudio[selected].name + '，仅在本次页面中使用。' : '本地音频从第 0 秒开始播放，仅在本次页面中使用。';
  }
  function updateTransport() {
    document.querySelector('.play-icon').textContent = playing ? 'Ⅱ' : '▶';
    $('play-label').textContent = playing ? '暂停' : time >= DURATION ? '重播' : '播放';
    $('timeline').value = time;
    $('timeline').style.setProperty('--fill', time / DURATION * 100 + '%');
    $('current-time').textContent = time.toFixed(2).padStart(5, '0');
    const f = Math.min(frameAt(time), 521);
    const phase = f < 30 ? '开场' : f < 74 ? '收拢' : f < 119 ? '滚入' : f < 162 ? '停稳' : f < 265 ? '加速' : f < 350 ? '高位推进' : f < 417 ? '高速滚动' : f < 455 ? '退场' : '黑场';
    $('stageState').textContent = (mode === 'source' ? cfg().sourcePreset + '.mp4' : phase) + ' · F' + String(f).padStart(3,'0');
    $('sound').textContent = muted ? '声音关闭' : '声音开启';
    $('sound').setAttribute('aria-pressed', String(!muted));
  }

  function applySoundSettings() {
    audio.volume = cfg().volume / 100;
    audio.muted = muted || cfg().audioMode === 'silent';
    audio.playbackRate = cfg().speed;
    reference.volume = cfg().volume / 100; reference.muted = muted; reference.playbackRate = cfg().speed;
  }
  function setTracks() {
    ++audioToken; audio.pause(); reference.pause();
    audio.src = cfg().audioMode === 'custom' && customAudio[selected] ? customAudio[selected].url : 'assets/' + cfg().sourcePreset + '.m4a';
    reference.src = cfg().sourcePreset + '.mp4';
    applySoundSettings();
  }
  function safeSeek(media, value) { try { media.currentTime = Math.min(value, Number.isFinite(media.duration) ? media.duration : DURATION); } catch { /* metadata is still loading */ } }
  async function playMedia() {
    const token = ++audioToken;
    const media = mode === 'source' ? reference : audio;
    if (mode !== 'source' && cfg().audioMode === 'silent') return;
    safeSeek(media, time); applySoundSettings();
    try { if (Number.isFinite(media.duration) && time >= media.duration) return; await media.play(); if (!playing) media.pause(); }
    catch (error) { if (error.name !== 'AbortError' && token === audioToken && playing) toast(mode === 'source' ? '原视频无法播放，请确认 MP4 与 HTML 在同一文件夹。' : '音频未能播放，请在「声音」中重新选择音轨。'); }
  }
  function pause() { playing = false; ++audioToken; audio.pause(); reference.pause(); updateTransport(); dirty = true; }
  function play() {
    if (time >= DURATION || initialStill) time = 0;
    initialStill = false;
    playing = true; lastNow = performance.now(); dirty = true; updateTransport(); playMedia();
  }
  function restart() { time = 0; play(); }
  function seek(value, still = false) { initialStill = still; time = clamp(value, 0, DURATION); safeSeek(audio, time); safeSeek(reference, playing ? time : Math.min(DURATION,(frameAt(time)+.25)/30)); lastNow = performance.now(); dirty = true; updateTransport(); }
  function select(key) {
    if (!KEYS.includes(key)) return;
    pause();
    selected = key;
    setTracks();
    syncForm();
    save();
    seek(time, initialStill);
  }
  function switchMode(value) {
    if (mode === value) return;
    const resume = playing;
    pause();
    mode = value;
    scene.hidden = mode === 'source';
    reference.hidden = !scene.hidden;
    $('sourceView').setAttribute('aria-pressed', String(scene.hidden));
    $('sourceView').textContent = scene.hidden ? '实时动画' : '原片对照';
    $('export-frames').disabled = scene.hidden || !fontsReady;
    seek(time, initialStill);
    if (resume) play();
  }
  function setView(value) {
    view = value;
    if (view === 'single') gridRenderers.clear();
    switchMode('render');
    $('view-grid').setAttribute('aria-pressed', String(view === 'grid'));
    $('view-single').setAttribute('aria-pressed', String(view === 'single'));
    $('single-select-wrap').hidden = view !== 'single';
    dirty = true;
    save();
  }
  function setAspect(value) {
    aspect = value;
    const [width, height] = dimensions[aspect];
    $('stage').dataset.aspect = aspect;
    $('aspect-select').value = aspect;
    $('resolution').textContent = width + ' × ' + height;
    $('aspect-note').hidden = aspect === '16:9';
    $('aspect-note').textContent = aspect + ' · 自适应缩放 · ' + width + ' × ' + height;
    scene.width = width;
    scene.height = height;
    dirty = true;
  }

  // Keep each reel at its calibrated 960 × 720. Layout and export only scale
  // completed frames. The source video never enters the animation canvas.
  function draw(t, output = sceneContext) {
    if (!fontsReady) return;
    const {width, height} = output.canvas;
    const keys = view === 'grid' ? KEYS : [selected];
    const options = KEYS.map(id => ({id, label: presets[id].menuText}));
    let columns = 1, scale = 0;
    for (let n = 1; n <= keys.length; n++) {
      const fit = Math.min(width / (960 * n), height / (720 * Math.ceil(keys.length / n)));
      if (fit > scale) { scale = fit; columns = n; }
    }
    const w = 960 * scale, h = 720 * scale;
    const top = (height - Math.ceil(keys.length / columns) * h) / 2;
    output.fillStyle = '#000';
    output.fillRect(0, 0, width, height);
    keys.forEach((key, i) => {
      const c = presets[key];
      const f = t >= DURATION && c.ending === 'hold' ? 120 : frameAt(t);
      if (f < 74) {
        ctx.fillStyle = c.bgColor;
        ctx.fillRect(0, 0, 960, 720);
        window.SignalSelection.selection(ctx, f / 30, options, key, c, false);
      } else {
        const engine = view === 'single' ? renderer : gridEngine(c);
        engine.render(f, c);
        if (f < 455) window.ReferenceEffects.apply(ctx, f / 30, c, engine);
      }
      const row = Math.floor(i / columns);
      const count = Math.min(columns, keys.length - row * columns);
      output.drawImage(canvas, (width - count * w) / 2 + (i % columns) * w, top + row * h, w, h);
    });
  }
  const gridRenderers = new Map();
  function gridEngine(c) {
    // Share the large glyph and shutter buffers across matching designs.
    // Remove obsolete designs as sliders change instead of caching each step.
    const style = p => [p.fontStyle,p.glow,p.glowRadius,p.grain,p.scan,p.scanSpacing].join('/');
    const key = style(c);
    if (!gridRenderers.has(key)) {
      const active = new Set(KEYS.map(id => style(presets[id])));
      for (const id of gridRenderers.keys()) if (!active.has(id)) gridRenderers.delete(id);
      gridRenderers.set(key, new window.SignalCore.SignalRenderer(canvas));
    }
    return gridRenderers.get(key);
  }


  function tick(now) {
    const elapsed = Math.max(0, (now - lastNow) / 1000); lastNow = now;
    if (playing) {
      const previous = frameAt(time);
      if (mode === 'source') {
        if (!reference.paused && !reference.seeking) time = reference.currentTime;
      } else {
        // Once the media clock is moving, it is the master clock. Silent / exhausted
        // custom tracks use wall time so a short upload cannot freeze the animation.
        if (!audio.paused && !audio.ended && audio.readyState >= 2) time = audio.currentTime;
        else time += elapsed * cfg().speed;
      }
      time = Math.min(time, DURATION);
      if (time >= DURATION - .015) { if (cfg().ending === 'loop') restart(); else { time = DURATION; pause(); } }
      if (previous !== frameAt(time)) dirty = true;
    }
    if (dirty) {
      if (mode === 'render') draw(time);
      updateTransport();
      dirty = false;
    }
    requestAnimationFrame(tick);
  }
  reference.addEventListener('ended', () => { if (mode === 'source' && playing) { if (cfg().ending === 'loop') restart(); else {time = DURATION; pause();} } });
  reference.addEventListener('loadedmetadata', () => { if (mode === 'source') safeSeek(reference, playing ? time : Math.min(DURATION,(frameAt(time)+.25)/30)); });
  reference.addEventListener('error', () => { if (mode === 'source') {pause(); toast('无法打开原视频，请将四个 MP4 保留在 HTML 同级目录。');} });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });

  function optionLabel(key) {
    const c = presets[key];
    return (c.menuText || key) + ' · ' + displayText(c.mainText);
  }
  function renderOptions() {
    const list = $('option-list'), picker = $('selected-option');
    list.replaceChildren();
    picker.replaceChildren();
    $('quick-select').replaceChildren();
    KEYS.forEach((key, index) => {
      const c = presets[key];
      const row = document.createElement('div');
      row.className = 'option-row';
      row.innerHTML = '<span class="row-index"></span><input maxlength="16" autocomplete="off" spellcheck="false"><input class="number-input" autocomplete="off" spellcheck="false"><div class="option-actions"><span class="legacy-text" hidden></span><button class="move-option">↑</button><button class="move-option">↓</button><button class="remove-option">×</button></div>';
      row.querySelector('span').textContent = String(index + 1).padStart(2, '0');
      const [name, number] = row.querySelectorAll('input');
      const [up, down, remove] = row.querySelectorAll('button');
      const option = new Option(optionLabel(key), key);
      picker.append(option);
      const quick = document.createElement('button');
      quick.textContent = option.text;
      quick.onclick = () => { closeAdvanced(); setView('single'); select(key); };
      $('quick-select').append(quick);
      for (const [el, action] of [[name,'名称'],[number,'数字或文字'],[up,'前移'],[down,'后移'],[remove,'删除']]) {
        el.setAttribute('aria-label', '选项 ' + (index + 1) + ' ' + action);
      }
      name.value = c.menuText;
      // Keep the full legacy string in the saved project until this
      // specific input is edited. The renderer uses the same four characters.
      const note = row.querySelector('.legacy-text');
      number.value = displayText(c.mainText);
      number.title = '仅限英文字母或数字，最多 ' + MAX_CHARS + ' 字';
      number.setAttribute('aria-description', number.title);
      if (number.value !== c.mainText) {
        note.hidden = false;
        note.textContent = '已过滤旧值';
        note.title = '原文为「' + c.mainText + '」，修改此栏前保留原文。';
        number.title = note.title;
      }
      for (const input of [name, number]) {
        input.oninput = event => {
          if (event.isComposing) return;
          if (input === number) {
            const value = displayText(number.value);
            if (number.value !== value) number.value = value;
            if (value === displayText(c.mainText)) return;
            note.hidden = true;
            number.title = '仅限英文字母或数字，最多 ' + MAX_CHARS + ' 字';
          }
          if (key !== selected) select(key);
          switchMode('render');
          if (input === name) {
            if (c.leftText === '<' + c.menuText) $('leftText').value = c.leftText = '<' + name.value;
            c.menuText = name.value;
          } else c.mainText = number.value;
          option.text = quick.textContent = optionLabel(key);
          if (!playing && (input === number || frameAt(time) >= 455)) seek(4, true);
          dirty = true;
          save();
        };
        input.oncompositionend = input.oninput;
      }
      up.disabled = index === 0;
      down.disabled = index === KEYS.length - 1;
      remove.disabled = KEYS.length === 1;
      up.onclick = () => moveOption(index, index - 1);
      down.onclick = () => moveOption(index, index + 1);
      remove.onclick = () => {
        if (KEYS.length <= 1) return;
        KEYS.splice(index, 1);
        delete presets[key];
        gridRenderers.clear();
        if (customAudio[key]) { URL.revokeObjectURL(customAudio[key].url); delete customAudio[key]; }
        if (selected === key) select(KEYS[Math.min(index, KEYS.length - 1)]);
        renderOptions(); save();
      };
      list.append(row);
    });
    picker.value = selected;
    $('option-count').textContent = KEYS.length + ' / ' + MAX_OPTIONS;
    $('add-option').disabled = KEYS.length >= MAX_OPTIONS;
    $('add-option').textContent = $('add-option').disabled ? '已达 ' + MAX_OPTIONS + ' 项上限' : '＋ 添加选项';
    dirty = true;
  }
  function moveOption(index, next) {
    [KEYS[index], KEYS[next]] = [KEYS[next], KEYS[index]];
    renderOptions(); save();
  }
  $('add-option').onclick = () => {
    if (KEYS.length >= MAX_OPTIONS) return;
    let index = 1;
    while (KEYS.includes('CUSTOM' + index)) index++;
    const key = 'CUSTOM' + index;
    presets[key] = defaults(key);
    presets[key].menuText = 'NEW ' + index;
    presets[key].leftText = '<NEW ' + index;
    KEYS.push(key);
    switchMode('render');
    renderOptions();
    select(key);
    seek(4, true);
    $('option-list').lastElementChild.querySelector('input').select();
  };
  $('selected-option').onchange = e => select(e.target.value);
  $('view-single').onclick = () => setView('single');
  $('view-grid').onclick = () => setView('grid');
  $('aspect-select').onchange = e => { setAspect(e.target.value); save(); };
  $('play').onclick = () => playing ? pause() : play();
  $('restart').onclick = restart;
  $('still').onclick = () => { pause(); seek(4); };
  $('timeline').oninput = e => seek(+e.target.value);
  $('sound').onclick = () => { muted = !muted; applySoundSettings(); updateTransport(); };
  $('sourceView').onclick = () => switchMode(mode === 'source' ? 'render' : 'source');
  $('compare').onclick = () => { closeAdvanced(); $('sourceView').click(); };
  $('returnMenu').onclick = () => { closeAdvanced(); pause(); switchMode('render'); seek(0); };
  function jump(frame) { closeAdvanced(); pause(); seek(frame / 30); }
  for (const b of document.querySelectorAll('[data-frame]')) b.onclick = () => jump(+b.dataset.frame);
  $('prevFrame').onclick = () => jump(frameAt(time) - 1);
  $('nextFrame').onclick = () => jump(frameAt(time) + 1);
  async function fullscreen() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('stage').requestFullscreen(); }
    catch { toast('当前浏览器不支持全屏，可使用浏览器的 F11。'); }
  }
  $('fullscreen').onclick = $('exit-fullscreen').onclick = fullscreen;
  document.addEventListener('fullscreenchange', () => { $('exit-fullscreen').hidden = !document.fullscreenElement; });

  const advanced = $('advanced-dialog');
  function closeAdvanced() { if (advanced.open) advanced.close(); }
  $('advanced-open').onclick = () => {
    $('advanced-status').textContent = '当前选项 · ' + optionLabel(selected);
    $('advanced-open').setAttribute('aria-expanded', 'true');
    advanced.showModal();
  };
  $('advanced-close').onclick = closeAdvanced;
  advanced.onclose = () => $('advanced-open').setAttribute('aria-expanded', 'false');
  const tabs = document.querySelectorAll('[data-panel]');
  for (const button of tabs) {
    button.onclick = () => {
      for (const tab of tabs) {
        tab.setAttribute('aria-pressed', String(tab === button));
        $(tab.dataset.panel).hidden = tab !== button;
      }
    };
  }
  $('edit-audio').onclick = () => {
    closeAdvanced();
    $('audioMode').closest('details').open = true;
    $('audioMode').focus();
  };
  $('load-project').onclick = () => { closeAdvanced(); $('import-settings').click(); };
  $('save-project').onclick = () => { closeAdvanced(); $('export-settings').click(); };

  // When a control only affects a short burst, show it while editing.
  // Stay on a manually chosen frame if that effect is already visible.
  function frameForControl(field, f) {
    if (['inversion','flashBrightness'].includes(field)) return window.ReferenceEffects.isNegative(f) ? f : 75;
    if (['flash','washBrightness'].includes(field)) return [74,76,94,417,419].includes(f) ? f : 74;
    if (field === 'tear') return window.ReferenceEffects.isCut(f) ? f : 79;
    if (field === 'glitch') return window.ReferenceEffects.isCut(f) || (f >= 162 && f <= 165) ? f : 164;
    if (field === 'pressDepth') return f > 0 && f < 12 ? f : 5;
    if (field === 'gatherTime') return 73 - cfg().expandTime - Math.round(cfg().gatherTime * .42);
    if (field === 'expandTime') return 73 - Math.max(1,Math.round(cfg().expandTime * .25));
    if (['introGap','introSize','haloHeight'].includes(field)) return f < 50 ? f : 0;
    if (['rollSpeed','trail','finalGap','finalColumns'].includes(field)) return f >= 265 && f < 455 ? f : 359;
    if (field === 'labelExit') return Math.min(415,cfg().labelExit + 100);
    if (['labelSize','labelLeft','labelRight','labelY','leftText','rightText'].includes(field) && f >= cfg().labelExit) return 120;
    if (f < 74 && ['glow','scan','scanSpacing','bgColor'].includes(field)) return f;
    return f < 74 || f >= 455 ? 120 : f;
  }
  buildControls();
  for (const field of Object.keys(defaults('EZ'))) {
    if (field === 'menuText' || field === 'mainText' || field === 'rollText') continue;
    $(field).addEventListener('input', () => {
      if (field === 'audioMode' && $(field).value === 'custom' && !customAudio[selected]) {
        $(field).value = cfg().audioMode;
        toast('请先选择一个本地音频文件。');
        return;
      }
      cfg()[field] = ranges[field] ? +$(field).value : $(field).value;
      if (ranges[field] && document.activeElement !== $(field + 'Value')) $(field + 'Value').value = cfg()[field];
      if (field === 'audioMode' || field === 'sourcePreset') {
        setTracks();
        if (playing) playMedia(); else seek(time, initialStill);
        syncForm();
      }
      applySoundSettings();
      if (!['audioMode', 'sourcePreset', 'volume', 'ending', 'speed'].includes(field)) {
        switchMode('render');
        if (!playing) {
          const f = frameAt(time);
          const target = frameForControl(field, f);
          if (target !== f) seek(target / 30, true);
        }
      }
      dirty = true; save();
    });
  }
  $('reset-design').onclick = () => {
    const base = defaults(selected);
    for (const field of ['fontStyle','textColor','bgColor',...Object.keys(design)]) cfg()[field] = base[field];
    syncForm(); save(); dirty = true;
  };
  $('reset-current').onclick = () => {
    closeAdvanced(); pause(); presets[selected] = defaults(selected);
    setTracks(); renderOptions(); syncForm(); save(); seek(4, true);
  };
  $('reset').onclick = () => {
    const next = {};
    for (const key of ORIGINAL_KEYS) {
      const base = defaults(key);
      next[key] = {...base, ...presets[key]};
      for (const field of Object.keys(textFields)) next[key][field] = base[field];
    }
    replaceProject(ORIGINAL_KEYS, next, selected);
  };

  $('audioFile').addEventListener('change', async event => {
    const file = event.target.files[0]; event.target.value = ''; if (!file) return;
    if (file.size > 80 * 1024 * 1024) {toast('请选择小于 80 MB 的音频文件。'); return;}
    const key = selected, url = URL.createObjectURL(file), probe = new Audio();
    const valid = await new Promise(resolve => { const timeout = setTimeout(() => resolve(false), 10000); probe.onloadedmetadata = () => {clearTimeout(timeout); resolve(Number.isFinite(probe.duration));}; probe.onerror = () => {clearTimeout(timeout); resolve(false);}; probe.src = url; });
    probe.removeAttribute('src'); probe.load();
    if (!KEYS.includes(key)) { URL.revokeObjectURL(url); return; }
    if (!valid) {URL.revokeObjectURL(url); toast('浏览器无法解码该文件，请使用 MP3、WAV 或 M4A。'); return;}
    if (customAudio[key]) URL.revokeObjectURL(customAudio[key].url);
    customAudio[key] = {url, name: file.name}; presets[key].audioMode = 'custom';
    if (selected === key) {const resume = playing; setTracks(); syncForm(); if (resume) playMedia();}
    save(); toast('已为 ' + key + ' 替换音轨。');
  });
  function projectData() { return {version: 2, keys: KEYS, selected, presets, aspect, view}; }
  function replaceProject(keys, next, id) {
    pause();
    switchMode('render');
    gridRenderers.clear();
    for (const key of Object.keys(customAudio)) {
      if (keys.includes(key)) continue;
      URL.revokeObjectURL(customAudio[key].url);
      delete customAudio[key];
    }
    presets = next;
    KEYS.splice(0, KEYS.length, ...keys);
    selected = KEYS.includes(id) ? id : KEYS[0];
    renderOptions(); select(selected); seek(4, true);
  }
  function importProject(data) {
    const {keys,presets:next,selected:id,view:layout,aspect:ratio} = decode(data);
    for (const key of keys) {
      if (next[key].audioMode === 'custom' && !customAudio[key]) next[key].audioMode = 'original';
    }
    if (Object.hasOwn(dimensions, ratio)) setAspect(ratio);
    replaceProject(keys, next, id);
    setView(layout);
  }
  function download(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }
  $('export-settings').onclick = () => download(new Blob([JSON.stringify(projectData(), null, 2)], {type:'application/json'}), 'signal-presets.json');
  $('import-settings').onclick = () => $('settings-file').click();
  $('settings-file').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw Error();
      importProject(JSON.parse(await file.text()));
      toast('已导入 ' + KEYS.length + ' 组选项，自定义音频需另行选择。');
    } catch { toast('无法读取配置，请使用本工作台或 SIGNAL Studio v1 / v2 JSON。'); }
  };

  const library = $('template-dialog');
  const templateKey = STORAGE_KEY + '.templates';
  let templates = [], chosen = 0;
  try {
    const data = JSON.parse(localStorage.getItem(templateKey));
    if (Array.isArray(data)) templates = data.filter(item => item?.name && item?.project);
  } catch { /* Built-in templates remain usable without storage. */ }
  function showTemplates(index) {
    chosen = index;
    const gallery = $('template-gallery');
    gallery.replaceChildren();
    const names = [...ORIGINAL_KEYS.map(key => key + ' · ' + NUMBERS[key]), ...templates.map(item => item.name)];
    names.forEach((name, i) => {
      const card = document.createElement('div');
      card.className = 'template-card';
      card.setAttribute('role', 'listitem');
      card.innerHTML = '<button class="template-card-select"><span class="template-card-heading"><span class="template-card-title"></span><span class="template-category"></span></span></button>';
      const button = card.querySelector('button');
      button.setAttribute('aria-pressed', String(chosen === i));
      button.onclick = () => {
        chosen = i;
        for (const b of gallery.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === button));
        $('template-delete').disabled = chosen < ORIGINAL_KEYS.length;
      };
      card.querySelector('.template-card-title').textContent = name;
      card.querySelector('.template-category').textContent = i < ORIGINAL_KEYS.length ? '原片' : '本机';
      gallery.append(card);
    });
    $('template-delete').disabled = chosen < ORIGINAL_KEYS.length;
  }
  $('template-open').onclick = () => {
    $('template-status').textContent = '应用模板会替换当前选项。可先保存当前设置。';
    showTemplates(Math.max(0, ORIGINAL_KEYS.indexOf(selected)));
    library.showModal();
  };
  $('template-close').onclick = () => library.close();
  $('template-apply').onclick = () => {
    try {
      if (chosen < ORIGINAL_KEYS.length) {
        replaceProject(ORIGINAL_KEYS, Object.fromEntries(ORIGINAL_KEYS.map(key => [key, defaults(key)])), ORIGINAL_KEYS[chosen]);
        setView('single');
      } else importProject(templates[chosen - ORIGINAL_KEYS.length].project);
      library.close();
    } catch { $('template-status').textContent = '无法读取此模板。'; }
  };
  function storeTemplates(items, index) {
    try {
      localStorage.setItem(templateKey, JSON.stringify(items));
      templates = items;
      showTemplates(index);
    } catch { $('template-status').textContent = '浏览器无法保存模板，请使用导出配置。'; }
  }
  $('template-save').onclick = () => {
    const name = optionLabel(selected) + ' · ' + new Date().toLocaleString();
    storeTemplates([...templates, {name, project: structuredClone(projectData())}], ORIGINAL_KEYS.length + templates.length);
  };
  $('template-delete').onclick = () => storeTemplates(templates.filter((_, i) => i + ORIGINAL_KEYS.length !== chosen), 0);

  const dialog = $('frame-export-dialog');
  $('export-frames').onclick = () => {
    pause();
    $('export-status').textContent = '';
    dialog.showModal();
  };
  const exportFields = ['frame-start','frame-end','gif-size','gif-fps'];
  function exportControls(busy) {
    $('export-start').disabled = $('export-format').disabled = busy;
    for (const id of exportFields) $(id).disabled = busy || $('export-format').value === 'png';
  }
  $('export-format').onchange = () => exportControls(false);
  let exportId = 0;
  dialog.onclose = () => { ++exportId; exportControls(false); };
  $('export-start').onclick = async () => {
    const id = ++exportId;
    const active = () => id === exportId && dialog.open;
    const status = $('export-status');
    const basename = 'signal-' + (view === 'grid' ? 'grid' : selected);
    exportControls(true);
    try {
      if ($('export-format').value === 'png') {
        draw(time);
        const blob = await new Promise(resolve => scene.toBlob(resolve));
        if (active()) download(blob, basename + '-F' + frameAt(time) + '.png');
      } else {
        const start = $('frame-start').valueAsNumber, end = $('frame-end').valueAsNumber;
        if (!(start >= 0 && start < end && end <= DURATION)) {
          status.textContent = '请在 0 到 17.4 秒之间设置有效的时间范围。';
          return;
        }
        const fps = +$('gif-fps').value, count = Math.max(1, Math.ceil((end - start) * fps - 1e-8));
        const surface = document.createElement('canvas');
        const scale = +$('gif-size').value / Math.max(scene.width, scene.height);
        const width = surface.width = Math.round(scene.width * scale);
        const height = surface.height = Math.round(scene.height * scale);
        const output = surface.getContext('2d', {alpha:false, willReadFrequently:true});
        const pixels = i => {
          draw(start + i / fps, output);
          return output.getImageData(0, 0, width, height).data;
        };
        const {sampleColors, buildPalette, createGifEncoder, indexColors} = window.SignalGif;
        const histogram = new Map(), cache = new Map();
        status.textContent = '正在分析颜色…';
        const yieldTask = () => new Promise(resolve => setTimeout(resolve, 0));
        for (let i = 0; i < count; i += Math.max(1, Math.floor(count / 24))) {
          await yieldTask();
          if (!active()) return;
          sampleColors(histogram, pixels(i), 8);
        }
        const colors = buildPalette(histogram);
        const encoder = createGifEncoder(width, height, colors.palette);
        const delay = 100 / (fps * cfg().speed);
        for (let i = 0; i < count; i++) {
          await yieldTask();
          if (!active()) return;
          status.textContent = '正在编码 ' + (i + 1) + ' / ' + count;
          encoder.add(indexColors(pixels(i), colors, cache), Math.round((i+1)*delay) - Math.round(i*delay));
        }
        download(encoder.finish().blob, basename + '.gif');
      }
      if (active()) dialog.close();
    } catch { status.textContent = '导出失败，请尝试降低分辨率或缩短时间范围。'; }
    finally { if (active()) exportControls(false); }
  };

  document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]')) return;
    if (document.fullscreenElement && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.code === 'Space') { event.preventDefault(); playing ? pause() : play(); return; }
      if (event.code === 'KeyF') { event.preventDefault(); fullscreen(); return; }
      if (event.code === 'KeyR') { event.preventDefault(); restart(); return; }
    }
    if (event.ctrlKey || event.metaKey || event.altKey || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName)) return;
    if (event.code === 'Space') {event.preventDefault(); playing ? pause() : play();}
    if (event.key.toLowerCase() === 'r') restart();
    if (event.key.toLowerCase() === 'm') $('sound').click();
    if (event.key.toLowerCase() === 'f') fullscreen();
    if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      event.preventDefault();
      jump(frameAt(time) + (event.code === 'ArrowLeft' ? -1 : 1));
    }
    if (/^[1-8]$/.test(event.key) && KEYS[+event.key - 1]) {
      setView('single'); select(KEYS[+event.key - 1]);
    }
  });
  window.addEventListener('beforeunload', () => Object.values(customAudio).forEach(item => URL.revokeObjectURL(item.url)));
  renderOptions(); setTracks(); syncForm(); updateTransport();
  setAspect(aspect);
  $('view-grid').setAttribute('aria-pressed', String(view === 'grid'));
  $('view-single').setAttribute('aria-pressed', String(view === 'single'));
  $('single-select-wrap').hidden = view !== 'single';
  $('export-frames').disabled = true;
  if (!storageAvailable) $('form-status').textContent = '设置暂未读取，可导出配置备份';
  Promise.all([document.fonts.load('300 24px Saira'),document.fonts.load('800 320px Saira')]).catch(() => toast('本地字体加载失败，请确认 assets 文件夹完整。')).then(() => {
    fontsReady = true;
    dirty = true;
    $('loading').hidden = true;
    $('play').disabled = false;
    $('export-frames').disabled = mode === 'source';
    // Prepare one glyph per idle slice before the first flash. No work is
    // scheduled during a roll, and the clock never waits for this cache.
    const digits=Array.from(new Set('1'+displayText(cfg().mainText)+'084729356')).filter(d=>/^[0-9]$/.test(d));
    const idle=window.requestIdleCallback || (fn=>setTimeout(fn,40));
    function prepare() {
      if ((playing && time>=2.3) || mode!=='render')return;
      if (digits.length) {
        renderer.warmup(cfg(),digits.shift());
        idle(prepare);
      }
    }
    idle(prepare);
  });
  requestAnimationFrame(tick);
})();

