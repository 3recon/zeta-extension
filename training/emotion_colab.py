# %% [markdown]
# # 제타 스토리 타임라인 — 온디바이스 감정 분류기 학습 (Colab T4)
#
# - 기반 모델: `monologg/koelectra-small-v3-discriminator` (Apache-2.0)
# - 학습 데이터 1: KOTE (`searle-j/KOTE`, MIT) 댓글 5만 개, 44개 감정 → 플루치크 8종
# - 학습 데이터 2: Kang(2026) 고소설 현대어역 감정 데이터 (Zenodo 10.5281/zenodo.23315786, CC BY 4.0) 약 2만 문장, 18개 감정 → 8종
# - 학습 데이터 3: KPoEM 현대시 7천 줄 (MIT), kor-diary-emotion_v2 일기 3.7만 개 (MIT)
# - 목표: 문장 하나 → 8개 감정 확률. 강도 1~3은 확률 구간으로 만든다.
# - 결과: `zst-emotion.zip` (int8 ONNX, vocab, meta.json, 라이선스, 검증용 사례)
#
# 이 노트북은 `training/emotion_colab.py`에서 `make_notebook.py`로 만든다. 직접 고치지 말고 .py를 고친다.

# %%
!nvidia-smi -L
!pip -q install onnx onnxruntime onnxscript
import torch, transformers, sys
print(sys.version.split()[0], torch.__version__, transformers.__version__, 'cuda', torch.cuda.is_available())

# %% [markdown]
# ## 1. KOTE (댓글)
# 강도의 근거를 남기려고 평가자 5명의 원래 라벨(raw.json)을 쓴다. 목표값 = 그 감정을 고른 평가자 비율. 분할은 KOTE 공식 train/val/test.

# %%
import json, urllib.request, collections
BASE = 'https://raw.githubusercontent.com/searle-j/KOTE/main/'
for f in ['train.tsv', 'val.tsv', 'test.tsv', 'LICENSE']:
    urllib.request.urlretrieve(BASE + f, f)
urllib.request.urlretrieve('https://huggingface.co/datasets/searle-j/kote/resolve/main/raw.json', 'raw.json')
raw = json.load(open('raw.json', encoding='utf-8'))

EMO = ['joy', 'trust', 'fear', 'surprise', 'sadness', 'disgust', 'anger', 'anticipation']
GROUPS = {
    'joy': ['기쁨', '즐거움/신남', '행복', '뿌듯함', '흐뭇함(귀여움/예쁨)', '감동/감탄', '편안/쾌적'],
    'trust': ['안심/신뢰', '고마움', '존경', '아껴주는', '환영/호의'],
    'fear': ['공포/무서움', '불안/걱정'],
    'surprise': ['놀람', '경악', '신기함/관심', '당황/난처'],
    'sadness': ['슬픔', '서러움', '절망', '안타까움/실망', '불쌍함/연민', '힘듦/지침', '패배/자기혐오', '죄책감'],
    'disgust': ['역겨움/징그러움', '증오/혐오', '한심함', '우쭐댐/무시함', '지긋지긋'],
    'anger': ['화남/분노', '짜증', '불평/불만'],
    'anticipation': ['기대감', '비장함'],
}
# 버리는 라벨: 없음, 깨달음, 어이없음, 귀찮음, 재미없음, 부끄러움, 부담/안_내킴, 의심/불신 (8종 어느 쪽인지 애매)
L2E = {lab: EMO.index(e) for e, labs in GROUPS.items() for lab in labs}
seen = collections.Counter(l for v in raw.values() for labs in v['labels'].values() for l in labs)
assert all(l in seen for l in L2E), [l for l in L2E if l not in seen]

def target(item):
    raters = list(item['labels'].values())
    c = [0] * 8
    for labs in raters:
        for e in {L2E[l] for l in labs if l in L2E}:
            c[e] += 1
    return [x / len(raters) for x in c]

def load(name):
    ids = [line.split('\t')[0] for line in open(name, encoding='utf-8') if line.strip()]
    return [(raw[i]['text'], target(raw[i])) for i in ids]

train, val, test = load('train.tsv'), load('val.tsv'), load('test.tsv')
print('KOTE', len(train), len(val), len(test))

# %% [markdown]
# ## 2. 고소설 현대어역 (서술·대사)
# 문장마다 여러 판정(소현성록 3개, 소씨삼대록 8개)과 합의 라벨이 있다. 판정이 모두 같으면 목표값 0.95, 60% 이상이면 0.7, 그 밖은 0.55.
# 분할: 문장 단위로 섞어 10%를 검증용으로 뗀다. 기준(확률 문턱)은 이 검증셋으로 고른다.

