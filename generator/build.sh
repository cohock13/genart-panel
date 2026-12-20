#!/usr/bin/env bash
# generator Lambda のパッケージを generator/build/ に作る（実行: bash generator/build.sh）。
# 共通のお題・検証コード（eval/lib）とプロンプト、テスト用の player.html などを同梱する。
set -euo pipefail
cd "$(dirname "$0")/.."
B=generator/build
rm -rf "$B"
mkdir -p "$B/lib" "$B/prompts" "$B/web/vendor/three-r160"
cp generator/src/*.mjs generator/package.json "$B/"
cp eval/lib/brief.mjs eval/lib/validate.mjs eval/lib/schema.mjs eval/lib/p5-globals.json "$B/lib/"
cp eval/prompts/system-v4.md "$B/prompts/"
cp web/player.html web/fullscreen.js web/sw.js "$B/web/"
cp web/vendor/p5.min.js "$B/web/vendor/"
cp web/vendor/three-r160/three.min.js "$B/web/vendor/three-r160/"
# Lambda（Linux）用の依存をビルド先に入れ直す（手元の node_modules は使わない）
(cd "$B" && npm install --omit=dev --no-audit --no-fund --silent)
du -sh "$B"
