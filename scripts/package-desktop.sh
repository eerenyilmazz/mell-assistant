#!/usr/bin/env bash
# Builds the desktop packages (P3-10, ADR 0027): AppImage and .deb with the backend, the device
# server, the UI and a pinned Node runtime inside. Output: apps/ui/src-tauri/target/release/bundle.
#
#   scripts/package-desktop.sh            downloads Node $NODE_VERSION from nodejs.org, checked
#                                         against its published SHA256
#   MELL_NODE_BINARY=/path/to/node ...    uses that binary instead (local trial builds)
set -euo pipefail

NODE_VERSION="${NODE_VERSION:-24.22.1}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TAURI="$ROOT/apps/ui/src-tauri"
OUT="$TAURI/bundle"
TRIPLE="x86_64-unknown-linux-gnu"

cd "$ROOT"
rm -rf "$OUT" "$TAURI/binaries"
mkdir -p "$OUT" "$TAURI/binaries"

pnpm --filter @mell/contracts build
pnpm --filter @mell/backend build
pnpm --filter @mell/device-mcp build
pnpm --filter @mell/ui build

# Production dependencies only, as real folders (no symlinks into the pnpm store).
for pkg in backend device-mcp; do
  pnpm --config.node-linker=hoisted --filter "@mell/$pkg" deploy --prod --legacy "$OUT/$pkg" >/dev/null
  rm -rf "$OUT/$pkg/src" "$OUT/$pkg/tsconfig.json"
  find "$OUT/$pkg/dist" -name '*.test.js' -delete
done
cp -r apps/ui/build "$OUT/ui"

if [[ -n "${MELL_NODE_BINARY:-}" ]]; then
  cp "$MELL_NODE_BINARY" "$TAURI/binaries/node-$TRIPLE"
else
  tmp="$(mktemp -d)"
  base="https://nodejs.org/dist/v$NODE_VERSION"
  tarball="node-v$NODE_VERSION-linux-x64.tar.xz"
  curl -fsSL --proto '=https' "$base/$tarball" -o "$tmp/$tarball"
  curl -fsSL --proto '=https' "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  (cd "$tmp" && grep " $tarball\$" SHASUMS256.txt | sha256sum -c -)
  tar -xJf "$tmp/$tarball" -C "$tmp"
  cp "$tmp/node-v$NODE_VERSION-linux-x64/bin/node" "$TAURI/binaries/node-$TRIPLE"
  rm -rf "$tmp"
fi
chmod 0755 "$TAURI/binaries/node-$TRIPLE"

cd "$ROOT/apps/ui"
pnpm exec tauri build --config src-tauri/tauri.release.conf.json --bundles appimage,deb
