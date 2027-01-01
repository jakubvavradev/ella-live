#!/bin/bash
# New version for everybody: tools/release.sh 2.4.0 "What is new"
set -euo pipefail; cd "$(dirname "$0")/.."; V=$1; N=$2
(cd web && npm version "$V" --no-git-tag-version --allow-same-version >/dev/null); tools/build.sh
git add -A; git diff --cached --quiet || git commit -qm "Ella Live $V: $N"; git push -q origin main
gh release create "v$V" ella-live.apk ella-live-mac.zip --title "Ella Live $V" --notes "$N"
