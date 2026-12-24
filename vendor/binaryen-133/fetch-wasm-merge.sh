#!/bin/bash
# Fetch binaryen 133's native wasm-merge and wasm-opt (the release's node build
# ships only wasm-opt, and runs it in Node). Pinned by sha256; extracts just
# those two and the libbinaryen they link (the Linux ones are static).
# The compiler needs the macOS wasm-opt; on Linux it is optional: the same
# output as wasm-opt.js, sooner.
# Output: vendor/binaryen-133/<platform>/binaryen-version_133/bin/{wasm-merge,wasm-opt}
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64)  asset=arm64-macos;  sum=ad66da82ac13f163e424b1643f16c6dfcccc98b5966296b43e52d3cab04f84a8; lib=lib/libbinaryen.dylib ;;
  Linux-x86_64)  asset=x86_64-linux; sum=2dc9c7813f5375db93d96ead4b78222fcc3e2677bbb832297af4797782a37489; lib= ;;
  *) echo "fetch-wasm-merge: no pinned asset for $(uname -s)-$(uname -m); add its sha256 from the version_133 release" >&2; exit 2 ;;
esac
tarball="$here/$asset.tar.gz"
[ -f "$tarball" ] || curl -sSLo "$tarball" "https://github.com/WebAssembly/binaryen/releases/download/version_133/binaryen-version_133-$asset.tar.gz"
sha256() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
echo "$sum  $tarball" | sha256 -c - >/dev/null || { echo "fetch-wasm-merge: sha256 mismatch for $tarball" >&2; exit 1; }
mkdir -p "$here/$asset"
tar xzf "$tarball" -C "$here/$asset" binaryen-version_133/bin/wasm-merge binaryen-version_133/bin/wasm-opt ${lib:+"binaryen-version_133/$lib"}
xattr -dr com.apple.quarantine "$here/$asset" 2>/dev/null || true
"$here/$asset/binaryen-version_133/bin/wasm-merge" --version
"$here/$asset/binaryen-version_133/bin/wasm-opt" --version
