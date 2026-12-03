#!/bin/bash
# Runs Codex round after round (tasks/H-codex-loop.md, tasks/prompts/<focus>.md) until stopped,
# and prints a short summary here after each round.
# Stop now: Ctrl-C. Stop after the current round: touch tasks/logs/loop/STOP
# Optional argument: maximum number of rounds (default: no limit).
cd "$(dirname "$0")/.." || exit 1
export PATH="$HOME/.nvm/versions/node/v24.22.0/bin:$PATH"
max=${1:-0}
logs=tasks/logs/loop
focuses=(bugs ui performance tests)
mkdir -p "$logs" tasks/notes
rm -f "$logs/STOP"
trap 'echo; echo "stopped"; exit 130' INT

sources=(shared server client tools docs maps assets)
fingerprint() { find "${sources[@]}" -type f ! -name .DS_Store ! -name '*.pyc' -exec shasum {} + | sort | shasum; }
run_tests() { node --test "shared/test/*.test.ts" "server/test/*.test.ts" "client/test/*.test.ts"; }

# What a round did: Codex's closing points, the files it touched and the test counts.
summary() {
  local report=$1 marker=$2 tests=$3 points
  points=$(sed -n '/^SUMMARY/,$p' "$report" 2>/dev/null | grep '^ *[-*] ' | head -5)
  [ -n "$points" ] || points=$(grep -v '^ *$' "$report" 2>/dev/null | head -4 | sed 's/^/- /')
  echo "  ------------------------------------------------------------"
  printf '%s\n' "${points:-- no report written}" | cut -c1-140 | sed 's/^ */  /'
  echo "  - Files: $(find "${sources[@]}" -type f -newer "$marker" ! -name .DS_Store ! -name '*.pyc' | head -6 | tr '\n' ' ')"
  echo "  - Tests: $(grep -E ' (pass|fail) [0-9]+$' "$tests" | tail -2 | awk '{printf "%s %s  ", $2, $3}')"
  echo "  ------------------------------------------------------------"
}

echo "Codex loop: ${focuses[*]}, in turn. Ctrl-C stops now; 'touch $logs/STOP' stops after a round."
n=$(find "$logs" -name '*.log' | wc -l | tr -d ' ')
done_rounds=0
failures=0
broken=0
while [ ! -e "$logs/STOP" ] && { [ "$max" -eq 0 ] || [ "$done_rounds" -lt "$max" ]; }; do
  n=$((n + 1))
  done_rounds=$((done_rounds + 1))
  focus=${focuses[$(((n - 1) % ${#focuses[@]}))]}
  [ "$broken" -gt 0 ] && focus=bugs
  # Nothing is committed yet, so keep a copy of the sources to roll back to (last 20 rounds).
  tar -czf "$logs/before-$n.tgz" "${sources[@]}" ./*.md package.json
  rm -f "$logs/before-$((n - 20)).tgz"
  before=$(fingerprint)
  echo
  echo "$(date '+%H:%M') round $n: $focus (working; full log in $logs/$n-$focus.log)"
  prompt="You are improving Frag Yard, a 2D jetpack multiplayer shooter for browsers and phones, as a
careful senior game developer. This is round $n of a loop, focus: $focus.
Read AGENTS.md, tasks/H-codex-loop.md and tasks/prompts/$focus.md, then carry out one round exactly as
they describe. Get evidence before editing, finish what you start, keep what the owner asked for, and be
honest about what you could not check. Close with the SUMMARY block from tasks/H-codex-loop.md."
  [ "$broken" -gt 0 ] && prompt="$prompt
First: the test suite failed after the last round. Find out why and fix it before anything else."
  if codex exec -s workspace-write -o "$logs/$n-$focus.md" "$prompt" </dev/null >"$logs/$n-$focus.log" 2>&1; then
    failures=0
  else
    failures=$((failures + 1))
    echo "round $n: codex failed ($failures in a row), see $logs/$n-$focus.log"
    [ "$failures" -ge 3 ] && { echo "stopping: codex failed 3 times"; break; }
    sleep 600
    continue
  fi
  if run_tests >"$logs/$n-tests.txt" 2>&1; then
    broken=0
    echo "$(date '+%H:%M') round $n done, tests pass"
  else
    broken=$((broken + 1))
    echo "$(date '+%H:%M') round $n done, TESTS FAIL ($broken in a row), see $logs/$n-tests.txt"
  fi
  summary "$logs/$n-$focus.md" "$logs/before-$n.tgz" "$logs/$n-tests.txt"
  [ "$broken" -ge 3 ] && { echo "stopping: tests failed 3 rounds in a row"; break; }
  if [ "$(fingerprint)" = "$before" ]; then
    echo "round $n changed nothing; waiting 30 minutes"
    sleep 1800
  fi
done
echo "loop finished"
