// The editor, calibrated renderer and Studio exports use the same alphabet.
(() => {
  const MAX_CHARS = 4;
  const displayText = value => String(value ?? '').replace(/[０-９Ａ-Ｚａ-ｚ]/g,
    ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[^0-9A-Za-z]/g, '').slice(0, MAX_CHARS);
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
  window.SignalSymbols = Object.freeze({MAX_CHARS, displayText, alphabet, symbolAt});
})();
