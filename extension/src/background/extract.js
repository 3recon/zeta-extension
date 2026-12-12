// FR-02·FR-14: 답변 1개 → 후보 노드 0~3개 + 화자별 감정 태그. 메시지당 추출기 호출은 1회.
// 데모(D22)와 Claude(D23) 결과를 같은 형식으로 고르고 검사한다(D25·D26).
ZST.extractCore = (() => {
  const MAX_NODES = 3;
  const str = (v, max) => ZST.norm(v).slice(0, max);

  // 원문에 실제로 있는 문장만 quote로 둔다(M6 원문 이동에 쓴다). 없으면 이름이 든 문장, 그것도 없으면 첫 문장.
  const fixQuote = (quote, name, text) => {
    const q = ZST.norm(quote);
    if (q && text.includes(q)) return q;
    const sents = ZST.demo.sentences(text);
    return sents.find((s) => name && s.includes(name)) || sents[0] || text.slice(0, 120);
  };

  function normalize(raw, { text, existingNames = [] }) {
    const emotions = (Array.isArray(raw.emotions) ? raw.emotions : [])
      .filter((e) => e && ZST.EMO.isKey(e.emotion))
      .map((e) => ({ speaker: str(e.speaker, 40) || ZST.NARRATOR, emotion: e.emotion, intensity: ZST.EMO.clampIntensity(e.intensity) }));
    if (!emotions.length) emotions.push({ speaker: ZST.NARRATOR, emotion: 'anticipation', intensity: 1 });

    const taken = new Set(existingNames.map((n) => ZST.norm(n)));
    const nodes = [];
    (Array.isArray(raw.nodes) ? raw.nodes : []).forEach((n, i) => {
      if (!n) return;
      const name = str(n.name, 40);
      if (!name || taken.has(name) || !ZST.KIND.isKey(n.kind)) return;
      const em = n.emotion && typeof n.emotion === 'object' ? n.emotion : { speaker: n.speaker, emotion: n.emotion, intensity: n.intensity };
      const emotion = ZST.EMO.isKey(em.emotion)
        ? { speaker: str(em.speaker, 40) || ZST.NARRATOR, emotion: em.emotion, intensity: ZST.EMO.clampIntensity(em.intensity) }
        : { ...emotions[0] };
      taken.add(name);
      nodes.push({
        kind: n.kind,
        name,
        summary: str(n.summary, 200) || name,
        quote: fixQuote(n.quote, name, text).slice(0, 300),
        emotion,
        reinject: str(n.reinject, 200) || name,
        order: typeof n.order === 'number' ? n.order : i,
      });
    });
    // FR-16: 강도 높은 장면 먼저, 같으면 나온 순서
    nodes.sort((a, b) => b.emotion.intensity - a.emotion.intensity || a.order - b.order);
    return { emotions, nodes: nodes.slice(0, MAX_NODES).map(({ order, ...n }) => n) };
  }

  // 입력: { text, segments, userText, existingNames }
  async function run(input) {
    const s = await ZST.settings.get();
    if (s.mode === 'claude') {
      if (!s.consent) throw new ZST.llm.LlmError('consent', '옵션 화면에서 대화 전송에 동의해야 Claude로 추출할 수 있어요.');
      if (!s.apiKey) throw new ZST.llm.LlmError('auth', '옵션 화면에서 API 키를 넣어 주세요.');
      const raw = await ZST.llm.extract({ apiKey: s.apiKey, model: s.model, input });
      return { source: 'claude', model: raw.model || s.model, ...normalize(raw, input) };
    }
    // 키 없음(기본): 노드는 사전, 감정은 온디바이스 모델(D34). 모델을 못 쓰면 사전 감정으로 내려간다.
    const scored = await modelScorer(input).catch(() => null);
    const raw = ZST.demo.extract(input, scored ? scored.score : undefined);
    return { source: scored ? 'local' : 'demo', modelMs: scored ? Math.round(scored.ms) : undefined, ...normalize(raw, input) };
  }

  // 답변의 모든 문장을 한 번에 분류하고, 블록·문장 단위 감정 판정 함수를 돌려준다
  async function modelScorer({ segments, text }) {
    if (!ZST.emotionModel) return null;
    const blocks = (segments && segments.length ? segments.map((s) => s.text) : [text]).filter(Boolean);
    const sents = blocks.flatMap((b) => ZST.demo.sentences(b));
    const { map, ms } = await ZST.emotionModel.classify(sents);
    const score = (t) => {
      let best = null;
      for (const s of ZST.demo.sentences(t)) {
        const e = map.has(s) ? map.get(s) : null;
        if (e && (!best || e.p > best.p)) best = e;
      }
      return best && { emotion: best.emotion, intensity: best.intensity };
    };
    return { score, ms };
  }

  return { run, normalize, fixQuote };
})();
