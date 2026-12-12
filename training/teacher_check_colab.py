# 상한 확인 (Colab T4): 한국어 LLM이 손으로 쓴 평가셋 200문장을 몇 % 맞히는지 잰다.
# 이 값이 0.9를 못 넘으면 이 모델을 선생으로 써도 작은 분류기가 0.9를 넘기 어렵다.
# 모델: kakaocorp/kanana-1.5-8b-instruct-2505 (Apache-2.0), 4비트로 올린다.
!pip -q install -U bitsandbytes accelerate
import torch, json, re, time, gc
from transformers import AutoTokenizer, AutoModelForCausalLM, BitsAndBytesConfig
gc.collect(); torch.cuda.empty_cache()

ROLEPLAY = __ROLEPLAY__
ROLEPLAY2 = __ROLEPLAY2__
TEACHER = 'kakaocorp/kanana-1.5-8b-instruct-2505'
KO = {'기쁨': 'joy', '신뢰': 'trust', '두려움': 'fear', '놀람': 'surprise', '슬픔': 'sadness', '혐오': 'disgust', '분노': 'anger', '기대': 'anticipation', '없음': None}
SYS = ('너는 소설·롤플레잉 문장의 감정을 분류한다. 문장 속 인물이 드러내는 주된 감정을 플루치크 8감정 중 하나로 고르고, 감정이 드러나지 않으면 "없음"이라고 답한다.\n'
       '기쁨: 즐거움·만족·행복·감탄 / 신뢰: 믿음·호감·감사·존경·애정·안도 / 두려움: 공포·불안·걱정·겁 / 놀람: 놀람·당황·충격·경악\n'
       '슬픔: 슬픔·상실·후회·실망·연민·절망 / 혐오: 역겨움·경멸·멸시·질색 / 분노: 화·짜증·격분·적대 / 기대: 기다림·결의·각오·설렘·호기심·계획\n'
       '없음: 감정 없이 상황·행동·정보만 전한다.\n'
       '답은 기쁨, 신뢰, 두려움, 놀람, 슬픔, 혐오, 분노, 기대, 없음 중 한 단어만 쓴다.')
tok = AutoTokenizer.from_pretrained(TEACHER); tok.padding_side = 'left'
if tok.pad_token is None: tok.pad_token = tok.eos_token
t0 = time.time()
llm = AutoModelForCausalLM.from_pretrained(TEACHER, quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_compute_dtype=torch.float16, bnb_4bit_quant_type='nf4'), device_map='cuda')
print('로딩', round(time.time() - t0), 's')

def ask(texts, bs=16):
    out = []
    for i in range(0, len(texts), bs):
        prompts = [tok.apply_chat_template([{'role': 'system', 'content': SYS}, {'role': 'user', 'content': f'문장: {t}\n감정:'}], tokenize=False, add_generation_prompt=True) for t in texts[i:i + bs]]
        enc = tok(prompts, return_tensors='pt', padding=True).to('cuda')
        with torch.no_grad():
            g = llm.generate(**enc, max_new_tokens=6, do_sample=False, pad_token_id=tok.pad_token_id)
        for row in tok.batch_decode(g[:, enc['input_ids'].shape[1]:], skip_special_tokens=True):
            m = re.search('|'.join(KO), row)
            out.append(KO[m.group(0)] if m else '?')
    return out

def score(items, preds):
    hit = n = ok0 = n0 = 0
    for x, p in zip(items, preds):
        gold = max(x['gold'], key=x['gold'].get) if x['gold'] else None
        if gold: n += 1; hit += p == gold
        else: n0 += 1; ok0 += p is None
    return round(hit / n, 3), round(ok0 / max(n0, 1), 3), round((hit + ok0) / len(items), 3)

t0 = time.time()
p1, p2 = ask([x['text'] for x in ROLEPLAY]), ask([x['text'] for x in ROLEPLAY2])
print('추론', round(time.time() - t0), 's')
print('평가셋1 (감정 top1, 없음 정답률, 전체 정답률)', score(ROLEPLAY, p1))
print('평가셋2', score(ROLEPLAY2, p2))
for x, p in zip(ROLEPLAY + ROLEPLAY2, p1 + p2):
    gold = max(x['gold'], key=x['gold'].get) if x['gold'] else None
    if p != gold: print('✗', x['text'][:40], '| 정답', gold, '| 예측', p)
