# 여러 장르 롤플레잉 감정 문장 생성 + 블라인드 검증 (Colab, GPU 필요 없음)
# - 생성: claude-sonnet-5-5. 요청 한 번에 10문장, 요청마다 장르·상황·시점·문체·감정·강도 조합을 바꾼다.
# - 검증: 같은 모델의 별도 호출에서 목표 감정을 숨긴 채 다시 분류하고, 목표와 맞는 문장만 남긴다.
# - API 키는 Colab 보안 비밀(왼쪽 열쇠 아이콘) ANTHROPIC_API_KEY 에서 읽는다. 코드·출력에 키를 남기지 않는다.
# - 장르 일부(HELDOUT)는 학습에서 빼고 "처음 보는 장르" 평가에만 쓴다.
!pip -q install -U anthropic
import json, random, re, asyncio, time, collections, os
import anthropic
from google.colab import userdata

client = anthropic.AsyncAnthropic(api_key=userdata.get('ANTHROPIC_API_KEY'), max_retries=6)
MODEL = 'claude-sonnet-5-5'
PRICE_IN, PRICE_OUT = 2.0, 10.0  # 달러 / 100만 토큰
EMO = ['joy', 'trust', 'fear', 'surprise', 'sadness', 'disgust', 'anger', 'anticipation']
EMO_KO = {'joy': '기쁨', 'trust': '신뢰', 'fear': '두려움', 'surprise': '놀람', 'sadness': '슬픔', 'disgust': '혐오', 'anger': '분노', 'anticipation': '기대'}
EMO_DESC = {
    'joy': '즐거움·만족·행복·감탄·뿌듯함', 'trust': '믿음·호감·감사·존경·애정·안도', 'fear': '공포·불안·걱정·겁·긴장',
    'surprise': '놀람·당황·충격·경악·어리둥절함', 'sadness': '슬픔·상실·후회·실망·연민·그리움·절망', 'disgust': '역겨움·경멸·멸시·질색',
    'anger': '화·짜증·분개·격분·적대', 'anticipation': '기다림·결의·각오·설렘·호기심·계획'}
LEVEL = {1: '약하게(은근히, 스치듯)', 2: '분명하게', 3: '아주 강하게(압도적으로)'}
TRAIN_GENRES = ['조선 사극', '궁중 암투 사극', '무협', '선협·동양 판타지', '서양 판타지 모험', '마법 학교', '현대 로맨스', '학원물',
                '직장물', '추리·수사물', '법정물', '의학 드라마', '공포·괴담', '오컬트 퇴마물', 'SF 우주선', '사이버펑크',
                '전쟁·군대물', '느와르·조직물', '아이돌·연예계', '가족 드라마', '로맨스 판타지(회귀·빙의)', '일상 힐링물']
HELDOUT = ['좀비 아포칼립스', '스포츠물', '서부극', '해적·대항해']
SITUATIONS = ['첫 만남', '오랜만의 재회', '배신이 드러남', '이별', '고백', '협상', '추격', '부상', '축하 자리', '장례', '시험이나 심사',
              '숨겨진 비밀 발견', '선물', '오해', '사과', '위협', '구조', '길을 잃음', '내기', '결투', '함께하는 식사', '귀가', '편지나 메시지',
              '소문', '거래', '심문', '잠입', '탈출', '누군가를 기다림', '출발 전날 밤', '실패', '승리', '약속', '거짓말이 들킴', '낯선 장소 도착',
              '병문안', '이사', '훈련', '도움 요청', '경고']
POV = ['3인칭 서술', '2인칭("당신") 서술', '1인칭("나") 서술']
STYLE = {'narr': '서술문 한 문장', 'dial': '따옴표로 감싼 대사 한 줄(화자 표시 없이)', 'mix': '짧은 대사와 서술이 함께 있는 한 문장'}

SYS_GEN = ('너는 한국어 웹소설·롤플레잉 채팅 작가다. 실제 롤플레잉 채팅에 나올 법한 자연스러운 한국어 문장을 쓴다. '
           '번역투, 어색한 조사, 같은 표현의 반복을 피한다.')

