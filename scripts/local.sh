#!/usr/bin/env bash
# StreamVault on LocalStack — helper commands (used by the Makefile).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STACK=streamvault-local
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test
export AWS_REGION=eu-west-1 AWS_DEFAULT_REGION=eu-west-1
export AWS_ENDPOINT_URL=http://localhost.localstack.cloud:4566
export PATH="$ROOT/backend/node_modules/.bin:$PATH"
export SAM_CLI_TELEMETRY=0
# Newer AWS CLI/SDKs send CRC checksums that LocalStack 3.x does not accept
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

c_blue=$'\e[34m'; c_green=$'\e[32m'; c_dim=$'\e[2m'; c_off=$'\e[0m'
step() { echo "${c_blue}▸ $*${c_off}"; }

output() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

wait_localstack() {
  step "Waiting for LocalStack…"
  for _ in $(seq 1 60); do
    curl -sf localhost:4566/_localstack/health >/dev/null && return 0
    sleep 2
  done
  echo "LocalStack is not running. Start it with: make up" >&2; exit 1
}

build() {
  step "Building Lambda bundles (esbuild)"
  (cd "$ROOT/backend" && [ -d node_modules ] || npm install --silent --prefix "$ROOT/backend")
  (cd "$ROOT/backend" && sam build --config-env local >/dev/null 2>&1) || (cd "$ROOT/backend" && sam build --config-env local)
}

deploy() {
  wait_localstack
  build
  if aws cloudformation describe-stacks --stack-name "$STACK" >/dev/null 2>&1; then
    # LocalStack 3.x cannot reliably update/delete some resources (event source mappings),
    # and its state is in-memory anyway → recreate the container for a clean cloud.
    step "Resetting LocalStack for a clean deploy"
    (cd "$ROOT" && docker compose up -d --force-recreate localstack >/dev/null 2>&1)
    sleep 3
    wait_localstack
  fi
  aws s3 mb s3://sam-artifacts-local >/dev/null 2>&1 || true
  step "Deploying CloudFormation stack ($STACK)"
  (cd "$ROOT/backend" && sam deploy --config-env local 2>&1 | grep -E "CREATE_FAILED|Error|Successfully" || true)
  post_deploy
}

post_deploy() {
  local api; api="$(output ApiUrl)"
  [ -n "$api" ] && [ "$api" != "None" ] || { echo "Deploy failed" >&2; exit 1; }

  step "Verifying SES sender identity"
  aws ses verify-email-identity --email-address noreply@streamvault.local >/dev/null

  set_ai_key
  if [ -n "${AI_MODEL:-}" ]; then
    aws ssm put-parameter --name /streamvault/local/ai-model --value "$AI_MODEL" --overwrite >/dev/null
  fi

  echo "NEXT_PUBLIC_API_URL=$api" > "$ROOT/frontend/.env.local"
  echo "${c_green}✔ Backend ready${c_off}"
  echo "  API:      $api"
  echo "  Frontend: cd frontend && npm run dev  →  http://localhost:3001"
}

set_ai_key() {
  # Stores OPENROUTER_API_KEY (from the environment or .env) in Secrets Manager — never in code or the template.
  [ -f "$ROOT/.env" ] && set -a && . "$ROOT/.env" && set +a
  if [ -n "${OPENROUTER_API_KEY:-}" ]; then
    step "Storing OPENROUTER_API_KEY in Secrets Manager"
    aws secretsmanager put-secret-value --secret-id streamvault/local/openrouter \
      --secret-string "{\"apiKey\":\"$OPENROUTER_API_KEY\"}" >/dev/null
  else
    echo "${c_dim}  (no OPENROUTER_API_KEY — AI features use their offline fallback)${c_off}"
  fi
}

