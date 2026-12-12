// BERT WordPiece 토크나이저 (KoELECTRA v3: do_lower_case=false, 악센트 제거 없음).
// 파이썬 transformers와 같은 결과를 내야 한다. 검증: tests/unit/wordpiece.test.mjs (Colab이 만든 tokcases.json과 비교)
(function (root) {
  const isWs = (ch) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || /\p{Zs}/u.test(ch);
  const isControl = (ch) => !(ch === '\t' || ch === '\n' || ch === '\r') && /[\p{Cc}\p{Cf}]/u.test(ch);
  const isPunct = (ch) => {
    const cp = ch.codePointAt(0);
    if ((cp >= 33 && cp <= 47) || (cp >= 58 && cp <= 64) || (cp >= 91 && cp <= 96) || (cp >= 123 && cp <= 126)) return true;
    return /\p{P}/u.test(ch);
  };
  const isCjk = (cp) => (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x2a6df) ||
    (cp >= 0x2a700 && cp <= 0x2b73f) || (cp >= 0x2b740 && cp <= 0x2b81f) || (cp >= 0x2b820 && cp <= 0x2ceaf) ||
    (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x2f800 && cp <= 0x2fa1f);

  function basic(text) {
    let s = '';
    for (const ch of text) {
      const cp = ch.codePointAt(0);
      if (cp === 0 || cp === 0xfffd || isControl(ch)) continue;
      if (isWs(ch)) s += ' ';
      else if (isCjk(cp)) s += ` ${ch} `;
      else s += ch;
    }
    const out = [];
    for (const word of s.split(' ')) {
      if (!word) continue;
      let cur = '';
      for (const ch of word) {
        if (isPunct(ch)) { if (cur) out.push(cur); out.push(ch); cur = ''; } else cur += ch;
      }
      if (cur) out.push(cur);
    }
    return out;
  }

  function create(vocabText) {
    const vocab = new Map();
    vocabText.split(/\r?\n/).forEach((t, i) => { if (t !== '' && !vocab.has(t)) vocab.set(t, i); });
    const id = (t) => vocab.get(t);
    const UNK = id('[UNK]'), CLS = id('[CLS]'), SEP = id('[SEP]'), PAD = id('[PAD]') ?? 0;

    function wordpiece(word) {
      const chars = Array.from(word);
      if (chars.length > 100) return [UNK];
      const ids = [];
      let start = 0;
      while (start < chars.length) {
        let end = chars.length, found = null;
        while (start < end) {
          const sub = (start > 0 ? '##' : '') + chars.slice(start, end).join('');
          if (vocab.has(sub)) { found = vocab.get(sub); break; }
          end--;
        }
        if (found === null) return [UNK];
        ids.push(found);
        start = end;
      }
      return ids;
    }

    function encode(text, maxLen = 96) {
      const ids = [];
      for (const w of basic(text)) ids.push(...wordpiece(w));
      return [CLS, ...ids.slice(0, maxLen - 2), SEP];
    }

    // 묶음 입력: 가장 긴 문장 길이에 맞춰 PAD
    function batch(texts, maxLen = 96) {
      const seqs = texts.map((t) => encode(t, maxLen));
      const len = Math.max(...seqs.map((s) => s.length));
      const n = seqs.length;
      const inputIds = new BigInt64Array(n * len), mask = new BigInt64Array(n * len), types = new BigInt64Array(n * len);
      seqs.forEach((s, r) => {
        for (let c = 0; c < len; c++) {
          inputIds[r * len + c] = BigInt(c < s.length ? s[c] : PAD);
          mask[r * len + c] = c < s.length ? 1n : 0n;
        }
      });
      return { inputIds, mask, types, dims: [n, len] };
    }

    return { encode, batch, size: vocab.size };
  }

  const api = { create, basic };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.ZST = root.ZST || {}).wordpiece = api;
})(typeof self !== 'undefined' ? self : globalThis);
