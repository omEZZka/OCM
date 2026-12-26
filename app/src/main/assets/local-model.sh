#!/bin/bash
# Called with an allowlisted model id and an ephemeral loopback API key.
set -euo pipefail
umask 077
mkdir -p /root/.liry/models
cd /root/.liry/models
model="$1.gguf"; alias_name="$1"
fetch() { # файл, адрес, sha256, что это
  if [ ! -f "$1" ]; then
    local total=0 have=0 pid
    total=$(curl -sIL --connect-timeout 20 --max-time 60 "$2" | tr -d '\r' | awk 'tolower($1)=="content-length:"{v=$2} END{print v+0}') || total=0
    if [ -f "$1.part" ]; then have=$(stat -c %s "$1.part"); fi
    if [ "${total:-0}" -le 0 ] || [ "$have" -lt "$total" ]; then
      curl -fsSL --retry 3 --connect-timeout 20 --continue-at - "$2" -o "$1.part" &
      pid=$!
      trap 'kill "$pid" 2>/dev/null || true' EXIT
      while kill -0 "$pid" 2>/dev/null; do
        echo "PROGRESS|$4|$(stat -c %s "$1.part" 2>/dev/null || echo 0)|${total:-0}"
        sleep 1
      done
      wait "$pid"
      trap - EXIT
    fi
    echo "PROGRESS|$4|$(stat -c %s "$1.part")|${total:-0}"
    echo "STEP|Проверяю файл"
    if ! echo "$3  $1.part" | sha256sum -c -; then
      rm -f "$1.part"
      echo "Файл повреждён при загрузке, попробуйте ещё раз."
      exit 1
    fi
    mv "$1.part" "$1"
  fi
}
# Если установка пакетов когда-то оборвалась (приложение закрыли), dpkg сначала надо доделать,
# иначе apt отказывается работать с кодом 100.
apt_repair() {
  dpkg --force-confold --force-confdef --configure -a || true
  apt-get -y -o Dpkg::Options::=--force-confold -f install || true
}
apt_install() {
  export DEBIAN_FRONTEND=noninteractive
  apt_repair
  apt-get update
  apt_repair
  if ! apt-get install -y --no-install-recommends "$@"; then
    echo "STEP|Чиню прерванную установку и пробую ещё раз"
    apt_repair
    apt-get install -y --no-install-recommends "$@"
  fi
}
build_sd() {
  echo "STEP|Устанавливаю инструменты сборки (несколько минут)"
  apt_install build-essential cmake
  echo "STEP|Скачиваю исходники генератора картинок"
  if [ ! -d sd/.git ]; then git init sd; fi
  git -C sd fetch --depth 1 https://github.com/leejet/stable-diffusion.cpp.git f5917dd27b6297f65683d1d8aaabf1990dc21e60
  git -C sd checkout --detach FETCH_HEAD
  git -C sd submodule update --init --recursive --depth 1
  echo "STEP|Собираю генератор картинок (долго)"
  cmake -S sd -B sd/build -DCMAKE_BUILD_TYPE=Release -DSD_BUILD_EXAMPLES=ON -DGGML_NATIVE=OFF
  cmake --build sd/build --target sd-cli -j2
}
hf=https://huggingface.co
case "$1" in
  coder)
    fetch coder.gguf "$hf/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/ebb2015119c907b064c512bf053e945850b5875f/qwen2.5-coder-0.5b-instruct-q4_k_m.gguf" 1d9614638d18024d0fbb36575a15f1302a3adf044df10345688ec4f6e1c4ff32 "Модель" ;;
  qwen)
    fetch qwen.gguf "$hf/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf" 6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e "Модель" ;;
  sd)
    fetch sd.gguf "$hf/second-state/stable-diffusion-v1-5-GGUF/resolve/031b5f5df991f511b3f5fa8fed6d99048ababb69/stable-diffusion-v1-5-pruned-emaonly-Q4_0.gguf" b8944e9fe0b69b36ae1b5bb0185b3a7b8ef14347fe0fa9af6c64c4829022261f "Модель"
    if [ ! -x sd/build/bin/sd-cli ]; then build_sd; fi
    echo IMAGE_READY
    exit 0 ;;
  hf|sdhf)
    # $3 = владелец/репозиторий, $4 = файл .gguf, $5 = sha256 (всё проверено приложением)
    repo="$3"; file="$4"; sum="$5"
    name="${sum:0:12}-$file"
    fetch "$name" "$hf/$repo/resolve/main/$file" "$sum" "Модель"
    if [ "$1" = sdhf ]; then
      ln -sfn "$name" sd.gguf
      if [ ! -x sd/build/bin/sd-cli ]; then build_sd; fi
      echo IMAGE_READY
      exit 0
    fi
    model="$name"; alias_name="${file%.gguf}" ;;
  *) exit 2 ;;
esac
fetch llama-b13559.tar.gz https://github.com/ggml-org/llama.cpp/releases/download/b13559/llama-b13559-bin-ubuntu-arm64.tar.gz 26f4b72cd67496696aa20777aa7920829bc33f42b44e5841a2d013d00f2e9500 "Движок"
echo "STEP|Запускаю модель"
tar xzf llama-b13559.tar.gz
export LD_LIBRARY_PATH="$PWD/llama-b13559"
# Wait for the model itself, not just for the HTTP socket to be bound.
llama-b13559/llama-server -m "$model" --host 127.0.0.1 --port 18592 --alias "$alias_name" --api-key "$2" -c 16384 -t 3 -np 1 --jinja &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for ((i=0;i<180;i++)); do
  kill -0 "$server" || exit 1
  if curl -fs --max-time 2 -H "Authorization: Bearer $2" http://127.0.0.1:18592/health >/dev/null; then
    echo LLAMA_READY
    wait "$server"
    exit $?
  fi
  sleep 1
done
echo "Не удалось запустить локальную модель за три минуты."
exit 1
