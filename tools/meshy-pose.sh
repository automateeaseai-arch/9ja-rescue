#!/bin/bash
# One front picture in an A-pose (arms away from the body; see meshy-image.py)
# -> Meshy model -> auto-rig -> Walk/Run merged. 35 credits.
# usage: tools/meshy-pose.sh <front.png> <OutName> <height_m> <workdir>
# Then compress: node tools/squeeze.mjs <workdir>/<OutName>.glb public/models/.../<OutName>.glb
set -e
IMG="$(realpath "$1")"; NAME="$2"; H="$3"; T=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$4/dl"; D=$(realpath "$4"); cd "$D"
API=https://api.meshy.ai/openapi/v1
python3 -I -c "
import json,base64,sys
json.dump({'image_url':'data:image/png;base64,'+base64.b64encode(open(sys.argv[1],'rb').read()).decode(),'ai_model':'latest','should_remesh':True,'topology':'triangle','target_polycount':15000,'should_texture':True,'enable_pbr':False,'symmetry_mode':'auto'},open('req.json','w'))" "$IMG"
wait_for() { for i in $(seq 1 120); do curl -sS $API/$1 > res.json || true; s=$(python3 -I -c "import json;print(json.load(open('res.json')).get('status'))" || true); case $s in SUCCEEDED|FAILED|CANCELED) break;; esac; sleep 8; done; echo "$1 $s"; [ "$s" = SUCCEEDED ] || { python3 -I -c "import json;print(json.load(open('res.json')).get('task_error'))"; exit 1; }; }
G=$(curl -sS -X POST $API/image-to-3d -H 'Content-Type: application/json' -d @req.json | python3 -I -c "import json,sys;print(json.load(sys.stdin)['result'])")
wait_for image-to-3d/$G
R=$(curl -sS -X POST $API/rigging -H 'Content-Type: application/json' -d "{\"input_task_id\":\"$G\",\"height_meters\":$H}" | python3 -I -c "import json,sys;print(json.load(sys.stdin)['result'])")
wait_for rigging/$R
python3 -I -c "
import json;d=json.load(open('res.json'))['result']
print(d['rigged_character_glb_url']);print(d['basic_animations']['walking_glb_url']);print(d['basic_animations']['running_glb_url'])" > urls.txt
i=0; for n in rigged walk run; do i=$((i+1)); curl -sS -o dl/$n.glb "$(sed -n ${i}p urls.txt)"; done
node "$T/combine.mjs" $D/dl/rigged.glb $D/dl/walk.glb $D/dl/run.glb $D/$NAME.glb >/dev/null && node "$T/fin.mjs" $D/$NAME.glb
echo "DONE $NAME gen $G rig $R $(stat -c %s $D/$NAME.glb)"
