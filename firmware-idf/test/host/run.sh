#!/usr/bin/env bash
# Testy hostowe protokolu BLE (czyste C++ z main/ble/proto, bez ESP-IDF).
# Uzycie: firmware-idf/test/host/run.sh   (wymaga g++ >= 9)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
MAIN="$HERE/../../main"
OUT="${TMPDIR:-/tmp}/kalkmate-ble-host-tests"
CXX="${CXX:-g++}"
SAN="${SAN:--fsanitize=address,undefined -fno-sanitize-recover=undefined}"
"$CXX" -std=c++17 -O1 -g -Wall -Wextra -Werror $SAN -I"$MAIN" \
  "$HERE/test_main.cpp" "$MAIN"/ble/proto/*.cpp -o "$OUT"
"$OUT"

# Zgodnosc z referencja Python (tools/ble-sim/kmproto), jesli jest w repo.
if command -v python3 >/dev/null && [ -d "$HERE/../../../tools/ble-sim/kmproto" ]; then
  "$CXX" -std=c++17 -O1 -Wall -Wextra -Werror -I"$MAIN" "$HERE/interop_dump.cpp" "$MAIN"/ble/proto/*.cpp -o "$OUT-interop"
  "$OUT-interop" > "$OUT-interop.txt"
  python3 "$HERE/interop.py" "$OUT-interop.txt"
fi
