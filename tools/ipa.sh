#!/bin/sh
# Fetches the latest app build from GitHub and adds the PC counters, which aren't in the public repository.
# Usage: sh tools/ipa.sh [output file] [build name]   Needs: gh signed in to this repository, site/counters.json, zip and unzip.
set -e
cd "$(dirname "$0")/.."; OUT=${1:-DraftHelper.ipa}
[ -s site/counters.json ] || { echo "Run python3 tools/counters.py first."; exit 1; }
R=$(git remote get-url origin | sed -E 's#^.*github.com[:/]##; s#\.git$##'); W=$(mktemp -d)
# "iPhone app build" reads the screen directly on iOS 27. "iPhone app build 26" always uses the recording add-on.
id=$(gh api "repos/$R/releases" --jq "[.[]|select(.name==\"${2:-iPhone app build}\")][0].assets[0].id")
[ -n "$id" ] && [ "$id" != null ] || { echo "No finished build found."; exit 1; }
gh api -H 'Accept: application/octet-stream' "repos/$R/releases/assets/$id" > "$W/app.ipa"
mkdir -p "$W/x/Payload/DraftHelper.app/site"; cp site/counters.json "$W/x/Payload/DraftHelper.app/site/"
(cd "$W/x" && zip -q ../app.ipa Payload/DraftHelper.app/site/counters.json)
unzip -tq "$W/app.ipa" >/dev/null; mv "$W/app.ipa" "$OUT"; rm -rf "$W"; echo "$OUT is ready"
