# 서술체 감정 문장 생성 (Colab T4). 생성 모델: Qwen/Qwen3-4B-Instruct-2507 (Apache-2.0).
# 결과 synth.jsonl: {"emotion": 키 | null, "intensity": 0~3, "genre", "style", "text"}
# 배치마다 파일에 덧붙여 저장하므로 런타임이 끊겨도 이어서 돌릴 수 있다(이미 만든 프롬프트는 건너뜀).
import json, os, random, re, time, torch
from transformers import AutoTokenizer, AutoModelForCausalLM

GEN = 'Qwen/Qwen3-4B-Instruct-2507'
gtok = AutoTokenizer.from_pretrained(GEN, padding_side='left')
gmodel = AutoModelForCausalLM.from_pretrained(GEN, dtype=torch.float16, device_map='cuda')
gmodel.eval()

EMO_KO = {
    'joy': '기쁨(즐거움·만족·행복·안도의 웃음)', 'trust': '신뢰(믿음·안심·고마움·존경·의지함)',
    'fear': '두려움(무서움·불안·긴장·겁에 질림)', 'surprise': '놀람(뜻밖의 일·당황·충격·어리둥절)',
    'sadness': '슬픔(상실·후회·서러움·체념)', 'disgust': '혐오(역겨움·경멸·멸시·질색)',
    'anger': '분노(화·짜증·격분·적개심)', 'anticipation': '기대(기다림·결의·설렘·벼름)',
}
LEVEL = {1: '약하게(살짝 비치는 정도)', 2: '뚜렷하게', 3: '매우 강하게(격하게 터져 나옴)'}
STYLE = {
    'narr': '3인칭 소설 서술문. 인물의 행동·표정·몸짓·목소리를 묘사한다. 대사는 넣지 않는다.',
    'dial': '큰따옴표로 감싼 인물의 대사 한 줄만. 말투와 내용으로 감정이 드러나게 한다.',
    'mix': '큰따옴표 대사 뒤에 짧은 행동 서술이 붙은 형태. 예: "…" 그가 …한다.',
}
GENRES = {
    '조선 사극': ['주막', '관아', '저잣거리', '나루터', '양반가 사랑채', '궁궐'],
    '판타지 모험': ['던전', '왕궁 알현실', '숲속 야영지', '마법 학원', '용의 둥지', '항구 도시'],
    '현대 추리': ['경찰서 취조실', '사건 현장', '탐정 사무소', '비 오는 골목', '장례식장'],
    '무협': ['객잔', '무림 대회장', '산속 동굴', '문파 수련장'],
    '공포': ['폐병원', '낡은 저택', '한밤의 숲', '지하실'],
    '학원물': ['교실', '학교 옥상', '동아리방', '시험장'],
    'SF': ['우주선 함교', '연구소', '식민 행성 기지'],
    '로맨스': ['카페', '바닷가', '결혼식장', '기차역'],
}

def prompt(emotion, level, genre, place, style):
    if emotion is None:
        task = ('감정이 드러나지 않는 담담한 문장 10개를 써라. 장소·사물 묘사, 이동, 일상 동작, 정보를 주고받는 대사 같은 것.\n'
                '- 웃다, 떨다, 한숨, 눈물, 소리치다처럼 감정을 암시하는 표현은 쓰지 않는다.')
    else:
        task = (f"등장인물의 '{EMO_KO[emotion]}' 감정이 {LEVEL[level]} 드러나는 문장 10개를 써라.\n"
                '- 감정 이름을 직접 쓰는 문장은 10개 중 3개 이하. 나머지는 행동·표정·몸짓·말투로 보여 준다.\n'
                '- 다른 감정이 섞이지 않게 한다.')
    return (f'장르: {genre} · 장면: {place}\n{task}\n'
            f'- 형식: {STYLE[style]}\n'
            '- 문장마다 인물과 상황을 다르게 한다. 고유한 이름을 쓰지 말고 역할로 부른다(예: 주모, 기사, 형사).\n'
            "- 한 줄에 하나씩, 줄 맨 앞에 '- '를 붙인다. 다른 설명은 쓰지 않는다.")

jobs = []
for g in GENRES:
    for style in STYLE:
        for e in EMO_KO:
            for lv in (1, 2, 3):
                jobs.append((e, lv, g, style))
        for _ in range(4):
            jobs.append((None, 0, g, style))
rng = random.Random(11)
jobs = [(e, lv, g, st, rng.choice(GENRES[g]), i) for i, (e, lv, g, st) in enumerate(jobs)]
rng.shuffle(jobs)

OUT = 'synth.jsonl'
done = set()
if os.path.exists(OUT):
    done = {json.loads(l)['job'] for l in open(OUT, encoding='utf-8')}
todo = [j for j in jobs if j[5] not in done]
print('전체', len(jobs), '남음', len(todo))

LINE = re.compile(r'^\s*(?:[-*•]|\d+[.)])\s*(.+?)\s*$')
def parse(txt):
    out = []
    for line in txt.split('\n'):
        m = LINE.match(line)
        if not m: continue
        s = m.group(1).strip()
        if 6 <= len(s) <= 160 and re.search('[가-힣]', s) and not re.search('[A-Za-z]{3,}', s):
            out.append(s)
    return out

B = 32
t0 = time.time()
for bi in range(0, len(todo), B):
    batch = todo[bi:bi + B]
    msgs = [gtok.apply_chat_template([{'role': 'user', 'content': prompt(e, lv, g, place, st)}], tokenize=False, add_generation_prompt=True)
            for e, lv, g, st, place, _ in batch]
    enc = gtok(msgs, return_tensors='pt', padding=True).to('cuda')
    with torch.no_grad():
        gen = gmodel.generate(**enc, max_new_tokens=700, do_sample=True, temperature=0.9, top_p=0.95, pad_token_id=gtok.eos_token_id)
    texts = gtok.batch_decode(gen[:, enc['input_ids'].shape[1]:], skip_special_tokens=True)
    with open(OUT, 'a', encoding='utf-8') as f:
        for (e, lv, g, st, place, jid), txt in zip(batch, texts):
            for s in parse(txt):
                f.write(json.dumps({'job': jid, 'emotion': e, 'intensity': lv, 'genre': g, 'style': st, 'text': s}, ensure_ascii=False) + '\n')
            if not parse(txt):  # 빈 결과도 기록해 다시 돌리지 않음
                f.write(json.dumps({'job': jid, 'emotion': e, 'intensity': lv, 'genre': g, 'style': st, 'text': None}, ensure_ascii=False) + '\n')
    n = sum(1 for _ in open(OUT, encoding='utf-8'))
    print(f'{bi + len(batch)}/{len(todo)} 프롬프트 · 누적 {n}줄 · {time.time() - t0:.0f}s', flush=True)
