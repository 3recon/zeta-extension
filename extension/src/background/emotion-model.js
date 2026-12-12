// 온디바이스 감정 분류기(D30~D34) 연결: 서비스 워커 ↔ offscreen 문서.
// 서비스 워커는 classic 스크립트라 WASM 실행기를 offscreen 문서에 둔다.
ZST.emotionModel = (() => {
  const URL_ = 'offscreen/emotion.html';
  let creating = null;
  let present = null;

  // 모델 파일은 확장에 기본으로 들어 있지 않다(FR-21 보류, D37·D38). 있을 때만 offscreen 문서를 띄운다.
  const available = () => (present ||= fetch(chrome.runtime.getURL('models/emotion/meta.json'))
    .then((r) => r.ok, () => false));

  async function ensure() {
    const ctx = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
    if (ctx.length) return;
    creating ||= chrome.offscreen
      .createDocument({ url: URL_, reasons: ['WORKERS'], justification: '감정 분류 모델(WASM)을 확장 안에서 실행해요. 네트워크를 쓰지 않아요.' })
      .catch((e) => { if (!/single offscreen/i.test(String(e))) throw e; })
      .finally(() => { creating = null; });
    await creating;
  }

  async function call(msg) {
    await ensure();
    const r = await chrome.runtime.sendMessage({ target: 'offscreen', ...msg });
    if (!r || !r.ok) throw new Error((r && r.error) || 'emotion-model');
    return r;
  }

  // 확률 → { emotion, intensity, p } | null (기준 미만이면 감정 없음)
  function pick(probs, meta) {
    let k = 0;
    probs.forEach((p, i) => { if (p > probs[k]) k = i; });
    const p = probs[k];
    if (p < meta.threshold) return null;
    const [c1, c2] = meta.intensityCuts;
    return { emotion: meta.labels[k], intensity: p < c1 ? 1 : p < c2 ? 2 : 3, p };
  }

  // 문장들을 한 번에 분류. 결과: Map(문장 → {emotion, intensity, p} | null)
  async function classify(sentences) {
    if (!(await available())) throw new Error('emotion-model: 모델 파일 없음');
    const uniq = [...new Set(sentences)];
    if (!uniq.length) return { map: new Map(), ms: 0 };
    const r = await call({ type: 'emotion/classify', texts: uniq });
    return { map: new Map(uniq.map((s, i) => [s, pick(r.probs[i], r.meta)])), ms: r.ms, loadMs: r.loadMs };
  }

  const warm = () => available().then((ok) => ok && call({ type: 'emotion/warm' })).catch(() => null);

  return { classify, warm, pick, available };
})();
