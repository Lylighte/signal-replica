// The editor, calibrated renderer and Studio exports use the same alphabet.
(() => {
  const MAX_CHARS = 4;
  const normalize = value => String(value ?? '').trim().replace(/[−－]/g,'-')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g,ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  // Older projects allowed a sign plus four digits. Drop a redundant
  // leading zero only when the numeric value can be preserved.
  const fromProject = value => normalize(value).replace(/^-0(?=\d{3}$)/,'-');
  const valid = value => value.length<=MAX_CHARS && /^(?:[0-9A-Za-z]+|-[0-9]+)$/.test(value);
  function displayText(value) {
    const text=normalize(value);
    if(text.startsWith('-'))return '-'+text.replace(/\D/g,'').slice(0,MAX_CHARS-1);
    return text.replace(/[^0-9A-Za-z]/g,'').slice(0,MAX_CHARS);
  }
  const magnitude = value => String(value).replace(/^-/,'');
  function alphabet(char) {
    if (char >= 'A' && char <= 'Z') return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (char >= 'a' && char <= 'z') return 'abcdefghijklmnopqrstuvwxyz';
    return '0123456789';
  }
  function symbolAt(char, delta) {
    const set = alphabet(char);
    const index = set.indexOf(char) + delta;
    return set[((index % set.length) + set.length) % set.length];
  }
  window.SignalSymbols = Object.freeze({MAX_CHARS, normalize, fromProject, valid, displayText, magnitude, alphabet, symbolAt});
})();