# %%
import csv, io, random
NOVEL = {'Sohyeonseongrok': 'https://zenodo.org/api/records/23315786/files/Sohyeonseongrok_consensus-labeled_data.csv/content',
         'Sossi-Samdaerok': 'https://zenodo.org/api/records/23315786/files/Sossi-Samdaerok_consensus-labeled_data.csv/content'}
NOVEL_MAP = {'없음': None, '불만': 'anger', '분노/혐오': 'anger', '우쭐댐/무시함': 'disgust', '감동/감사': 'joy', '기쁨': 'joy',
             '신뢰/호의': 'trust', '애정': 'trust', '슬픔': 'sadness', '안타까움/실망': 'sadness', '불쌍함/연민': 'sadness',
             '수치/죄책': 'sadness', '두려움': 'fear', '놀람': 'surprise', '당황/난처': 'surprise', '기대': 'anticipation',
             '비장함': 'anticipation'}  # '깨달음'은 8종 어디에도 맞지 않아 뺀다
novel = []
for nm, url in NOVEL.items():
    urllib.request.urlretrieve(url, nm + '.csv')
    for r in csv.DictReader(io.open(nm + '.csv', encoding='utf-8-sig')):
        lab, t = r['consensus-label'].strip(), r['Text'].strip()
        if lab not in NOVEL_MAP or not t: continue
        judges = [c for c in r if c not in ('ID', 'Text', 'Label comparison', 'consensus-label', 'consensus_method')]
        agree = sum(r[c].strip() == lab for c in judges) / len(judges)  # 판정이 모두 같을수록 확신이 크다
        y = [0.0] * 8
        e = NOVEL_MAP[lab]
        if e: y[EMO.index(e)] = 0.95 if agree > 0.99 else 0.7 if agree >= 0.6 else 0.55
        novel.append((t, y, e))
print('소설 문장', len(novel), collections.Counter(e or 'none' for _, _, e in novel))
random.Random(5).shuffle(novel)
n_val, n_train = novel[: len(novel) // 10], novel[len(novel) // 10:]

# %% [markdown]
# ## 2-2. 현대시 한 줄(KPoEM, MIT)과 일기체 문장(kor-diary-emotion_v2, MIT)
# KPoEM은 KOTE와 같은 44개 라벨에 평가자 5명이라 KOTE와 같은 방식으로 바꾼다.
# 일기 데이터는 대표 감정 하나만 있다. 8종 중 '신뢰'가 없고 '평범함'은 감정 없음으로 본다. GPT-4o-mini로 만든 데이터다.

# %%
import pandas as pd
urllib.request.urlretrieve('https://huggingface.co/datasets/AKS-DHLAB/KPoEM/resolve/main/KPoEM_line_dataset_v4.tsv', 'kpoem.tsv')
kp = pd.read_csv('kpoem.tsv', sep='\t').fillna('')
ann = [c for c in kp.columns if c.startswith('annotator_')]
poem = []
for _, r in kp.iterrows():
    c = [0] * 8
    for a in ann:
        for e in {L2E[l.strip()] for l in str(r[a]).split(',') if l.strip() in L2E}:
            c[e] += 1
    if str(r['text']).strip(): poem.append((str(r['text']).strip(), [x / len(ann) for x in c]))
DIARY_MAP = {'기쁨': 'joy', '설렘': 'anticipation', '평범함': None, '놀라움': 'surprise', '불쾌함': 'disgust', '두려움': 'fear', '슬픔': 'sadness', '분노': 'anger'}
dy = pd.read_parquet('https://huggingface.co/api/datasets/LimYeri/kor-diary-emotion_v2/parquet/default/train/0.parquet')
diary = []
for t, m in zip(dy['text'], dy['main_emotion']):
    if m not in DIARY_MAP or not str(t).strip(): continue
    y = [0.0] * 8
    if DIARY_MAP[m]: y[EMO.index(DIARY_MAP[m])] = 0.9
    diary.append((str(t).strip(), y))
random.Random(9).shuffle(diary); diary = diary[:20000]  # 무료 Colab 시간 안에 끝나도록 줄인다
print('시', len(poem), '· 일기', len(diary), collections.Counter(dy['main_emotion']))

# %% [markdown]
# ## 3. 미세조정
# KOTE + 소설(두 번 넣어 비중을 올림) + 시 + 일기를 섞어 학습한다. 소프트 라벨에 BCE.

# %%
import time, numpy as np
from torch.utils.data import DataLoader
from transformers import AutoTokenizer, AutoModelForSequenceClassification, get_linear_schedule_with_warmup
from sklearn.metrics import f1_score

MODEL = 'monologg/koelectra-base-v3-discriminator'  # small: koelectra-small-v3 (lr 1e-4), base: koelectra-base-v3 (lr 4e-5). 사전이 같다.
MAX_LEN, BATCH, EPOCHS = 96, 64, 3
LR = 1e-4 if 'small' in MODEL else 4e-5
torch.manual_seed(7); random.seed(7)
dev = 'cuda' if torch.cuda.is_available() else 'cpu'
tok = AutoTokenizer.from_pretrained(MODEL)
model = AutoModelForSequenceClassification.from_pretrained(MODEL, num_labels=8, problem_type='multi_label_classification').to(dev)

def collate(batch):
    enc = tok([t for t, _ in batch], truncation=True, max_length=MAX_LEN, padding=True, return_tensors='pt')
    enc['labels'] = torch.tensor([y for _, y in batch], dtype=torch.float)
    return enc

def predict(texts, bs=256):
    model.eval(); out = []
    with torch.no_grad():
        for i in range(0, len(texts), bs):
            enc = tok(texts[i:i + bs], truncation=True, max_length=MAX_LEN, padding=True, return_tensors='pt').to(dev)
            out.append(torch.sigmoid(model(**enc).logits).float().cpu().numpy())
    return np.concatenate(out)

def kote_f1(data, th):
    p = predict([t for t, _ in data]); y = np.array([t for _, t in data])
    return f1_score(y >= 0.4, p >= th, average='macro', zero_division=0)

def top1_none(p, golds, th):
    hit = n = ok0 = n0 = 0
    for pr, gold in zip(p, golds):
        k = int(np.argmax(pr)); on = pr[k] >= th
        if gold:
            n += 1; hit += bool(on and EMO[k] == max(gold, key=gold.get))
        else:
            n0 += 1; ok0 += not on
    return hit / max(n, 1), ok0 / max(n0, 1)

nv_text = [t for t, _, _ in n_val]
nv_gold = [({e: 2} if e else {}) for _, _, e in n_val]
mix = train + [(t, y) for t, y, _ in n_train] * 2 + poem + diary
dl = DataLoader(mix, batch_size=BATCH, shuffle=True, collate_fn=collate)
opt = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=0.01)
steps = len(dl) * EPOCHS
sch = get_linear_schedule_with_warmup(opt, int(steps * 0.1), steps)
scaler = torch.amp.GradScaler(enabled=dev == 'cuda')
best = (-1, None)
for ep in range(EPOCHS):
    model.train(); t0 = time.time(); tot = 0
    for b in dl:
        b = {k: v.to(dev) for k, v in b.items()}
        with torch.autocast(device_type=dev, dtype=torch.float16, enabled=dev == 'cuda'):
            loss = model(**b).loss
        opt.zero_grad(); scaler.scale(loss).backward(); scaler.step(opt); scaler.update(); sch.step()
        tot += loss.item()
    a, z = top1_none(predict(nv_text), nv_gold, 0.3)
    kf = kote_f1(val, 0.3)
    sc = a + 0.5 * z + 0.5 * kf
    print(f'epoch {ep + 1}  loss {tot / len(dl):.4f}  소설검증 top1 {a:.3f} none {z:.3f}  KOTE val F1 {kf:.3f}  {time.time() - t0:.0f}s', flush=True)
    if sc > best[0]:
        best = (sc, {k: v.detach().cpu().clone() for k, v in model.state_dict().items()})
