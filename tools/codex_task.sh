#!/bin/bash
# Runs one Codex task once. Usage: tools/codex_task.sh E online
cd "$(dirname "$0")/.." || exit 1
export PATH="$HOME/.nvm/versions/node/v24.22.0/bin:$PATH"
letter=$1
file=tasks/$letter-codex-$2.md
[ -f "$file" ] || { echo "no task file: $file"; exit 1; }
mkdir -p tasks/logs
codex exec -s workspace-write -o "tasks/notes/$letter-codex-final.md" \
  "Read AGENTS.md and $file and carry out the task." </dev/null 2>&1 | tee "tasks/logs/$letter.log"
echo "task $letter finished"
