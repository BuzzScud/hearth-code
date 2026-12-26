#!/bin/sh
# The `hearth` command. GitHub's main is the original (18 Oct 2026, the owner's pick, "main, always"): each start
# asks GitHub for its main (at most 8 s), builds the one-file app from a clean copy of it when its code changed
# (~/.hearth-code/build/main, about 3 s), and runs that. Changes made in the folder and not pushed are never in
# the app: run them with `bun run start`. The folder itself is fast-forwarded to GitHub's main for that work, only
# on main and never over your own changes. A build that fails leaves the last good app in place. A rebuilt app also
# restarts the door (door.mjs runDoor), so one `hearth` is the whole update.
# /update in the app ends it with code 75 and the arguments to start again with; this script then builds GitHub's
# main and starts it again, in this window.
#   Installed as ~/.local/bin/coding by `bun run install-cli`; after that it installs itself from GitHub's main.
#   HEARTH_CODE_NO_UPDATE=1 coding   starts the app as it is, without asking GitHub or building.
#   HEARTH_CODE_NO_PULL=1 coding     does not ask GitHub: builds the main this Mac last saw.
#   HEARTH_CODE_PULLED_AT            when this start asked GitHub (seconds; set by fetch_main for what it starts): a
#                                launcher run again within HEARTH_CODE_PULL_FRESH seconds (30) does not ask again.
#   HEARTH_CODE_BUILD_ONLY=1 coding  builds and installs as a start does, then ends (bun run install-cli).
#   HEARTH_CODE_ON_OPEN=1 coding     what a Terminal opening runs (the lines on_open_hook puts in ~/.zshrc): asks GitHub and
#                                builds as a start does, at most once every 10 minutes, without starting the app.
#   HEARTH_CODE_INSTALL=1            bun run install-cli: this file, run from the repo, installs itself as ~/.local/bin/coding
#                                for that folder (install_cli below), then builds.
# hearth code was Agentic Coder until 20 Dec 2026 (the owner's rename). A switch given by its old name (AGENTIC_*: a shell
# profile, the hourly login item, the lines a Terminal runs) works as its HEARTH_CODE_* name, which wins when both are
# given; only names go through eval, never a value. Its folder ~/.agentic-coder moves to ~/.hearth-code once, the old
# name left as a link to it, for a login item, a Terminal's lines or a window from before that still name it (the app
# does the same, terminal/src/old-names.mjs).
for n in $(env | sed -n 's/^AGENTIC_\([A-Z0-9_]*\)=.*/\1/p'); do
  eval "[ -n \"\${HEARTH_CODE_$n+x}\" ] || { HEARTH_CODE_$n=\"\${AGENTIC_$n-}\"; export HEARTH_CODE_$n; }"
  unset "AGENTIC_$n"
done
# A ~/.hearth-code that holds only what a build or the door makes by itself (the window's build, the program, logs, the
# door's key) is not a home yet (20 Dec 2026, the M2: the hourly update ran the new code's window build first, the move
# saw that folder and never ran, and the app started on an empty home): it is put aside, the move goes on, and it is
# kept in the moved folder's backups/before-move-<time>. terminal/src/old-names.mjs LEFTOVERS is the same list.
only_leftovers() {
  for f in "$1"/* "$1"/.[!.]* "$1"/..?*; do
    [ -e "$f" ] || [ -L "$f" ] || continue
    case "${f##*/}" in app|build|logs|window|windows|door.json|door.key|.DS_Store|restart.*) ;; *) return 1 ;; esac
  done
  return 0
}
if [ -d "$HOME/.agentic-coder" ] && [ ! -L "$HOME/.agentic-coder" ]; then
  aside=""
  if [ -d "$HOME/.hearth-code" ] && [ ! -L "$HOME/.hearth-code" ] && only_leftovers "$HOME/.hearth-code" \
    && mv "$HOME/.hearth-code" "$HOME/.hearth-code.before-move-$$"; then
    aside="$HOME/.hearth-code.before-move-$$"
  fi
  if [ ! -e "$HOME/.hearth-code" ] && [ ! -L "$HOME/.hearth-code" ]; then
    if mv "$HOME/.agentic-coder" "$HOME/.hearth-code"; then
      ln -s .hearth-code "$HOME/.agentic-coder"
      if [ -n "$aside" ]; then
        mkdir -p "$HOME/.hearth-code/backups" && mv "$aside" "$HOME/.hearth-code/backups/before-move-$(date +%Y%m%d-%H%M%S)"
      fi
    elif [ -n "$aside" ]; then
      mv "$aside" "$HOME/.hearth-code" # as it was
    fi
  fi