model.load_state_dict(best[1]); model.to(dev)

pnv = predict(nv_text)
TH = max([round(x, 2) for x in np.arange(0.15, 0.61, 0.05)], key=lambda th: float(np.dot(top1_none(pnv, nv_gold, th), [1, 0.5])))
f1 = kote_f1(test, TH)
nv = top1_none(pnv, nv_gold, TH)
print(f'기준 {TH} · KOTE test macro-F1 {f1:.3f} · 소설검증 top1 {nv[0]:.3f} none {nv[1]:.3f}')

# %% [markdown]
# ## 4. 손으로 쓴 롤플레잉 평가셋 (학습·기준 선택에 쓰지 않음)
# 1: 사극 90문장, 2: 여러 장르 110문장.

# %%
ROLEPLAY = __ROLEPLAY__
ROLEPLAY2 = __ROLEPLAY2__

def hand(items):
    p = predict([x['text'] for x in items]); return top1_none(p, [x['gold'] for x in items], TH), p
(r1, p1), (r2, p2) = hand(ROLEPLAY), hand(ROLEPLAY2)
print(f'평가셋1(사극 90) top1 {r1[0]:.3f} none {r1[1]:.3f}')
print(f'평가셋2(여러 장르 110) top1 {r2[0]:.3f} none {r2[1]:.3f}')
for x, pr in zip(ROLEPLAY + ROLEPLAY2, np.concatenate([p1, p2])):
    k = int(np.argmax(pr)); pred = EMO[k] if pr[k] >= TH else '-'
    gold = max(x['gold'], key=x['gold'].get) if x['gold'] else '-'
    if pred != gold: print('✗', x['text'][:36], '| 정답', gold, '| 예측', pred, round(float(pr[k]), 2))