code() {
  # Fast inner loop: rebuild bundles and push them straight into the running Lambda functions.
  wait_localstack
  build
  step "Updating Lambda code"
  for dir in "$ROOT"/backend/.aws-sam/build/*Function; do
    local logical; logical="$(basename "$dir")"
    local name; name="$(aws cloudformation describe-stack-resource --stack-name "$STACK" \
      --logical-resource-id "$logical" --query StackResourceDetail.PhysicalResourceId --output text)"
    (cd "$dir" && zip -qr /tmp/sv-fn.zip .)
    aws lambda update-function-code --function-name "$name" --zip-file fileb:///tmp/sv-fn.zip >/dev/null
    rm -f /tmp/sv-fn.zip
    echo "  ${c_dim}$name${c_off}"
  done
  echo "${c_green}✔ Code updated${c_off}"
}

seed() {
  # Uploads every .mp4/.webm/.mov in a folder through the public API (exactly like the browser does).
  local dir="${1:-$ROOT/samples}"
  local api; api="$(output ApiUrl)"
  shopt -s nullglob nocaseglob
  local files=("$dir"/*.mp4 "$dir"/*.webm "$dir"/*.mov)
  if [ ${#files[@]} -eq 0 ]; then
    step "No videos in $dir — rendering the demo films (ffmpeg, ~3 min, cached afterwards)"
    mkdir -p "$dir"
    python3 - "$ROOT/scripts/demo-catalog.json" "$dir" <<'PY'
import json, sys, pathlib
films = json.load(open(sys.argv[1]))["films"]
for f in films:   # sidecar with hints for the AI enrichment step
    pathlib.Path(sys.argv[2], f["title"] + ".json").write_text(json.dumps({"genre": f["genre"], "notes": f["notes"]}))
PY
    python3 -c 'import json,sys; [print(f["title"]+"|"+f["look"]) for f in json.load(open(sys.argv[1]))["films"]]' "$ROOT/scripts/demo-catalog.json" |
    while IFS='|' read -r title look; do
      "$ROOT/scripts/render-look.sh" "$look" "$dir/$title.mp4"
      echo "  ${c_dim}rendered $title${c_off}"
    done
    if node -e 'import(process.argv[1]).then(m=>process.exit(m.chromePath()?0:1))' "$ROOT/scripts/lib/chrome.mjs" 2>/dev/null; then
      step "Designing covers (headless Chrome)"
      node "$ROOT/scripts/covers.mjs" "$dir"
    else
      echo "${c_dim}  (Chrome not found — posters will be captured from a video frame)${c_off}"
    fi
    files=("$dir"/*.mp4)
  elif [ -f "$dir/City Lights.mp4" ] && [ ! -f "$dir/City Lights.backdrop.jpg" ]; then
    node "$ROOT/scripts/covers.mjs" "$dir"   # demo films rendered earlier, covers missing
  fi
  for f in "${files[@]}"; do
    local title; title="$(basename "${f%.*}")"
    # optional sidecar <video>.json: {"genre": "Nature", "notes": "what it is about"} — hints for the AI
    local side="{}"; [ -f "${f%.*}.json" ] && side="$(cat "${f%.*}.json")"
    local type=video/mp4
    case "$(echo "$f" | tr "[:upper:]" "[:lower:]")" in *.webm) type=video/webm ;; *.mov) type=video/quicktime ;; esac
    local tmp; tmp="$(mktemp -d)"; local poster="$tmp/poster.jpg"
    local duration; duration="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" | cut -d. -f1)"
    local backdrop=""; [ -f "${f%.*}.backdrop.jpg" ] && backdrop="${f%.*}.backdrop.jpg"   # clean frame for the hero banner
    if [ -f "${f%.*}.jpg" ]; then
      cp "${f%.*}.jpg" "$poster"            # designed cover art
    else
      ffmpeg -loglevel error -y -ss "$(( duration / 3 ))" -i "$f" -frames:v 1 -vf scale=1280:-2 "$poster"
    fi
    local res; res="$(curl -sf -X POST "$api/uploads" -H 'Content-Type: application/json' -d "$(python3 -c '
import json,sys; print(json.dumps({"title":sys.argv[1],"contentType":sys.argv[2],"sizeBytes":int(sys.argv[3]),"durationSec":int(sys.argv[4]),"withPoster":True,"withBackdrop":bool(sys.argv[6]),**json.loads(sys.argv[5])}))' \
      "$title" "$type" "$(wc -c < "$f" | tr -d ' ')" "$duration" "$side" "$backdrop")")"
    curl -sf -X PUT -H 'Content-Type: image/jpeg' --data-binary @"$poster" "$(echo "$res" | python3 -c 'import json,sys;print(json.load(sys.stdin)["posterUploadUrl"])')"
    [ -n "$backdrop" ] && curl -sf -X PUT -H 'Content-Type: image/jpeg' --data-binary @"$backdrop" "$(echo "$res" | python3 -c 'import json,sys;print(json.load(sys.stdin)["backdropUploadUrl"])')"
    curl -sf -X PUT -H "Content-Type: $type" --data-binary @"$f" "$(echo "$res" | python3 -c 'import json,sys;print(json.load(sys.stdin)["videoUploadUrl"])')"
    rm -rf "$tmp"
    echo "  ${c_green}↑${c_off} $title"
  done
  echo "${c_green}✔ Uploaded — the Step Functions pipeline is processing them now${c_off}"
}

status() {
  local sm; sm="$(output StateMachineArn)"
  step "Recent pipeline executions"
  aws stepfunctions list-executions --state-machine-arn "$sm" --max-results 10 \
    --query 'executions[].[name,status,startDate]' --output table
  step "Videos"
  aws dynamodb scan --table-name streamvault-local --filter-expression "SK = :m" \
    --expression-attribute-values '{":m":{"S":"META"}}' \
    --query 'Items[].[id.S,title.S,status.S,genre.S,views.N]' --output table
  step "Emails captured by SES"
  curl -s localhost:4566/_aws/ses | python3 -c 'import json,sys; [print("  ✉", m["Subject"]) for m in json.load(sys.stdin).get("messages",[])]'
}

web() {
  local bucket; bucket="$(output WebBucketName)"
  step "Building static frontend"
  (cd "$ROOT/frontend" && npm run build >/dev/null)
  step "Uploading to S3 website bucket"
  aws s3 sync "$ROOT/frontend/out" "s3://$bucket" --delete >/dev/null
  aws s3api put-bucket-policy --bucket "$bucket" --policy "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":\"*\",\"Action\":\"s3:GetObject\",\"Resource\":\"arn:aws:s3:::$bucket/*\"}]}"
  echo "${c_green}✔ Hosted on S3:${c_off} $(output WebsiteUrl)"
}

demo_activity() {
  # Fake some audience: views (→ Trending), plus "continue watching" and "My List" for one profile.
  local api; api="$(output ApiUrl)"
  python3 - "$api" "${1:-demo-profile-0001}" <<'PY'
import json, sys, urllib.request
api, profile = sys.argv[1], sys.argv[2]
def call(method, path, body=None, headers={}):
    req = urllib.request.Request(api + path, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={"Content-Type": "application/json", **headers})
    return json.load(urllib.request.urlopen(req))
items = {v["title"]: v["id"] for row in call("GET", "/catalog")["rows"] if row["id"] == "new" for v in row["items"]}
order = ["City Lights", "Neon Tide", "Northern Veil", "Golden Hour", "The Deep", "Embers"]
for rank, title in enumerate(t for t in order if t in items):
    call("POST", "/events", {"events": [{"type": "play", "videoId": items[title]}] * (48 - rank * 8)})
pid = {"X-Profile-Id": profile}
progress = [("Golden Hour", 9), ("The Deep", 7)]
call("POST", "/events", {"events": [{"type": "progress", "videoId": items[t], "position": p, "duration": 15} for t, p in progress if t in items]}, pid)
for t in ("Embers", "Northern Veil"):
    if t in items: call("PUT", f"/me/list/{items[t]}", None, pid)
PY
  sleep 4   # Kinesis consumer batching window
  aws lambda invoke --function-name streamvault-trending-local /dev/null >/dev/null
}

screenshots() {
  # Captures the production build with headless Chrome. Served by a local static server because
  # LocalStack 3.x S3 websites drop the index document when the URL has a query string (?id=…).
  step "Building static frontend"
  (cd "$ROOT/frontend" && npm run build >/dev/null)
  python3 -m http.server 3002 --bind 127.0.0.1 --directory "$ROOT/frontend/out" >/dev/null 2>&1 &
  local server=$!
  trap "kill $server 2>/dev/null" RETURN
  sleep 1
  step "Generating demo audience activity"
  demo_activity "${1:-demo-profile-0001}"
  step "Capturing screenshots"
  node "$ROOT/scripts/screenshots.mjs" http://127.0.0.1:3002 "${1:-demo-profile-0001}"
}

"$@"