fi
REPO="${HEARTH_CODE_REPO:-__REPO__}"
APP="$HOME/.hearth-code/app/hearth-code"
SRC="$HOME/.hearth-code/build/main"
LOG="$HOME/.hearth-code/logs/update.log"
BUN="$(command -v bun 2>/dev/null || echo "$HOME/.bun/bin/bun")"
RESTART="$HOME/.hearth-code/restart.$$"
# The window (terminal/src/window/server.mjs windowApp): where `bun run window` puts it.
WHOME="${HEARTH_CODE_HOME:-$HOME/.hearth-code}"
WIN="$WHOME/app/hearth code Window.app"
# The program was app/agentic-coder until 20 Dec 2026: moved to its new name once, with its stamps (so it is not built
# again for nothing), the old name left as a link to it, for a login item or a start file from before that names it.
OLD_APP="$HOME/.hearth-code/app/agentic-coder"
if [ ! -e "$APP" ] && [ -f "$OLD_APP" ] && [ ! -L "$OLD_APP" ] && mv "$OLD_APP" "$APP"; then
  ln -s hearth-code "$OLD_APP"
  for s in commit bun; do if [ -f "$OLD_APP.$s" ]; then mv "$OLD_APP.$s" "$APP.$s"; fi; done
fi

dim() { printf '\033[2m%s\033[0m\n' "$1" >&2; }
warn() { printf '\033[33m%s\033[0m\n' "$1" >&2; }
tilde() { echo "$1" | sed "s|^$HOME|~|"; }

# The app's home is yours alone (18 Nov 2026, the audit: it was open to every account on the Mac, and logs/web.log
# holds an invite link): the folder 700, and what is in its logs for you only. The default home always; another
# home (HEARTH_CODE_HOME) only when it is a folder of yours.
private_home() {
  for h in "$HOME/.hearth-code" "$WHOME"; do
    [ -d "$h" ] && [ ! -L "$h" ] && [ -O "$h" ] || continue
    chmod 700 "$h" 2>/dev/null
    [ -d "$h/logs" ] && chmod -R go-rwx "$h/logs" 2>/dev/null
  done
  return 0
}

# A folder whose path holds a quote, a $, a backquote, a backslash, a } or a new line cannot go in the REPO line at the
# top of this file: in its "${…:-…}" those end the quotes or the default, or run as code (18 Nov 2026, the audit).
unsafe_path() {
  case "$1" in *[\"\'\$\`\\}]*) return 0 ;; esac
  case "$1" in *'
'*) return 0 ;; esac
  return 1
}

# git with no terminal to ask on (a password or host key prompt fails instead of
# waiting), as update.mjs runs it.
g() {
  GIT_TERMINAL_PROMPT=0 GIT_ASKPASS= SSH_ASKPASS= GCM_INTERACTIVE=never \
    GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -o BatchMode=yes -o ConnectTimeout=5}" \
    git -C "$REPO" -c core.fsmonitor=false "$@"
}

# Asks GitHub for its main (refs/remotes/origin/main), whatever branch the folder is on: only from an https, ssh
# or on-this-Mac origin (update.mjs isSafeRemote). No internet, or no answer in 8 s: the main this Mac last saw.
fetched=0
fetch_main() {
  [ "${HEARTH_CODE_NO_UPDATE:-0}" != 1 ] && [ "${HEARTH_CODE_NO_PULL:-0}" != 1 ] && [ -e "$REPO/.git" ] && command -v git >/dev/null || return 0
  # The window's app and a session's keeper run through this script again a second after it has asked GitHub
  # (window/server.mjs and sessions.mjs appCommand): that run does not ask again (19 Oct 2026: about 0.5 s a start).
  case "${HEARTH_CODE_PULLED_AT:-}" in
    '' | *[!0-9]*) ;;
    *) since=$(($(date +%s) - $HEARTH_CODE_PULLED_AT)); [ "$since" -ge 0 ] && [ "$since" -lt "${HEARTH_CODE_PULL_FRESH:-30}" ] && return 0 ;;
  esac
  url="$(g remote get-url origin 2>/dev/null)"
  case "$url" in
    '' | *[[:space:]]* | *::*) return 0 ;;
    https://?* | ssh://[A-Za-z0-9_]* | /* | file:///*) ;;
    [A-Za-z0-9_]*@*:[!-]*) ;;
    *) return 0 ;;
  esac
  mkdir -p "$(dirname "$LOG")"
  g -c protocol.allow=never -c protocol.https.allow=always -c protocol.ssh.allow=always -c protocol.file.allow=always \
    -c http.sslVerify=true -c fetch.fsckObjects=true -c transfer.fsckObjects=true \
    -c gc.auto=0 -c maintenance.auto=false -c submodule.recurse=false \
    fetch --quiet --no-tags --no-recurse-submodules --no-write-fetch-head --refmap= \
    origin +refs/heads/main:refs/remotes/origin/main >"$LOG.pull" 2>&1 &
  fetch=$!
  # The time limit: stops the fetch if GitHub has not answered (a network that hangs).
  ( sleep "${HEARTH_CODE_PULL_WAIT:-8}"; kill "$fetch" ) >/dev/null 2>&1 &
  watch=$!
  wait "$fetch"
  ok=$?
  # The timer is no longer needed; the shell's "Terminated" notice for it is not news.
  { kill "$watch"; wait "$watch"; } 2>/dev/null
  # Asked, answered or not: what the app runs this script with again goes by it (above).
  HEARTH_CODE_PULLED_AT="$(date +%s)"
  export HEARTH_CODE_PULLED_AT
  if [ "$ok" != 0 ]; then
    dim "↻ Could not reach GitHub; building the main this Mac last saw."
    return 0
  fi
  fetched=1
}