# %% [markdown]
# ## 5. ONNX 변환(int8 채널별 양자화)과 일치·속도 확인

# %%
import onnxruntime as ort, os
from onnxruntime.quantization import quantize_dynamic, QuantType
model.eval().cpu(); dev = 'cpu'
ex = tok(['테스트 문장입니다.'], return_tensors='pt')
names = ['input_ids', 'attention_mask', 'token_type_ids']
torch.onnx.export(model, tuple(ex[n] for n in names), 'emotion.onnx', dynamo=False, input_names=names, output_names=['logits'],
                  dynamic_axes={n: {0: 'batch', 1: 'seq'} for n in names} | {'logits': {0: 'batch'}}, opset_version=17)
quantize_dynamic('emotion.onnx', 'emotion.int8.onnx', weight_type=QuantType.QInt8, per_channel=True)
so = ort.SessionOptions(); so.intra_op_num_threads = 1
sess = ort.InferenceSession('emotion.int8.onnx', so, providers=['CPUExecutionProvider'])
def onnx_predict(texts):
    enc = tok(texts, truncation=True, max_length=MAX_LEN, padding=True, return_tensors='np')
    return 1 / (1 + np.exp(-sess.run(['logits'], {n: enc[n].astype(np.int64) for n in names})[0]))
texts = [x['text'] for x in ROLEPLAY + ROLEPLAY2]
q, p32 = onnx_predict(texts), predict(texts)
print(round(os.path.getsize('emotion.int8.onnx') / 1e6, 1), 'MB · int8 vs fp32 최대 차이', round(float(np.abs(q - p32).max()), 3), '· 주 감정 일치', round(float((q.argmax(1) == p32.argmax(1)).mean()), 3))
print('int8 평가셋1', [round(x, 3) for x in top1_none(q[:90], [x['gold'] for x in ROLEPLAY], TH)], '평가셋2', [round(x, 3) for x in top1_none(q[90:], [x['gold'] for x in ROLEPLAY2], TH)])
t0 = time.time()
for i in range(0, 200, 10): onnx_predict(texts[i:i + 10])
print(f'CPU 1스레드, 문장 10개 묶음 평균 {(time.time() - t0) / 20 * 1000:.0f} ms')

# %% [markdown]
# ## 6. 묶기
# transformers 5는 vocab.txt를 저장하지 않으므로 허브의 원본 사전을 쓴다(미세조정해도 사전은 그대로).

# %%
import shutil
from huggingface_hub import hf_hub_download
cases = [{'text': t, 'ids': tok(t, truncation=True, max_length=MAX_LEN)['input_ids']} for t in texts + [
    'Hello, World! 영어와 숫자 123도 섞인 문장.', '…“따옴표”와 ‘작은따옴표’, 그리고 ㅋㅋㅋ ㅠㅠ', '한자 漢字 섞임', '   공백   여러   개  ']]
meta = {
    'labels': EMO, 'threshold': TH, 'intensityCuts': [0.55, 0.75], 'maxLen': MAX_LEN, 'doLowerCase': False,
    'base': MODEL, 'data': ['KOTE (searle-j/KOTE, MIT)', 'Kang 2026 Korean novels (zenodo 23315786, CC BY 4.0)', 'KPoEM (AKS-DHLAB, MIT)', 'kor-diary-emotion_v2 (LimYeri, MIT)'],
    'metrics': {'kote_test_macro_f1': round(float(f1), 4), 'novel_val_top1': round(nv[0], 4), 'novel_val_none': round(nv[1], 4),
                'hand1_top1': round(r1[0], 4), 'hand1_none': round(r1[1], 4), 'hand2_top1': round(r2[0], 4), 'hand2_none': round(r2[1], 4)},
}
os.makedirs('zst-emotion', exist_ok=True)
shutil.copy('emotion.int8.onnx', 'zst-emotion/emotion.int8.onnx')
shutil.copy(hf_hub_download(MODEL, 'vocab.txt'), 'zst-emotion/vocab.txt')
shutil.copy('LICENSE', 'zst-emotion/LICENSE-KOTE.txt')
json.dump(meta, open('zst-emotion/meta.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump(cases, open('zst-emotion/tokcases.json', 'w', encoding='utf-8'), ensure_ascii=False)
json.dump({'texts': texts, 'probs': np.round(q, 5).tolist()}, open('zst-emotion/probcases.json', 'w', encoding='utf-8'), ensure_ascii=False)
shutil.make_archive('zst-emotion', 'zip', 'zst-emotion')
print(sorted(os.listdir('zst-emotion')), round(os.path.getsize('zst-emotion.zip') / 1e6, 1), 'MB')

# %% [markdown]
# ## 7. 내려받기

# %%
from google.colab import files
files.download('zst-emotion.zip')
