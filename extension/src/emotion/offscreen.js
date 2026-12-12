// offscreen 문서: 문장들 → 8개 감정 확률. 모델·사전은 확장 폴더(models/emotion)에 들어 있다.
(() => {
  const base = chrome.runtime.getURL('models/emotion/');
  ort.env.wasm.numThreads = 1; // offscreen 문서는 교차 출처 격리가 아니라 스레드를 못 쓴다
  ort.env.wasm.wasmPaths = chrome.runtime.getURL('vendor/ort/');

  let ready = null;
  const load = () => (ready ||= (async () => {
    const t0 = performance.now();
    const [meta, vocab] = await Promise.all([
      fetch(base + 'meta.json').then((r) => r.json()),
      fetch(base + 'vocab.txt').then((r) => r.text()),
    ]);
    const tok = ZST.wordpiece.create(vocab);
    const session = await ort.InferenceSession.create(base + 'emotion.int8.onnx', { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return { meta, tok, session, loadMs: performance.now() - t0 };
  })().catch((e) => { ready = null; throw e; }));

  async function classify(texts) {
    const m = await load();
    const t0 = performance.now();
    const b = m.tok.batch(texts, m.meta.maxLen);
    const out = await m.session.run({
      input_ids: new ort.Tensor('int64', b.inputIds, b.dims),
      attention_mask: new ort.Tensor('int64', b.mask, b.dims),
      token_type_ids: new ort.Tensor('int64', b.types, b.dims),
    });
    const L = m.meta.labels.length, logits = out.logits.data;
    const probs = texts.map((_, r) => Array.from({ length: L }, (_, k) => 1 / (1 + Math.exp(-logits[r * L + k]))));
    return { probs, meta: { labels: m.meta.labels, threshold: m.meta.threshold, intensityCuts: m.meta.intensityCuts }, ms: performance.now() - t0, loadMs: m.loadMs };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, send) => {
    if (!msg || msg.target !== 'offscreen') return false;
    const job = msg.type === 'emotion/classify' ? classify(msg.texts || []) : load().then((m) => ({ loadMs: m.loadMs }));
    job.then((r) => send({ ok: true, ...r }), (e) => send({ ok: false, error: String(e && e.message || e) }));
    return true;
  });
})();