# The folder, for your own work in it (bun run start): fast-forwarded to GitHub's main, only on main, only a
# fast-forward. Git refuses, and nothing changes, when a file you changed is in the way or the folder's main has
# commits GitHub does not; the app runs GitHub's main either way.
# $1 = noinstall: a Terminal opening, which runs nothing in the folder (18 Nov 2026): the next start installs.
pull() {
  [ "$fetched" = 1 ] || return 0
  [ "$(g symbolic-ref --short -q HEAD)" = main ] || return 0
  old="$(g rev-parse -q --verify refs/heads/main)"
  new="$(g rev-parse -q --verify refs/remotes/origin/main)"
  [ -n "$old" ] && [ -n "$new" ] && [ "$old" != "$new" ] || return 0
  g merge-base --is-ancestor "$new" "$old" && return 0 # GitHub is behind: nothing to take
  if ! g merge-base --is-ancestor "$old" "$new"; then
    warn "! The folder's main and GitHub's main both have new commits: run git pull in $(tilde "$REPO") to join them. The app runs GitHub's main."
    return 0
  fi
  n="$(g rev-list --count "$old..$new")"
  if ! g -c submodule.recurse=false merge --ff-only --quiet --no-edit refs/remotes/origin/main >>"$LOG.pull" 2>&1; then
    warn "! Files changed in $(tilde "$REPO") are in the way of GitHub's main (see $(tilde "$LOG.pull")), so the folder stays as it is. The app runs GitHub's main."
    return 0
  fi
  if [ "$n" = 1 ]; then dim "↻ Pulled 1 update from GitHub"; else dim "↻ Pulled $n updates from GitHub"; fi
  # Packages for the folder's own runs (bun run start), as bun install does after a pull that changed them: only when
  # that pull changed a package file, so a start does not run an install where other sessions work for nothing.
  [ "${1:-}" = noinstall ] && return 0
  if [ -n "$(g diff --name-only "$old" "$new" -- package.json package-lock.json bun.lock patches)" ] && [ -x "$BUN" ]; then
    dim "↻ Installing the packages hearth code now needs…"
    (cd "$REPO" && "$BUN" install) >"$LOG.install" 2>&1 || warn "! bun install failed (see $(tilde "$LOG.install"))"
  fi
}

# What the app is built from: GitHub's main as last fetched; a repo with no GitHub (a copy of its own) builds its main.
main_ref() {
  for r in refs/remotes/origin/main refs/heads/main; do
    c="$(g rev-parse -q --verify "$r^{commit}" 2>/dev/null)" && [ -n "$c" ] && { echo "$c"; return 0; }
  done
  return 1
}
# The first file of the app's code that differs between two commits, if any: what update.mjs isAppCode counts (the
# package files, the app's own files under evals/, and the code and text files under terminal/src, terminal/rules
# and models; no tests, results or READMEs).
app_code_between() {
  g diff --name-only "$1" "$2" -- terminal/src terminal/rules models package.json bun.lock bunfig.toml patches | awk '
    /^(package\.json|bun\.lock|bunfig\.toml)$/ || /^patches\// || /^models\/evals\/(record|run-tests|prompts)\.mjs$/ || /^models\/evals\/battle\/[^\/]+\.mjs$/ { print; exit }
    !/^(terminal\/src|terminal\/rules|models)\// { next }
    /(^|\/)(node_modules|results|evals|test)\// || /(^|\/)README\.md$/ { next }
    /\.(mjs|js|jsx|json|md|html|txt|swift|py)$/ { print; exit }'
}
# The packages a build needs are the same in two folders: package.json and patches/, and bun.lock when main has one
# (this repo keeps its lockfile out of git, so a folder's own lockfile is not a difference).
same_packages() {
  cmp -s "$1/package.json" "$2/package.json" || return 1
  if [ -e "$1/bun.lock" ]; then cmp -s "$1/bun.lock" "$2/bun.lock" || return 1; fi
  if [ -d "$1/patches" ] || [ -d "$2/patches" ]; then diff -rq "$1/patches" "$2/patches" >/dev/null 2>&1 || return 1; fi
  return 0
}
# Every package in main's package.json ($1) is in a node_modules folder ($2), with its patch on (patchedDependencies:
# patches/ink@7.1.1.patch is on when it takes back cleanly): not when main added a package the folder never installed.
# Looked at where that folder really is, since git apply does not look past a link.
packages_ready() {
  mods="$(cd -P "$2" 2>/dev/null && pwd)" || return 1
  (cd "$(dirname "$mods")" && PKG="$1" MODS="$(basename "$mods")" "$BUN" -e 'const fs = require("fs"), path = require("path"), { spawnSync } = require("child_process"), { PKG, MODS } = process.env, p = require(path.join(PKG, "package.json")); const has = Object.keys(p.dependencies ?? {}).every((d) => fs.existsSync(`${MODS}/${d}/package.json`)); const patched = Object.entries(p.patchedDependencies ?? {}).every(([spec, file]) => spawnSync("git", ["apply", "--check", "-R", "--directory", `${MODS}/${spec.slice(0, spec.lastIndexOf("@"))}`, path.join(PKG, file)]).status === 0); process.exit(has && patched ? 0 : 1)') >/dev/null 2>&1
}
install_packages() {
  dim "↻ Installing the packages hearth code now needs…"
  (cd "$1" && "$BUN" install) >"$LOG.install" 2>&1 || warn "! bun install failed (see $(tilde "$LOG.install"))"
}

