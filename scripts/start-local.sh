#!/usr/bin/env bash
# Run Babelfish fully on this machine: NeMo-Speech (Nemotron streaming ASR) on :8090,
# llama-server (Qwen3.5-2B, or 4B/9B on Apple Silicon) on :8091, then the app on :3000. Models come from
# benchmarks/fetch_local.sh. Ctrl+C stops everything this script started.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; B="$ROOT/.benchmark"
NEMO=$(echo "$B"/nemo-speech/nemo-speech-0.3.0-*/bin/nemo-speech)
LLAMA="$B/llama-cpu/llama-b12180/llama-server"
[[ -x "$NEMO" && -x "$LLAMA" ]] || { echo "Local models missing. Run benchmarks/fetch_local.sh first."; exit 1; }
pids=()
cleanup() {
  if (( ${#pids[@]} )); then
    kill "${pids[@]}" 2>/dev/null || true
    wait || true
  fi
}
trap cleanup EXIT
trap 'exit 0' INT TERM HUP
up() { curl --max-time 2 -s -o /dev/null "$1"; }
if ! up http://127.0.0.1:8090/; then
  echo "Starting speech recognition (Nemotron streaming 0.6B)…"
  "$NEMO" serve --host 127.0.0.1 --port 8090 --no-ui --asr-model "$B/downloads/nemotron-3.5-asr-streaming-0.6b.q8_0.gguf" \
    --asr.endpointing.enable=true --asr.endpointing.stop_history_eou_ms=1200 > "$B/nemo.log" 2>&1 & pids+=($!)
fi
if ! up http://127.0.0.1:8091/health; then
  model="$B/downloads/Qwen3.5-2B-Q4_K_M.gguf"
  if [[ "$(uname -s)-$(uname -m)" == Darwin-arm64 ]]; then
    # 9B needs about 6 GB on top of speech recognition, the browser and the OS: 16 GB Macs only.
    candidates=(Qwen3.5-4B-Q4_K_M.gguf)
    if (( $(sysctl -n hw.memsize) >= 16 * 1024 ** 3 )); then candidates=(Qwen3.5-9B-Q4_K_M.gguf "${candidates[@]}")
    elif [[ -f "$B/downloads/Qwen3.5-9B-Q4_K_M.gguf" && -z "${BABELFISH_MODEL:-}" ]]; then
      echo "Skipping Qwen3.5-9B: this Mac has under 16 GB of memory. Set BABELFISH_MODEL to use it anyway."
    fi
    for name in "${candidates[@]}"; do
      if [[ -f "$B/downloads/$name" ]]; then
        model="$B/downloads/$name"
        break
      fi
    done
  fi
  model="${BABELFISH_MODEL:-$model}"
  [[ -f "$model" ]] || { echo "Translation model missing: $model"; exit 1; }
  # 4 threads measured fastest on a 4-core Intel CPU (more was slower). On Apple Silicon use
  # the performance cores only; efficiency cores slow llama.cpp down. BABELFISH_THREADS overrides.
  threads=4
  if [[ "$(uname -s)" == Darwin ]]; then threads=$(sysctl -n hw.perflevel0.physicalcpu 2>/dev/null || echo 4); fi
  threads="${BABELFISH_THREADS:-$threads}"
  echo "Starting translation with $(basename "$model"), $threads threads…"
  "$LLAMA" -m "$model" --host 127.0.0.1 --port 8091 -c 4096 -t "$threads" --no-webui > "$B/llama.log" 2>&1 & pids+=($!)
else
  # A reused server may have a different model from the requested GGUF.
  model=$(curl -fsS --max-time 2 http://127.0.0.1:8091/v1/models |
    node -e 'const fs = require("node:fs"); process.stdout.write(JSON.parse(fs.readFileSync(0, "utf8")).data[0].id)' 2>/dev/null) || model=""
fi
ready() {
  up http://127.0.0.1:8090/ && curl --max-time 2 -fs http://127.0.0.1:8091/health >/dev/null
}
for i in $(seq 180); do
  ready && break
  sleep 1
done
ready || { echo "Model servers did not start; see .benchmark/*.log"; exit 1; }
BABELFISH_MODEL="$model" BABELFISH_PROVIDER=local node "$ROOT/server.js" &
app=$!
pids+=("$app")
wait "$app"
