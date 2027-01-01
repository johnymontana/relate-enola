#!/usr/bin/env bash
# Rebuild the packaged graphs in public/graphs from pinned public commits.
#
#   RELATE_BIN=... showcase/scripts/build-graphs.sh [NAME...]
#
# Needs git, gzip and a relate with the enola-to-graph extension installed.
# Each graph is republished with a JSON checkpoint, which the browser build of
# Relate can read, and gzipped (the app unpacks it with DecompressionStream).
set -euo pipefail
relate=${RELATE_BIN:-relate}
here=$(cd "$(dirname "$0")/.." && pwd)
work=${SHOWCASE_WORK:-/tmp/enola-showcase}
mkdir -p "$work" "$here/public/graphs"

# name | repository | commit | members of a cluster (empty: one repository)
graphs="
fastapi-template|fastapi/full-stack-fastapi-template|72214c573fb2cdf3d234382ca0a0890c00b8234c|backend frontend
yellowstone-golf|johnymontana/yellowstone-golf|cffd001e80dd21af2149ac444b7e76ec05c34f4f|
freestyle-biathlon|johnymontana/freestyle-biathlon|675b2553021f95b150ab9956ecc4ddfd0805743d|
caddy|caddyserver/caddy|b06f6faf2ffb72f63ce096153cd2624ce2397006|
hono|honojs/hono|120a57190e7193187a0e8e40dba08894acedb98c|
"
while IFS='|' read -r name repo commit members; do
	[ -n "$name" ] || continue
	if [ $# -gt 0 ] && [[ " $* " != *" $name "* ]]; then continue; fi
	src=$work/$name
	if [ ! -d "$src/.git" ]; then
		git init -q "$src"
		git -C "$src" remote add origin "https://github.com/$repo"
	fi
	git -C "$src" fetch -q --depth 1 origin "$commit"
	git -C "$src" checkout -q FETCH_HEAD
	target=$src
	if [ -n "$members" ]; then
		target=$work/$name.yaml
		{ printf 'output:\n  root: "%s"\nrepos:\n' "$work/out-$name"; for m in $members; do printf '  - "%s"\n' "$src/$m"; done; } > "$target"
	fi
	rm -rf "$work/$name.rl" "$work/$name.web.rl"
	"$relate" run enola-to-graph "$target" --source-name "$name" -d "$work/$name.rl" | head -1 | cut -c1-200
	"$relate" clone --to-snapshot-format json "$work/$name.rl" "$work/$name.web.rl" > /dev/null
	gzip -9nc "$work/$name.web.rl" > "$here/public/graphs/$name.rl.gz"
done <<< "$graphs"
ls -l "$here/public/graphs"