# What an update stopped halfway left (a start closed while it built or swapped): its copy, the copy it was putting
# away and the app it built, each named with that start's number ($$), the copy's .tar too (26 Dec 2026: 229 MB from
# three updates stopped on 16 and 20 Dec). Removed only when that start has ended AND the leftover is over an hour old:
# a start still building keeps its own, and a launcher run inside hearth code's sandbox, where kill -0 on another
# process fails as if it had ended (no signals to what already runs), never takes a running build's files.
sweep_leftovers() {
  for f in "$SRC".new.* "$SRC".old.* "$APP".[0-9]*; do
    [ -e "$f" ] || [ -L "$f" ] || continue
    n="${f%.tar}"; n="${n##*.}"
    case "$n" in '' | *[!0-9]*) continue ;; esac
    [ "$n" = "$$" ] && continue
    kill -0 "$n" 2>/dev/null && continue
    [ -n "$(find "$f" -maxdepth 0 -mmin +60 2>/dev/null)" ] || continue
    rm -rf "$f"
  done
}
# $SRC is always a clean copy of the commit in $APP.commit: when main moves it is copied out again (about 0.3 s),
# and the app is built from it only when the app's code moved too (about 3 s), not for pages or tests.
rebuild() {
  [ "${HEARTH_CODE_NO_UPDATE:-0}" != 1 ] && [ -x "$BUN" ] && [ -e "$REPO/.git" ] && command -v git >/dev/null || return 0
  sweep_leftovers
  want="$(main_ref)" || { [ -x "$APP" ] && return 0; printf 'There is no main to build in %s\n' "$(tilde "$REPO")" >&2; exit 1; }
  # The Bun it was built with: a newer Bun (bun upgrade) rebuilds it, so the app gets what
  # that Bun adds (background sessions need 1.3.5 or later).
  BUNV="$("$BUN" --version 2>/dev/null)"
  built="$(cat "$APP.commit" 2>/dev/null)"
  # Only a main that carries on from the one this Mac built last (18 Nov 2026, the audit): a main that was rewritten
  # or force-pushed, or that this repo does not hold the last build's commit for, is not built, and the app you have
  # stays. If that main is yours on purpose, bun run install-cli in the folder builds it (it forgets the last build).
  if [ -n "$built" ] && [ "$built" != "$want" ] && [ -x "$APP" ] && ! g merge-base --is-ancestor "$built" "$want" 2>/dev/null; then
    warn "! GitHub's main ($(printf '%s' "$want" | cut -c1-7)) does not carry on from the main this Mac built ($(printf '%s' "$built" | cut -c1-7)): it was rewritten or force-pushed, so it is not built. The app stays as it was. If that main is meant, run bun run install-cli in $(tilde "$REPO")."
    return 0
  fi
  build=1
  if [ -x "$APP" ] && [ "$(cat "$APP.bun" 2>/dev/null)" = "$BUNV" ] && [ -d "$SRC" ] && [ -n "$built" ] && g cat-file -e "$built^{commit}" 2>/dev/null; then
    [ "$built" = "$want" ] && return 0
    [ -n "$(app_code_between "$built" "$want")" ] || build=0
  fi
  mkdir -p "$(dirname "$SRC")" "$(dirname "$APP")" "$(dirname "$LOG")"
  # The copy: exactly what git holds for that commit, nothing of the folder's.
  new="$SRC.new.$$"
  rm -rf "$new" "$new.tar" && mkdir -p "$new"
  paths=""
  # terminal/test/test-tmp.mjs: the tests' sweep, which a Terminal opening runs from this copy (on_open).
  # terminal/scripts/shims: the folders package.json's file: packages come from (react-devtools-core), which bun install
  # needs whenever main's packages change; without them the install failed and so did the build (7 Dec 2026).
  for p in terminal/src terminal/rules terminal/app terminal/scripts/shims models package.json bun.lock bunfig.toml patches terminal/test/test-tmp.mjs; do
    g cat-file -e "$want:$p" 2>/dev/null && paths="$paths $p"
  done
  # shellcheck disable=SC2086 # git's own names, no spaces
  if ! { g archive --format=tar -o "$new.tar" "$want" $paths && tar -xf "$new.tar" -C "$new"; } >"$LOG" 2>&1; then
    rm -rf "$new" "$new.tar"
    if [ -x "$APP" ]; then warn "! GitHub's main could not be copied out (see $(tilde "$LOG")); starting the last good version."; return 0; fi
    printf 'The first build failed; see %s\n' "$LOG" >&2
    exit 1
  fi
  rm -f "$new.tar"
  if [ "$build" = 0 ]; then
    # Same packages (they count as the app's code): the last copy's, as they are.
    if [ -e "$SRC/node_modules" ] || [ -L "$SRC/node_modules" ]; then mv "$SRC/node_modules" "$new/node_modules"; fi
  else
    # Its packages: the folder's when main's package files are the folder's and all of them are there, else the
    # last copy's when they have not changed, else installed for it (never through a link to another folder's).
    if [ -d "$REPO/node_modules" ] && same_packages "$new" "$REPO" && packages_ready "$new" "$REPO/node_modules"; then
      ln -s "$REPO/node_modules" "$new/node_modules"
    elif [ -d "$SRC/node_modules" ] && [ ! -L "$SRC/node_modules" ] && same_packages "$new" "$SRC"; then
      mv "$SRC/node_modules" "$new/node_modules"
    else
      install_packages "$new"
    fi
    tmp="$APP.$$"
    # Built without the shell's NODE_ENV: bun build writes the NODE_ENV it runs with into the app, and an app built
    # with the tests' (NODE_ENV=test) made a throwaway home at every start, so it never found your
    # settings or its window and opened in the terminal (18 Oct 2026). It is built as production instead
    # (4 Dec 2026): with none, the app carried React's development build, which keeps more for every draw of
    # the window; a window on hearth grew to 16 GB in 5 hours (docs: "A long window's memory").
    if ! (cd "$new" && env -u NODE_ENV "$BUN" build --compile --minify --define 'process.env.NODE_ENV="production"' terminal/src/cli.jsx --outfile "$tmp") >"$LOG" 2>&1; then
      # The last copy keeps its packages back.
      if [ -d "$new/node_modules" ] && [ ! -L "$new/node_modules" ] && [ -d "$SRC" ] && [ ! -e "$SRC/node_modules" ]; then mv "$new/node_modules" "$SRC/node_modules"; fi
      rm -rf "$new" "$tmp"
      if [ -x "$APP" ]; then
        warn "! GitHub's main did not build (see $(tilde "$LOG")); starting the last good version."
        return 0
      fi
      printf 'The first build failed; see %s\n' "$LOG" >&2
      exit 1
    fi
  fi
  old="$SRC.old.$$"
  rm -rf "$old"
  if [ -d "$SRC" ]; then mv "$SRC" "$old"; fi
  mv "$new" "$SRC"
  rm -rf "$old"
  if [ "$build" = 1 ]; then
    # bun leaves the file open to every account on the Mac; only you may change the app
    chmod 755 "$tmp"
    mv -f "$tmp" "$APP"
    printf '%s' "$BUNV" > "$APP.bun"
  fi
  printf '%s' "$want" > "$APP.commit"
  [ "$build" = 1 ] && dim "↻ hearth code updated to main ($(printf '%s' "$want" | cut -c1-7))"
  # This script too, from the same commit (what bun run install-cli does): used from the next start. Only the
  # installed launcher for this repo, a plain file of yours, replaced whole (mv), so this run carries on with it.
  # The folder goes in place of the first mark only (update.mjs refreshLauncher), word for word; the mark is
  # spelt in two parts here, so the one in REPO= above stays the only one in this file.
  lsrc="$SRC/terminal/app/hearth-code-launcher.sh"
  if [ -f "$lsrc" ] && [ -f "$0" ] && [ ! -L "$0" ] && [ -O "$0" ] && grep -qF "REPO=\"\${HEARTH_CODE_REPO:-$REPO}\"" "$0"; then
    awk -v repo="$REPO" -v mark="__RE""PO__" '!done && (i = index($0, mark)) { $0 = substr($0, 1, i - 1) repo substr($0, i + length(mark)); done = 1 } { print }' "$lsrc" > "$0.new" \
      && { cmp -s "$0.new" "$0" && rm -f "$0.new" || { chmod +x "$0.new" && mv -f "$0.new" "$0"; }; }
  fi
  return 0
}

