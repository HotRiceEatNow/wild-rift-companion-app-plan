#!/bin/sh
# Rebuild the data and icon sheets in site/ from metaradar.vn.
# Usage: sh tools/refresh.sh [output folder]   (default: site)
# Needs curl, python3 with Pillow, node, and network access to metaradar.vn.
set -e
here=$(cd "$(dirname "$0")" && pwd); out=${1:-$here/../site}; mkdir -p "$out"; out=$(cd "$out" && pwd)
work=$here/../.cache; mkdir -p "$work/mr/build" "$work/img"; cd "$work"
get() { curl -fsSL --compressed --retry 2 -m 30 -o "$1" "https://metaradar.vn$2"; }
get mr/sitemap.xml /sitemap.xml
get mr/tier.html /tier-list/
grep -oE '/build/[^/<]+/<' mr/sitemap.xml | cut -d/ -f3 | sort -u > slugs.txt
xargs -P 4 -I{} curl -fsSL --compressed --retry 2 -m 30 -o mr/build/{}.html https://metaradar.vn/build/{}/ < slugs.txt
python3 "$here/build.py"
# Icon names repeat across champions, so /champion-art/a/portrait.webp is stored as champion-art_a_portrait.webp.
python3 - > icons.txt <<'P'
import json, os
d = json.load(open('raw.json'))
paths = {c['img'] for c in d['C'].values()} | {r['icon'] for k in ('runes', 'spells') for r in d[k].values()} | {'/champion-art/nilah/portrait.webp'}
for p in sorted(paths):
    name = p[1:].replace('/', '_') if p.startswith('/champion-art/') else os.path.basename(p)
    if not os.path.exists('img/' + name): print(name, p)
P
xargs -P 4 -L 1 sh -c 'curl -fsSL --retry 2 -m 30 -o "img/$0" "https://metaradar.vn$1"' < icons.txt
python3 "$here/pack.py" . "$out" icons
echo "Now run: node tools/test.js, and set DATA_DATE in site/app.js to the tier list's date."
