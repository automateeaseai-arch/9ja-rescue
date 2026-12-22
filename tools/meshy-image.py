#!/usr/bin/env python3
# Text (or image + text) -> picture with Meshy, several at once.
# usage: tools/meshy-image.py jobs.json outdir
# jobs: {"name": {"prompt": "...", "cut": true|false, "ratio": "1:1", "model": "nano-banana-3", "refs": ["a.png"]}}
# nano-banana-3 is 4 credits a picture. Finished names are skipped on a re-run.
import json, sys, os, time, base64, subprocess
from concurrent.futures import ThreadPoolExecutor
jobs, out = json.load(open(sys.argv[1])), sys.argv[2]
API = 'https://api.meshy.ai/openapi/v1/'
def curl(*a, data=None):
    r = subprocess.run(['curl', '-sS', '-m', '120', *a] + (['-H', 'Content-Type: application/json', '-d', '@-'] if data else []), input=data, capture_output=True, text=True)
    return r.stdout
def run(item):
    name, j = item
    dst = f'{out}/{name}.png'
    if os.path.exists(dst): return name + ' kept'
    kind = 'image-to-image' if j.get('refs') else 'text-to-image'
    body = {'ai_model': j.get('model', 'nano-banana-3'), 'prompt': j['prompt']}
    if j.get('refs'): body['reference_image_urls'] = ['data:image/png;base64,' + base64.b64encode(open(f, 'rb').read()).decode() for f in j['refs']]
    if j.get('ratio'): body['aspect_ratio'] = j['ratio']
    if j.get('cut'): body['remove_background'] = True
    res = curl('-X', 'POST', API + kind, data=json.dumps(body))
    try: t = json.loads(res)['result']
    except Exception: return f'{name} FAILED {res[:300]}'
    for _ in range(80):
        time.sleep(4)
        try: d = json.loads(curl(f'{API}{kind}/{t}'))
        except Exception: continue
        if d.get('status') == 'SUCCEEDED':
            subprocess.run(['curl', '-sS', '-m', '120', '-o', dst, d['image_urls'][0]]); return f'{name} ok {t}'
        if d.get('status') in ('FAILED', 'CANCELED'): return f"{name} FAILED {d.get('task_error')}"
    return name + ' TIMEOUT ' + t
with ThreadPoolExecutor(8) as ex:
    for r in ex.map(run, jobs.items()): print(r, flush=True)