# hearth code's own window (terminal/app/window, a Tauri shell) is built from the same copy of main by itself: the
# first time on a Mac that has Rust's cargo (18 Oct 2026, the owner: "make coding build the window by itself"), and
# again whenever main changes its code. In the background, so no start waits: until it is in place, the window you
# have (or the terminal) is used. Not off a Mac, nor where the window is turned off (HEARTH_CODE_WINDOW=off, as in the
# tests: what windowWanted in terminal/src/window/server.mjs skips), and once a start: by the coding you typed, not
# again by the session or the window it opens, which run the app through this script too. The stamp beside the window
# is git's id for main's terminal/app/window it was built from; a build that failed is tried again only when main
# changes that code.
window_shell() {
  [ "${HEARTH_CODE_NO_UPDATE:-0}" != 1 ] && [ -d "$SRC/terminal/app/window" ] && [ "$(uname -s)" = Darwin ] || return 0
  [ -z "${HEARTH_CODE_IN_HOST:-}" ] && [ -z "${HEARTH_CODE_WINDOW_CHILD:-}" ] || return 0
  case "$(printf '%s' "${HEARTH_CODE_WINDOW:-}" | tr '[:upper:]' '[:lower:]')" in off | 0 | no | false | terminal) return 0 ;; esac
  tree="$(g rev-parse -q --verify "$(cat "$APP.commit" 2>/dev/null):terminal/app/window" 2>/dev/null)" && [ -n "$tree" ] || return 0
  old_win="$WHOME/app/Agentic Coder Window.app"
  if [ ! -e "$WIN" ] && [ -d "$old_win" ] && mv "$old_win" "$WIN"; then
    if [ -f "$old_win.tree" ]; then mv "$old_win.tree" "$WIN.tree"; fi
  fi
  [ -d "$WIN" ] && [ "$(cat "$WIN.tree" 2>/dev/null)" = "$tree" ] && return 0
  lock="$WHOME/build/window.lock"
  wlog="$WHOME/logs/window-build.log"
  failed="$WHOME/build/window.failed"
  if [ -d "$lock" ]; then
    if kill -0 "$(cat "$lock/pid" 2>/dev/null)" 2>/dev/null; then
      [ -d "$WIN" ] || dim "↻ The window is still being built (see $(tilde "$wlog")); a start after that opens it."
      return 0
    fi
    rm -rf "$lock"
  fi
  if [ "$(cat "$failed" 2>/dev/null)" = "$tree" ]; then
    [ -d "$WIN" ] || warn "! The window did not build (see $(tilde "$wlog"); bun run window in $(tilde "$REPO") shows why). hearth tries again when main changes it."
    return 0
  fi
  if ! command -v cargo >/dev/null && [ ! -x "$HOME/.cargo/bin/cargo" ]; then
    if [ -d "$WIN" ]; then warn "! The window has an update on GitHub's main, and building it needs Rust (rustup.rs). The window you have is used until then."
    else dim "hearth code opens in its own window once Rust is installed (rustup.rs): the next start builds it."; fi
    return 0
  fi
  mkdir -p "$WHOME/build" "$WHOME/logs" && mkdir "$lock" 2>/dev/null || return 0
  # Its own copy: a later start may copy main out again while this builds.
  ws="$WHOME/build/window-src"
  if ! { rm -rf "$ws" && cp -R "$SRC/terminal/app/window" "$ws"; }; then rm -rf "$lock" "$ws"; return 0; fi
  if [ -d "$WIN" ]; then dim "↻ The window is being built from GitHub's main in the background (see $(tilde "$wlog")); the next start uses it."
  else dim "↻ Building hearth code's window for the first time, in the background (a few minutes; see $(tilde "$wlog")); a start after that opens it."; fi
  # nohup: it carries on when this Terminal closes. The stamp is written only when the build put the window in
  # place; a failure is written down instead, so the next starts do not run the same failing build again.
  nohup sh -c 'echo $$ > "$1/pid"; if sh "$2/build.sh"; then printf "%s" "$3" > "$4.tree"; rm -f "$5"; else printf "%s" "$3" > "$5"; fi; rm -rf "$2" "$1"' \
    window-build "$lock" "$ws" "$tree" "$WIN" "$failed" >"$wlog" 2>&1 </dev/null &
}

