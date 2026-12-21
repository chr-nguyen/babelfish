#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
app="$PWD/Babelfish.app/Contents"
node_bin=$(node -p 'require("path").dirname(process.execPath)')
mkdir -p "$app/MacOS" "$app/Resources"
cp scripts/mac/Info.plist "$app/"
cp scripts/mac/Babelfish.icns "$app/Resources/"
printf '%s' "$node_bin" > "$app/Resources/NodePath"
swiftc -module-cache-path "$TMPDIR/babelfish-swift-cache" scripts/mac/Launcher.swift -o "$app/MacOS/Babelfish"
codesign --force --sign - "$app/.."
echo "Built $PWD/Babelfish.app"
