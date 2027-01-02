#!/bin/sh
# Builds hearth code's own window (12 Oct 2026, a Tauri shell: terminal/app/window/) and puts it where `hearth`
# finds it: <home>/app/hearth code Window.app (terminal/src/window/server.mjs windowApp). Needs Rust (rustup);
# the first build takes a few minutes, later ones under one. `bun run window` runs this.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
home="${HEARTH_CODE_HOME:-$HOME/.hearth-code}"
# Until the app has moved ~/.agentic-coder (its folder until 20 Dec 2026) to ~/.hearth-code, that is the real one: an older
# launcher running this from the new code must not make a second ~/.hearth-code, which stopped the move (20 Dec 2026).
if [ -z "${HEARTH_CODE_HOME:-}" ] && [ ! -e "$home" ] && [ ! -L "$home" ] && [ -d "$HOME/.agentic-coder" ] && [ ! -L "$HOME/.agentic-coder" ]; then
  home="$HOME/.agentic-coder"
fi
target="$home/build/window-target"
cargo="$(command -v cargo || echo "$HOME/.cargo/bin/cargo")"
if [ ! -x "$cargo" ]; then
  echo "The window needs Rust: install it with rustup (its own page says how), then run this again."
  exit 1
fi
cd "$here"
# --locked: the crates Cargo.lock names, never newer ones picked at build time (18 Nov 2026, the audit).
CARGO_TARGET_DIR="$target" "$cargo" build --release --locked -j "${HEARTH_CODE_WINDOW_JOBS:-4}"
app="$home/app/hearth code Window.app"
new="$app.new"
rm -rf "$new"
mkdir -p "$new/Contents/MacOS" "$new/Contents/Resources"
cp "$target/release/hearth-code-window" "$new/Contents/MacOS/hearth-code-window"
cp "$here/icons/icon.icns" "$new/Contents/Resources/icon.icns"
cat > "$new/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleExecutable</key><string>hearth-code-window</string>
  <key>CFBundleIdentifier</key><string>dev.hearth-code.window</string>
  <key>CFBundleName</key><string>hearth code</string>
  <key>CFBundleDisplayName</key><string>hearth code</string>
  <key>CFBundleIconFile</key><string>icon.icns</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
  <key>HearthCodeHost</key><true/>
  <key>CFBundleDocumentTypes</key><array><dict>
    <key>CFBundleTypeName</key><string>Folder</string>
    <key>CFBundleTypeRole</key><string>Viewer</string>
    <key>LSHandlerRank</key><string>Alternate</string>
    <key>LSItemContentTypes</key><array><string>public.folder</string><string>public.item</string></array>
  </dict></array>
</dict></plist>
PLIST
# A window whose main.rs reads its page's address from HEARTH_CODE_WINDOW_URL says so here, and the window server then
# passes the address (with its key) that way instead of on the command line, which ps shows to every account
# (terminal/src/window/server.mjs urlFromEnv). An older main.rs still takes --url.
if grep -q HEARTH_CODE_WINDOW_URL "$here/src/main.rs"; then
  /usr/libexec/PlistBuddy -c 'Add :HearthCodeURLFromEnv bool true' "$new/Contents/Info.plist" >/dev/null
fi
codesign --force --deep --sign - "$new" >/dev/null 2>&1 || true
# The small app that sends the Mac's notices, so they carry hearth code's icon (terminal/src/window/notices.mjs). No window
# is lost to it: where it does not build, the notices go the old way.
notices="$home/app/hearth code Notices.app"
if rm -rf "$notices.new.app" && osacompile -o "$notices.new.app" "$here/notices.applescript"; then
  plist="$notices.new.app/Contents/Info.plist"
  cp "$here/icons/icon.icns" "$notices.new.app/Contents/Resources/applet.icns"
  # Newer macOS takes an applet's icon from its Assets.car, not applet.icns, while the plist names one.
  rm -f "$notices.new.app/Contents/Resources/Assets.car"
  /usr/libexec/PlistBuddy -c 'Delete :CFBundleIconName' "$plist" >/dev/null 2>&1 || true
  /usr/libexec/PlistBuddy -c 'Set :CFBundleName hearth code' "$plist"
  /usr/libexec/PlistBuddy -c 'Add :CFBundleDisplayName string hearth code' "$plist"
  /usr/libexec/PlistBuddy -c 'Add :CFBundleIdentifier string dev.hearth-code.notices' "$plist" 2>/dev/null || /usr/libexec/PlistBuddy -c 'Set :CFBundleIdentifier dev.hearth-code.notices' "$plist"
  /usr/libexec/PlistBuddy -c 'Add :LSUIElement bool true' "$plist" # no icon in the Dock while it speaks
  codesign --force --deep --sign - "$notices.new.app" >/dev/null 2>&1 || true
  rm -rf "$notices" && mv "$notices.new.app" "$notices"
fi || echo "The notices app did not build: notices go through osascript."
rm -rf "$app"
mv "$new" "$app"
# hearth code in /Applications (terminal/src/window/applications.mjs: the window asks before it puts it there) gets each new build
# too, so the icon and `hearth` open the same, newest window. Only the one whose id is this window's, and only when this
# account can write it; the running copy keeps the files it has until it quits. The tests give it a folder of their own
# (HEARTH_CODE_APPLICATIONS_DIR): a launcher test's stand-in build once replaced the real app here.
apps="${HEARTH_CODE_APPLICATIONS_DIR:-/Applications}/hearth code.app"
if [ -z "${HEARTH_CODE_HOME:-}" ] && [ -d "$apps" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$apps/Contents/Info.plist" 2>/dev/null)" = dev.hearth-code.window ]; then
  if rm -rf "$apps.new" 2>/dev/null && /usr/bin/ditto "$app" "$apps.new" 2>/dev/null && rm -rf "$apps" && mv "$apps.new" "$apps"; then
    /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$apps" >/dev/null 2>&1 || true
    echo "updated: $apps"
  else
    rm -rf "$apps.new" 2>/dev/null || true
    echo "$apps was not updated: this account cannot write it (the window offers to add it again)."
  fi
fi
# Its name until 20 Dec 2026 (the app was Agentic Coder): a copy left under it goes, and the window's own saved choices
# (its page's storage, kept by macOS under the app's id, dev.agentic-coder.window until then) are carried over once.
rm -rf "$home/app/Agentic Coder Window.app" "$home/app/Agentic Coder Window.app.tree"
wk="$HOME/Library/WebKit"
if [ -d "$wk/dev.agentic-coder.window" ] && [ ! -e "$wk/dev.hearth-code.window" ]; then cp -R "$wk/dev.agentic-coder.window" "$wk/dev.hearth-code.window" || true; fi
echo "built: $app"
