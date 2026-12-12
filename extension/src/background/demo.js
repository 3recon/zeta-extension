// 데모 추출기 (D22): 고정 사전으로 후보 노드와 화자별 감정 태그를 만든다. 네트워크를 쓰지 않는다.
ZST.demo = (() => {
  const L = ZST.DEMO_LEXICON;
  const PARTICLE = '(?:을|를|이|가|은|는|의|에|에서|에게|께|께서|도|와|과|로|으로|만|까지|부터|처럼|이다|였|이었|이라|라)';

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 다른 단어의 일부(예: '약속'의 '약')에 걸리지 않도록 앞뒤 경계를 본다
  const wordRe = (w) => new RegExp(`(^|[^가-힣])${esc(w)}(?=$|[^가-힣]|${PARTICLE}(?:$|[^가-힣]))`);

  const sentences = (text) => text.split(/(?<=[.!?…。])\s+|(?<=[다요죠네])\s+(?=[가-힣"'“‘])/).map((s) => s.trim()).filter(Boolean);

  const scoreEmotion = (text) => {
    let best = null;
    for (const key of ZST.EMO.keys) {
      const hits = L.emotions[key].reduce((n, w) => n + (text.includes(w) ? 1 : 0), 0);
      if (hits && (!best || hits > best.hits)) best = { key, hits };
    }
    if (!best) return null;
    const boost = L.intensifiers.some((w) => text.includes(w)) ? 1 : 0;
    return { emotion: best.key, intensity: ZST.EMO.clampIntensity(best.hits + boost) };
  };

  // 재주입 문장(FR-02 필드, 요약형). 예: "주모가 두려워하며 다루던 장부", "두려움에 떨던 주모"
  const reinjectFor = (node, actor) => {
    const e = ZST.EMO.info[node.emotion.emotion];
    if (node.kind === 'person' && (!actor || actor === node.name)) return `${e.adj} ${node.name}`;
    const who = actor ? ZST.josa(actor, '이', '가') + ' ' : '';
    return `${who}${e.adverb} ${ZST.KIND.verb[node.kind]} ${node.name}`;
  };

  const persons = L.nodes.filter((n) => n.kind === 'person');
  // 서술 문장의 주어 후보: 문장에 나온 사전 속 인물 (없으면 null)
  const actorIn = (sent) => {
    const hit = persons.find((p) => [p.name, ...p.aliases].some((w) => wordRe(w).test(sent)));
    return hit ? hit.name : null;
  };

  // score: 문장(또는 블록) → { emotion, intensity } | null. 기본은 사전, 온디바이스 모델이 있으면 모델 결과(D34)
  const extract = ({ segments, text }, score = scoreEmotion) => {
    const segs = (segments && segments.length ? segments : [{ speaker: null, text }]).map((s) => ({ speaker: s.speaker || ZST.NARRATOR, text: s.text }));

    // 화자별 감정 태그 (FR-14). 한 화자에 여러 블록이면 가장 강한 것.
    const bySpeaker = new Map();
    segs.forEach((s) => {
      const e = score(s.text);
      if (!e) return;
      const prev = bySpeaker.get(s.speaker);
      if (!prev || e.intensity > prev.intensity) bySpeaker.set(s.speaker, { speaker: s.speaker, ...e });
    });
    const emotions = [...bySpeaker.values()];
    if (!emotions.length) emotions.push({ speaker: segs[0].speaker, emotion: 'anticipation', intensity: 1 }); // 메시지마다 최소 1개

    // 후보 노드: 사전 항목이 처음 나온 문장
    const nodes = [];
    L.nodes.forEach((entry) => {
      for (const [si, s] of segs.entries()) {
        const sent = sentences(s.text).find((x) => [entry.name, ...entry.aliases].some((w) => wordRe(w).test(x)));
        if (!sent) continue;
        const own = score(sent);
        const e = own || bySpeaker.get(s.speaker) || emotions[0];
        // 문장 자체에 감정이 없으면 장면(블록)의 감정을 빌리되, 그 감정을 문장 속 인물에게 씌우지 않는다
        const actor = s.speaker !== ZST.NARRATOR ? s.speaker : own ? actorIn(sent) : null;
        if (!own && !actor && entry.kind === 'person') {
          const short = sent.length > 24 ? `${sent.slice(0, 24)}…` : sent;
          nodes.push({
            kind: entry.kind, name: entry.name, summary: entry.summary || sent.slice(0, 80), quote: sent,
            emotion: { speaker: s.speaker, emotion: e.emotion, intensity: e.intensity },
            reinject: `'${short}'에 나온 ${entry.name}`,
            order: (entry.scenario ? 0 : 100000) + si * 1000 + s.text.indexOf(sent),
          });
          break;
        }
        const node = {
          kind: entry.kind,
          name: entry.name,
          summary: entry.summary || sent.slice(0, 80),
          quote: sent,
          emotion: { speaker: actor || s.speaker, emotion: e.emotion, intensity: e.intensity },
          // 시나리오 항목을 먼저, 그다음 나온 순서
          order: (entry.scenario ? 0 : 100000) + si * 1000 + s.text.indexOf(sent),
        };
        node.reinject = reinjectFor(node, actor);
        nodes.push(node);
        break;
      }
    });
    return { emotions, nodes };
  };

  return { extract, scoreEmotion, sentences };
})();
