#!/usr/bin/env bash
# Frugality monitor for a revision's running cards (milestone-5-tasks.md, section 8).
# Usage: scripts/m5-monitor.sh <card> [<card> ...]
# Every 30 minutes it checks each card's worktree (../spanish-diplomacy-v1-m5r1-<card>): when a card
# has had no journal entry and no commit for 30 minutes, or its journal names the same failing gate
# three times, it prints the finding and exits, which wakes the coordinator. It never edits anything.
set -uo pipefail
cd "$(dirname "$0")/.."
stale=$((30 * 60))
while true; do
  sleep 1800
  now=$(date +%s)
  for card in "$@"; do
    tree="../spanish-diplomacy-v1-m5r1-$card"
    [[ -d "$tree" ]] || continue
    journal="$tree/build/logs/$card/journal.md"
    last=$(git -C "$tree" log -1 --format=%ct 2>/dev/null || echo 0)
    if [[ -f "$journal" ]]; then
      edited=$(stat -c %Y "$journal")
      (( edited > last )) && last=$edited
      loops=$(grep -oiE "(lint|typecheck|unit|coverage|build|budget|density|spec) (failed|fails)" "$journal" | sort | uniq -c | awk '$1 >= 3 { print $2, $3, "x" $1 }')
      [[ -n "$loops" ]] && { echo "LOOPING $card: $loops"; exit 0; }
    fi
    (( now - last > stale )) && { echo "STALLED $card: nothing for $(( (now - last) / 60 )) minutes"; exit 0; }
  done
done
