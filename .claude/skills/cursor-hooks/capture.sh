#!/bin/sh
# Appends each Cursor hook payload, with its event and a timestamp, to $CURSOR_CAPTURE (default $TMPDIR/cursor-events.jsonl).
out=${CURSOR_CAPTURE:-${TMPDIR:-/tmp}/cursor-events.jsonl}
payload=$(tr -d "\n")
printf '{"event":"%s","ms":%s,"payload":%s}\n' "$1" "$(perl -MTime::HiRes=time -e 'printf "%d", time*1000')" "${payload:-null}" >> "$out"
exit 0
