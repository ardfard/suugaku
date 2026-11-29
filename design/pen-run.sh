#!/usr/bin/env bash
# usage: pen-run.sh step.js   -> runs execute() on suugaku.pen, saves
set -euo pipefail
cd "$(dirname "$0")"
js=$(node -e 'process.stdout.write(JSON.stringify(require("fs").readFileSync(process.argv[1],"utf8")))' "$1")
in=(); [ -f suugaku.pen ] && in=(--in suugaku.pen)
printf '%s\n' "execute({ input: $js })" 'save()' 'exit()' \
 | timeout 300 pen interactive "${in[@]}" --out suugaku.pen 2>&1 \
 | grep -v '│\|╭\|╰' | sed -n '/pen.*>/,$p' | grep -v "Goodbye\|^$" | tail -40
