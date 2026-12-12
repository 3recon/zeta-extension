"""training/emotion_colab.py(# %% 셀 형식) → training/emotion_colab.ipynb.
롤플레잉 평가셋(training/eval/roleplay*.jsonl)을 노트북 안에 넣는다. Colab에서는 로컬 파일을 못 읽기 때문이다."""
import io, json, os, re

here = os.path.dirname(os.path.abspath(__file__))
src = io.open(os.path.join(here, 'emotion_colab.py'), encoding='utf-8').read()
def rows(name):
    return json.dumps([json.loads(l) for l in io.open(os.path.join(here, 'eval', name), encoding='utf-8') if l.strip()], ensure_ascii=False)
src = src.replace('__ROLEPLAY2__', rows('roleplay2.jsonl')).replace('__ROLEPLAY__', rows('roleplay.jsonl'))

cells = []
for block in re.split(r'^# %%', src, flags=re.M)[1:]:
    head, _, body = block.partition('\n')
    if '[markdown]' in head:
        text = '\n'.join(re.sub(r'^# ?', '', l) for l in body.strip('\n').split('\n'))
        cells.append({'cell_type': 'markdown', 'metadata': {}, 'source': text.splitlines(True)})
    else:
        cells.append({'cell_type': 'code', 'metadata': {}, 'execution_count': None, 'outputs': [], 'source': body.strip('\n').splitlines(True)})

nb = {'nbformat': 4, 'nbformat_minor': 5, 'cells': cells,
      'metadata': {'accelerator': 'GPU', 'colab': {'provenance': [], 'gpuType': 'T4'},
                   'kernelspec': {'name': 'python3', 'display_name': 'Python 3'}, 'language_info': {'name': 'python'}}}
out = os.path.join(here, 'emotion_colab.ipynb')
io.open(out, 'w', encoding='utf-8').write(json.dumps(nb, ensure_ascii=False, indent=1))
print(out, len(cells), 'cells')