def gen_prompt(job):
    head = f"장르: {job['genre']} / 상황: {job['situation']} / 시점: {job['pov']} / 형식: {STYLE[job['style']]}\n"
    if job['emotion'] is None:
        task = ('감정이 드러나지 않는 문장 10개를 써라. 장소·사물 묘사, 이동, 일상 동작, 정보를 주고받는 말처럼 담담해야 한다.\n'
                '- 웃음, 눈물, 떨림, 한숨, 고함처럼 감정을 암시하는 표현을 쓰지 않는다.\n')
    else:
        e = job['emotion']
        task = (f"등장인물의 '{EMO_KO[e]}'({EMO_DESC[e]}) 감정이 {LEVEL[job['level']]} 드러나는 문장 10개를 써라.\n"
                '- 감정 이름(예: 기뻤다, 무서웠다)을 직접 쓰는 문장은 10개 중 2개 이하로 한다. 나머지는 행동·표정·몸짓·말투·상황으로 보여 준다.\n'
                '- 다른 감정이 주된 감정처럼 읽히지 않게 한다.\n')
    rules = ('- 10문장 모두 인물·행동·디테일이 서로 달라야 한다. 같은 동사나 관용 표현(예: 떨렸다, 숨을 삼켰다, 입술을 깨물었다)을 두 번 이상 쓰지 않는다.\n'
             '- 한 문장은 8~80자. 문장마다 완결된 한 문장이다.\n'
             '- 인물은 역할이나 흔한 한국식·장르에 맞는 이름으로 부르되 문장마다 바꾼다.')
    return head + task + rules

GEN_SCHEMA = {'type': 'object', 'properties': {'sentences': {'type': 'array', 'items': {'type': 'string'}}},
              'required': ['sentences'], 'additionalProperties': False}
LABELS = EMO + ['none']
VER_SCHEMA = {'type': 'object', 'properties': {'items': {'type': 'array', 'items': {'type': 'object', 'properties': {
    'i': {'type': 'integer'}, 'primary': {'type': 'string', 'enum': LABELS}, 'intensity': {'type': 'integer', 'enum': [0, 1, 2, 3]},
    'secondary': {'type': 'string', 'enum': LABELS}}, 'required': ['i', 'primary', 'intensity', 'secondary'], 'additionalProperties': False}}},
    'required': ['items'], 'additionalProperties': False}
SYS_VER = ('너는 소설·롤플레잉 문장의 감정을 판정한다. 각 문장에서 인물이 드러내는 주된 감정을 플루치크 8감정 중 하나로 고른다.\n'
           + '\n'.join(f'{k}({EMO_KO[k]}): {v}' for k, v in EMO_DESC.items())
           + '\nnone: 감정 없이 상황·행동·정보만 전한다.\n'
           'intensity: 주된 감정의 강도 1(약함)~3(강함), none이면 0. secondary: 함께 뚜렷하게 읽히는 두 번째 감정, 없으면 none.\n'
           '문장 하나만 보고 판단한다. 애매하면 none 쪽으로 판단한다.')

usage = collections.Counter()
SEM = asyncio.Semaphore(8)

async def call(system, user, schema, max_tokens):
    async with SEM:
        r = await client.beta.messages.create(
            model=MODEL, max_tokens=max_tokens, system=system, messages=[{'role': 'user', 'content': user}],
            output_config={'effort': 'low', 'format': {'type': 'json_schema', 'schema': schema}},
            betas=['server-side-fallback-2026-07-01'], fallbacks='default')
    usage['in'] += r.usage.input_tokens; usage['out'] += r.usage.output_tokens
    if r.stop_reason in ('refusal', 'max_tokens'):
        usage[r.stop_reason] += 1; return None
    text = next((b.text for b in r.content if b.type == 'text'), None)
    return json.loads(text) if text else None

def cost():
    return usage['in'] / 1e6 * PRICE_IN + usage['out'] / 1e6 * PRICE_OUT

def make_jobs(n, genres, seed):
    rng = random.Random(seed)
    cats = [(e, lv) for e in EMO for lv in (1, 2, 3)] + [(None, 0)] * 3  # 감정 24칸 + 감정 없음 3칸
    jobs = []
    for k in range(n):
        e, lv = cats[k % len(cats)]
        jobs.append({'id': f'{seed}-{k}', 'genre': rng.choice(genres), 'situation': rng.choice(SITUATIONS), 'pov': rng.choice(POV),
                     'style': rng.choice(list(STYLE)), 'emotion': e, 'level': lv})
    rng.shuffle(jobs)
    return jobs