# A Terminal that opens updates hearth code (18 Oct 2026, the owner: "update it so if a terminal opens, it updates
# from git"; their picks: in the background, on every Mac with coding). ~/.zshrc starts `HEARTH_CODE_ON_OPEN=1 coding`
# behind the prompt; on_open asks GitHub, pulls and builds as a start does, and ends without starting the app: at most
# once every 10 minutes (HEARTH_CODE_ON_OPEN_EVERY, minutes) and one at a time. A new version is said once, dim, at the
# next prompt (the lines' precmd reads logs/on-open.said).
on_open() {
  stamp="$WHOME/logs/on-open.at"
  lock="$WHOME/build/on-open.lock"
  mkdir -p "$WHOME/logs" "$WHOME/build" || return 0
  now_s="$(date +%s)"
  last_s="$(cat "$stamp" 2>/dev/null)"
  case "$last_s" in '' | *[!0-9]*) ;; *) [ $((now_s - last_s)) -lt $((${HEARTH_CODE_ON_OPEN_EVERY:-10} * 60)) ] && return 0 ;; esac
  if ! mkdir "$lock" 2>/dev/null; then
    kill -0 "$(cat "$lock/pid" 2>/dev/null)" 2>/dev/null && return 0
    rm -rf "$lock" && mkdir "$lock" 2>/dev/null || return 0
  fi
  echo $$ > "$lock/pid"
  echo "$now_s" > "$stamp"
  was="$(cat "$APP.commit" 2>/dev/null)"
  fetch_main
  pull noinstall
  rebuild
  # What earlier test runs left running (a run cut off, one inside hearth code's sandbox, which cannot stop
  # another's): stopped by the tests' own sweep. Run from the clean copy of the main built just now, never from the
  # folder, whose files anyone working in it may have changed (18 Nov 2026, the audit). Outside any sandbox.
  if [ -f "$SRC/terminal/test/test-tmp.mjs" ] && [ "$(cat "$APP.commit" 2>/dev/null)" = "$(main_ref)" ] && [ -x "$BUN" ]; then
    "$BUN" "$SRC/terminal/test/test-tmp.mjs" --sweep >"$WHOME/logs/on-open.sweep" 2>&1
  fi
  window_shell
  # Loops on set days whose process went with it (the Mac restarted) go on again (app/loops-keeper.mjs). Not from the hourly login
  # item: macOS lets what launchd starts read no Desktop folder, so they wait for a Terminal or a window to open.
  case "${XPC_SERVICE_NAME:-}" in
    com.hearth-code.* | com.agentic-coder.*) ;;
    *) if [ -x "$APP" ] && [ -n "$(ls "$WHOME/loops" 2>/dev/null)" ]; then HEARTH_CODE_NO_UPDATE=1 "$APP" loops-keep --back >/dev/null 2>&1 </dev/null; fi ;;
  esac
  now="$(cat "$APP.commit" 2>/dev/null)"
  if [ -n "$now" ] && [ "$now" != "$was" ]; then
    printf "↻ hearth code updated to GitHub's main (%s)\n" "$(printf '%s' "$now" | cut -c1-7)" > "$WHOME/logs/on-open.said"
  fi
  rm -rf "$lock"
}
# The lines in ~/.zshrc that start it, put there once by a start or bun run install-cli (the note on-open.hook says they
# were, so lines you take out stay out). Only for zsh, the Mac's own shell; never with HEARTH_CODE_ON_OPEN_HOOK=off (the
# tests). A launchd service has no SHELL: the account's own shell is asked then. Asked first (18 Nov 2026, the audit:
# they were added without a word asked): HEARTH_CODE_ON_OPEN_HOOK=on is a yes given already (install.sh asks, HEARTH_CODE_YES=1
# says yes); unset, a start in a terminal asks once, and a no is kept in the note too; with no terminal, nothing yet.
on_open_hook() {
  [ "${HEARTH_CODE_ON_OPEN_HOOK:-}" = off ] && return 0
  [ -e "$WHOME/on-open.hook" ] && return 0
  sh_="${SHELL:-$(dscl . -read "/Users/$(id -un)" UserShell 2>/dev/null | awk '{print $2}')}"
  case "$sh_" in *zsh) ;; *) return 0 ;; esac
  if [ "${HEARTH_CODE_ON_OPEN_HOOK:-}" != on ]; then
    # Only you at a terminal: not the window's or a session's own run of this script (their terminal is the app's).
    [ -t 0 ] && [ -t 2 ] && [ -z "${HEARTH_CODE_IN_HOST:-}" ] && [ -z "${HEARTH_CODE_WINDOW_CHILD:-}" ] || return 0
    printf 'Update hearth code from GitHub whenever a Terminal opens? It adds a few lines to %s [Y/n] ' "$(tilde "${ZDOTDIR:-$HOME}/.zshrc")" >&2
    read -r yes_ || yes_=n
    case "$yes_" in [nN]*) mkdir -p "$WHOME" && echo "declined $(date)" > "$WHOME/on-open.hook"; dim "Not added: hearth updates itself when you start it."; return 0 ;; esac
  fi
  rc="${ZDOTDIR:-$HOME}/.zshrc"
  # The block a Mac got before 20 Dec 2026 says Agentic Coder; it still works (it runs coding), so none is added.
  if ! grep -qF -e '>>> hearth code: update when a Terminal opens' -e '>>> Agentic Coder: update when a Terminal opens' "$rc" 2>/dev/null; then
    cat >> "$rc" <<'ZSHRC' || return 0

