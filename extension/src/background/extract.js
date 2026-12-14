// FR-02·FR-14: 답변 1개 → 사건 0~3개(중요도 포함, v4) + 화자별 감정 태그. 메시지당 추출기 호출은 1회.
// 데모(D22)와 Claude(D23) 결과를 같은 형식으로 고르고 검사한다(D25·D26, v3 D51).
// 이미 있는 기억이 다시 나오면 같은 이름으로 돌려받는다. 합치기(FR-08)는 바깥 페이지 저장소가 한다.
ZST.extractCore = (() => {
  const MAX_NODES = 3;
  const str = (v, max) => ZST.norm(v).slice(0, max);
  const strs = (v, max, n) => (Array.isArray(v) ? v : []).map((x) => str(x, max)).filter(Boolean).slice(0, n);

  // 원문에 실제로 있는 문장만 quote로 둔다(M7 원문 이동에 쓴다). 없으면 이름이 든 문장, 그것도 없으면 첫 문장.
  const fixQuote = (quote, name, text) => {
    const q = ZST.norm(quote);
    if (q && text.includes(q)) return q;
    const sents = ZST.demo.sentences(text);
    return sents.find((s) => name && s.includes(name)) || sents[0] || text.slice(0, 120);
  };

  const normEmotion = (em, fallback) => (em && ZST.EMO.isKey(em.emotion)
    ? { speaker: str(em.speaker, 40) || ZST.NARRATOR, emotion: em.emotion, intensity: ZST.EMO.clampIntensity(em.intensity) }
    : { ...fallback });

  // 사건 1개 검사(v4: 사건만, D84). 다른 종류(물품 등)·빈 이름이면 null. 중요도는 1~3, 없으면 2.
  function normNode(n, i, text, fallbackEmotion) {
    if (!n) return null;
    if (n.kind != null && ZST.KIND.migrate(n.kind) !== 'event') return null;
    const kind = 'event';
    const name = str(n.name, 40);
    if (!name) return null;
    const imp = Number(n.importance);
    const em = n.emotion && typeof n.emotion === 'object' ? n.emotion : { speaker: n.speaker, emotion: n.emotion, intensity: n.intensity };
    const summary = str(n.summary, 200) || name;
    return {
      kind,
      name,
      aliases: strs(n.aliases, 40, 5).filter((a) => ZST.memKey(a) !== ZST.memKey(name)),
      summary,
      place: str(n.place, 30),
      people: strs(n.people, 40, 6),
      state: n.state === 'resolved' ? 'resolved' : 'open',
      links: strs(n.links, 40, 6),
      quote: fixQuote(n.quote, name, text).slice(0, 300),
      emotion: normEmotion(em, fallbackEmotion),
      reinject: str(n.reinject, 200) || summary,
      importance: Number.isInteger(imp) ? Math.min(3, Math.max(1, imp)) : 2,
      order: typeof n.order === 'number' ? n.order : i,
    };
  }

  // 근거 문장이 답변 원문에 실제로 있는가(따옴표·공백 차이는 무시). 원문에 없는 근거로는 조건을 체크하지 않는다(D83).
  const squash = (s) => ZST.norm(s).replace(/["'“”‘’「」『』]/g, '').replace(/\s+/g, '');
  const grounded = (quote, text) => {
    const q = squash(quote);
    return q.length >= 4 && squash(text).includes(q);
  };

  // FR-25·FR-26: 퀘스트 제안(최대 1개, 조건 2~4개)과 진행 판정(조건 번호 1부터 → 0부터, 근거 문장 확인)
  function normQuests(raw, text) {
    const offers = (Array.isArray(raw.quest_offers) ? raw.quest_offers : []).map((o) => o && ({
      title: str(o.title, 40),
      desc: str(o.desc, 160),
      conds: strs(o.conds, 60, 4),
      materials: strs(o.materials, 40, 3),
      start: str(o.start, 120),
    })).filter((o) => o && o.title && o.conds.length >= 2 && o.materials.length >= 2).slice(0, 1);
    const progress = (Array.isArray(raw.quest_progress) ? raw.quest_progress : []).map((p) => {
      if (!p) return null;
      const evidence = {};
      (Array.isArray(p.checks) ? p.checks : []).forEach((c) => {
        const i = Number(c && c.cond) - 1;
        if (!Number.isInteger(i) || i < 0 || i >= 4 || i in evidence) return;
        if (!grounded(c.quote, text)) return;
        evidence[i] = str(c.quote, 160);
      });
      const done = Object.keys(evidence).map(Number);
      return { questId: str(p.quest_id, 40), done, evidence };
    }).filter((p) => p && p.questId && p.done.length);
    return { offers, progress };
  }

  function normalize(raw, { text }) {
    const emotions = (Array.isArray(raw.emotions) ? raw.emotions : [])
      .filter((e) => e && ZST.EMO.isKey(e.emotion))
      .map((e) => normEmotion(e));
    if (!emotions.length) emotions.push({ speaker: ZST.NARRATOR, emotion: 'anticipation', intensity: 1 });

    const seen = new Set();
    const nodes = [];
    (Array.isArray(raw.nodes) ? raw.nodes : []).forEach((n, i) => {
      const v = normNode(n, i, text, emotions[0]);
      if (!v || seen.has(ZST.memKey(v.name))) return;
      seen.add(ZST.memKey(v.name));
      nodes.push(v);
    });
    // 중요한 사건 먼저, 같으면 강도 높은 장면, 같으면 나온 순서
    nodes.sort((a, b) => b.importance - a.importance || b.emotion.intensity - a.emotion.intensity || a.order - b.order);
    return { emotions, nodes: nodes.slice(0, MAX_NODES).map(({ order, ...n }) => n), quests: normQuests(raw, text) };
  }

  // Claude 또는 Gemini(D82). 데모면 null. 둘 다 같은 지시문·JSON 형식이라 결과 검사는 하나로 한다.
  async function llmSettings() {
    const s = await ZST.settings.get();
    const llm = ZST.settings.llmOf(s);
    if (!llm) return null;
    const who = llm.consentKey || llm.provider;
    const name = ZST.settings.PROVIDERS[who].name;
    if (!ZST.settings.consentedTo(s, who)) throw new ZST.llm.LlmError('consent', `옵션 화면에서 대화 전송에 동의해야 ${name}로 추출할 수 있어요.`);
    if (llm.relay) {
      if (!llm.relay.url) throw new ZST.llm.LlmError('auth', '옵션 화면에서 제작자 서버 주소를 넣어 주세요.');
      if (!llm.relay.code) throw new ZST.llm.LlmError('auth', '옵션 화면에서 접속 코드를 넣어 주세요.');
    } else if (!llm.apiKey) throw new ZST.llm.LlmError('auth', '옵션 화면에서 API 키를 넣어 주세요.');
    return { ...llm, client: llm.provider === 'gemini' ? ZST.gemini : ZST.llm };
  }

  // 입력: { text, segments, userText, memory, place, quests }
  async function run(input) {
    const s = await llmSettings();
    if (s) {
      const raw = await s.client.extract({ apiKey: s.apiKey, relay: s.relay, model: s.model, input });
      return { source: s.provider, model: raw.model || s.model, ...(raw.fallbackFrom ? { fallbackFrom: raw.fallbackFrom } : {}), ...normalize(raw, input) };
    }
    // 키 없음(기본): 기억은 사전, 감정은 온디바이스 모델(D34, 모델 파일이 없으면 사전 감정). FR-21은 보류.
    const scored = await modelScorer(input).catch(() => null);
    const raw = ZST.demo.extract(input, scored ? scored.score : undefined);
    return { source: scored ? 'local' : 'demo', modelMs: scored ? Math.round(scored.ms) : undefined, ...normalize(raw, input) };
  }

  // FR-04 수동 추가: 사용자가 고른 글 → 기억 초안 1개. 입력: { selection, text, segments, memory, place }
  // Claude 모드에서는 사용자가 버튼을 눌렀을 때만 고른 글로 1회 호출한다.
  async function runManual(input) {
    const s = await llmSettings();
    const fallback = () => normNode({ ...ZST.demo.manual(input), importance: 3 }, 0, input.text, { speaker: ZST.NARRATOR, emotion: 'anticipation', intensity: 1 });
    if (s) {
      const raw = await s.client.extract({ apiKey: s.apiKey, relay: s.relay, model: s.model, input, manual: true });
      const node = normalize(raw, input).nodes[0];
      return { source: s.provider, node: node ? { ...node, importance: 3 } : fallback() };
    }
    return { source: 'demo', node: fallback() };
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

  return { run, runManual, normalize, fixQuote };
})();