async def generate(jobs, out):
    done = set()
    if os.path.exists(out):
        done = {json.loads(l)['job'] for l in open(out, encoding='utf-8')}
    todo = [j for j in jobs if j['id'] not in done]
    async def one(j):
        try:
            res = await call(SYS_GEN, gen_prompt(j), GEN_SCHEMA, 4000)
        except Exception as ex:
            print('생성 실패', j['id'], type(ex).__name__); return
        if not res: return
        with open(out, 'a', encoding='utf-8') as f:
            for s in res['sentences']:
                s = s.strip()
                if 4 <= len(s) <= 120:
                    f.write(json.dumps({'job': j['id'], 'text': s, 'genre': j['genre'], 'style': j['style'], 'pov': j['pov'],
                                        'target': j['emotion'], 'level': j['level']}, ensure_ascii=False) + '\n')
    t0 = time.time()
    await asyncio.gather(*(one(j) for j in todo))
    print(f'생성 {len(todo)}건 {time.time() - t0:.0f}s · 누적 비용 ${cost():.2f}', dict(usage))

async def verify(rows, bs=20):
    rows = list(rows); random.Random(3).shuffle(rows)  # 같은 요청 문장끼리 묶이지 않게 섞는다
    async def one(chunk):
        listing = '\n'.join(f'{i}. {r["text"]}' for i, r in enumerate(chunk))
        try:
            res = await call(SYS_VER, '다음 문장들의 감정을 판정하라.\n' + listing, VER_SCHEMA, 4000)
        except Exception as ex:
            print('검증 실패', type(ex).__name__); return
        for it in (res or {}).get('items', []):
            if 0 <= it['i'] < len(chunk):
                chunk[it['i']]['v'] = it
    await asyncio.gather(*(one(rows[i:i + bs]) for i in range(0, len(rows), bs)))
    return rows

def norm(s): return re.sub(r'[^가-힣a-zA-Z0-9]', '', s)

def clean(rows, cap=0.01):
    seen, out = set(), []
    for r in rows:
        k = norm(r['text'])
        if len(k) < 4 or k in seen: continue
        seen.add(k); out.append(r)
    # 거의 같은 문장: 정규화한 앞 8글자가 같고 글자 3-gram이 70% 이상 겹치면 하나만 남긴다
    def grams(s): return {s[i:i + 3] for i in range(len(s) - 2)}
    buckets, keep = collections.defaultdict(list), []
    for r in out:
        k = norm(r['text']); g = grams(k)
        if any(len(g & h) / max(1, len(g | h)) > 0.7 for h in buckets[k[:8]]): continue
        buckets[k[:8]].append(g); keep.append(r)
    # 같은 마지막 어절(예: '떨렸다.')이 전체의 cap 비율을 넘으면 넘는 만큼 버린다
    last = lambda s: re.sub(r'[^가-힣]', '', s.split()[-1]) if s.split() else ''
    limit = max(5, int(len(keep) * cap)); cnt = collections.Counter(); final = []
    for r in keep:
        w = last(r['text'])
        if w and cnt[w] >= limit: continue
        cnt[w] += 1; final.append(r)
    return final

def accept(r):
    v = r.get('v')
    if not v: return False
    return (v['primary'] == 'none') if r['target'] is None else (v['primary'] == r['target'])

def report(rows, title):
    ok = [r for r in rows if accept(r)]
    print(f'== {title}: 생성 {len(rows)} · 검증 통과 {len(ok)} ({len(ok) / max(1, len(rows)):.0%})')
    by = collections.Counter((r['target'] or 'none') for r in rows); byok = collections.Counter((r['target'] or 'none') for r in ok)
    print('감정별 통과율', {k: f'{byok[k]}/{by[k]}' for k in sorted(by)})
    words = collections.Counter(w for r in ok for w in re.findall(r'[가-힣]{2,}', r['text']))
    print('많이 나온 어절 30', words.most_common(30))
    return ok

# %% 시험 생성: 54요청(감정 27칸 × 2) → 약 540문장. 견본 200개를 출력해 사람이 직접 읽는다.
PILOT = make_jobs(54, TRAIN_GENRES, 1)
await generate(PILOT, 'pilot.jsonl')
pilot = clean([json.loads(l) for l in open('pilot.jsonl', encoding='utf-8')])
pilot = await verify(pilot)
pilot_ok = report(pilot, '시험 생성')
json.dump(pilot, open('pilot_verified.json', 'w', encoding='utf-8'), ensure_ascii=False)
print(f'누적 비용 ${cost():.2f} · 문장당 ${cost() / max(1, len(pilot)):.4f}')
for r in random.Random(1).sample(pilot, min(200, len(pilot))):
    v = r.get('v') or {}
    print('✓' if accept(r) else '✗', f"{r['target'] or 'none'}{r['level'] or ''}", '→', v.get('primary'), v.get('intensity'), v.get('secondary'), '|', r['style'], '|', r['text'])