# >>> hearth code: update when a Terminal opens (coding put these lines here; delete them to stop it) >>>
if [ -x "$HOME/.local/bin/coding" ]; then
  ( HEARTH_CODE_ON_OPEN=1 nohup "$HOME/.local/bin/coding" >/dev/null 2>&1 </dev/null & )
  _agentic_said() { local f="$HOME/.hearth-code/logs/on-open.said"; [ -s "$f" ] && printf '\033[2m%s\033[0m\n' "$(cat "$f")" && rm -f "$f"; return 0; }
  autoload -Uz add-zsh-hook && add-zsh-hook precmd _agentic_said
fi
# <<< hearth code <<<
ZSHRC
    dim "hearth code now updates itself from GitHub when a Terminal opens (lines added to $(tilde "$rc"); delete them to stop it)."
  fi
  mkdir -p "$WHOME" && date > "$WHOME/on-open.hook"
}

# The hearth command (20 Dec 2026, the owner's pick: "type hearth"; the app was Agentic Coder until then): a
# two-line script beside coding that runs coding, so coding stays the one that updates itself and the old name keeps
# working. It is put there only while no other program has the name: hearth's own terminal app installs a `hearth`
# command too, and that one is never replaced (on that Mac, coding is this app's name). Answers 2 when it is someone
# else's, 0 otherwise.
HEARTH_MARK='# hearth code: the hearth command runs coding'
hearth_link() {
  hb="$HOME/.local/bin"
  [ -x "$hb/coding" ] || return 0
  if [ -e "$hb/hearth" ] || [ -L "$hb/hearth" ]; then
    grep -qF "$HEARTH_MARK" "$hb/hearth" 2>/dev/null || return 2
  elif other_h="$(command -v hearth 2>/dev/null)" && [ -n "$other_h" ] && ! grep -qF "$HEARTH_MARK" "$other_h" 2>/dev/null; then
    # one on PATH with the mark is this app's own two lines from another home folder (a test's, or a moved one): ours
    return 2
  fi
  want_h="$(printf '#!/bin/sh\n%s\nexec "$HOME/.local/bin/coding" "$@"' "$HEARTH_MARK")"
  [ "$(cat "$hb/hearth" 2>/dev/null)" = "$want_h" ] && return 0
  printf '%s\n' "$want_h" > "$hb/hearth.new" && chmod 755 "$hb/hearth.new" && mv -f "$hb/hearth.new" "$hb/hearth"
  return 0
}

