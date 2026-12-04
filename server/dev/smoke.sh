#!/usr/bin/env bash
# Curl smoke test for the terminal routes and the room-lighting flow.
#   bash dev/smoke.sh                        # against http://127.0.0.1:8787
#   BASE=http://127.0.0.1:8790 ROUNDS=20 bash dev/smoke.sh
# Every request uses the jury's limit (--max-time 10). The lighting POST only
# runs against a local server unless ALLOW_REMOTE_WRITE=1 is set.
set -u
BASE=${BASE:-http://127.0.0.1:8787}
BASE=${BASE%/}
ROOM=${ROOM:-climat}
EXPO=${EXPO:-accord-de-paris}
ROUNDS=${ROUNDS:-5}
failed=0
body=$(mktemp)
trap 'rm -f "$body"' EXIT

case "$BASE" in
  http://127.0.0.1:*|http://localhost:*|http://\[::1\]:*) ;;
  *) [ "${ALLOW_REMOTE_WRITE:-0}" = 1 ] || { echo "Refusing to POST to $BASE (set ALLOW_REMOTE_WRITE=1 to allow)."; exit 2; } ;;
esac

# check NAME METHOD PATH EXPECTED_TEXT [UNEXPECTED_TEXT]
check() {
  local name=$1 method=$2 path=$3 want=$4 avoid=${5:-}
  local out code time
  out=$(curl -sL --max-time 10 -X "$method" -o "$body" -w '%{http_code} %{time_total}' "$BASE$path") || true
  code=${out%% *}
  time=${out##* }
  if [ "$code" != 200 ]; then
    echo "FAIL $name: HTTP ${code:-none} after ${time:-?}s"; failed=$((failed + 1)); return
  fi
  if ! grep -qF -- "$want" "$body"; then
    echo "FAIL $name: missing \"$want\""; failed=$((failed + 1)); return
  fi
  if [ -n "$avoid" ] && grep -qF -- "$avoid" "$body"; then
    echo "FAIL $name: unexpected \"$avoid\""; failed=$((failed + 1)); return
  fi
  echo "ok   $name (${time}s)"
}

lit_before=$(curl -s --max-time 10 "$BASE/api/state")
for round in $(seq 1 "$ROUNDS"); do
  echo "── round $round/$ROUNDS"
  check 'GET /'               GET  /                 'MUSÉE 2046' '<!doctype'
  check 'GET /salles'         GET  /salles           "$BASE/salle/"
  check "GET /salle/$ROOM"    GET  "/salle/$ROOM"    'curl'
  check "GET /expo/$EXPO"     GET  "/expo/$EXPO"     'curl'
  check 'GET /api/state'      GET  /api/state        '"litRooms"'
  if [ "$round" = 1 ]; then
    case "$lit_before" in
      *"\"$ROOM\""*) echo "note $ROOM was already lit before the test" ;;
      *) check "GET /salle/$ROOM before light" GET "/salle/$ROOM" 'éteinte' ;;
    esac
  fi
  check "POST light $ROOM"    POST "/api/rooms/$ROOM/light" "\"$ROOM\""
  check 'GET /api/state after' GET /api/state        "\"$ROOM\""
  check "GET /salle/$ROOM lit" GET "/salle/$ROOM"    'allumée'
done

if [ "$failed" -gt 0 ]; then echo "$failed check(s) failed"; exit 1; fi
echo "All checks passed against $BASE"