# bun run install-cli (HEARTH_CODE_INSTALL=1, run from the repo with HEARTH_CODE_REPO set to it): this file becomes
# ~/.local/bin/coding with the folder in its REPO line (put in by awk from the environment, word for word, never
# through sed or a shell's quotes), then that coding builds and installs main and ends (HEARTH_CODE_BUILD_ONLY).
install_cli() {
  if [ -z "${HEARTH_CODE_REPO:-}" ] || unsafe_path "$REPO"; then
    printf 'bun run install-cli: the folder %s has a quote, $, backquote, backslash, } or new line in its path, which the hearth command cannot hold. Move or rename it, then run this again.\n' "$(tilde "$REPO")" >&2
    exit 1
  fi
  bin="$HOME/.local/bin"
  mkdir -p "$bin" "$HOME/.hearth-code/app" && private_home && rm -f "$APP.commit" || exit 1
  REPO_PATH="$REPO" awk -v mark="__RE""PO__" 'BEGIN { repo = ENVIRON["REPO_PATH"] } !done && (i = index($0, mark)) { $0 = substr($0, 1, i - 1) repo substr($0, i + length(mark)); done = 1 } { print }' "$0" > "$bin/coding.new" \
    && chmod +x "$bin/coding.new" && mv -f "$bin/coding.new" "$bin/coding" || exit 1
  HEARTH_CODE_INSTALL= HEARTH_CODE_REPO="$REPO" HEARTH_CODE_BUILD_ONLY=1 "$bin/coding" || exit $?
  if hearth_link; then
    printf "installed ~/.local/bin/hearth (and coding, its old name): it runs GitHub's main, built again from %s's git when main's code changes\n" "$(tilde "$REPO")"
  else
    printf "installed ~/.local/bin/coding: it runs GitHub's main, built again from %s's git when main's code changes. Another program has the name hearth here (%s), so it was left alone: type coding\n" "$(tilde "$REPO")" "$(command -v hearth)"
  fi
  exit 0
}

# The app learns where the repo (and its DOCS folder) is, and where to leave
# the arguments for a restart. This script waits while it runs (it reads no
# keys), so the app has the terminal to itself.
if [ "${HEARTH_CODE_INSTALL:-0}" = 1 ]; then install_cli; fi
mkdir -p "$(dirname "$RESTART")"
private_home
if [ "${HEARTH_CODE_ON_OPEN:-0}" = 1 ]; then on_open; exit 0; fi
fetch_main
pull
on_open_hook
hearth_link
if [ "${HEARTH_CODE_BUILD_ONLY:-0}" = 1 ]; then rebuild; exit 0; fi
# A tab of an open window starts on the build there is (22 Dec 2026, the owner's pick "Skip it for tabs"): the window's own
# start asked GitHub and built, and every app asks again each 5 minutes, so without this a new tab was built first (about
# 3 s, and the door started again) whenever main had moved since. "Update available" says it; /update (code 75) builds it.
tab=0
[ -n "${HEARTH_CODE_WINDOW_CHILD:-}" ] && [ -x "$APP" ] && tab=1
while :; do
  [ "$tab" = 1 ] || rebuild
  tab=0
  window_shell
  rm -f "$RESTART"
  # HEARTH_CODE_BUILD: the clean copy of main the app was built from (its rules and packages are read from there);
  # HEARTH_CODE_BUILT_COMMIT: that commit (the "Update available" badge counts from it, update.mjs checkUpdate).
  HEARTH_CODE_LAUNCHER="$0" HEARTH_CODE_REPO="$REPO" HEARTH_CODE_BUILD="$SRC" HEARTH_CODE_BUILT_COMMIT="$(cat "$APP.commit" 2>/dev/null)" \
    HEARTH_CODE_RESTART_FILE="$RESTART" "$APP" "$@"
  code=$?
  # Only a plain file of yours that the app just wrote (not a link); each line
  # is one argument, never run as shell code.
  if [ "$code" = 75 ] && [ -f "$RESTART" ] && [ ! -L "$RESTART" ] && [ -O "$RESTART" ]; then
    set --
    while IFS= read -r a; do set -- "$@" "$a"; done < "$RESTART"
    rm -f "$RESTART"
    continue
  fi
  rm -f "$RESTART"
  exit "$code"
done
