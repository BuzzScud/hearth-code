#!/bin/sh
# Installs hearth code on a Mac in one go:
#   curl -fsSL https://raw.githubusercontent.com/BuzzScud/hearth-code/main/install.sh | sh
# 1. checks the Mac (macOS, Apple's command line tools)
# 2. installs Bun if it is missing (asks first)
# 3. gets the code into ~/hearth-code (or updates it when it is already there)
# 4. builds the app and puts the `hearth` command in ~/.local/bin, then asks for your hearth API key
#    (`hearth connect`). The model runs on hearth: nothing is downloaded.
# Safe to run again: finished parts are skipped.
#   HEARTH_CODE_DIR=~/somewhere   where the code goes (default ~/hearth-code)
#   HEARTH_CODE_YES=1             answer yes to every question (no prompts)
# The whole script is one function, run on its last line: a download cut off part way (curl | sh) runs nothing.

usage() {
  cat <<'USAGE'
Installs hearth code on a Mac in one go:
  curl -fsSL https://raw.githubusercontent.com/BuzzScud/hearth-code/main/install.sh | sh
1. checks the Mac (macOS, Apple's command line tools)
2. installs Bun if it is missing (asks first)
3. gets the code into ~/hearth-code (or updates it when it is already there)
4. builds the app and puts the `hearth` command in ~/.local/bin, then asks for your hearth API key
Safe to run again: finished parts are skipped.
  HEARTH_CODE_DIR=~/somewhere   where the code goes (default ~/hearth-code)
  HEARTH_CODE_YES=1             answer yes to every question (no prompts)
USAGE
}

main() {
  set -e

  for arg in "$@"; do
    case "$arg" in
      -h|--help) usage; exit 0 ;;
      *) printf 'install.sh: I do not know "%s" (--help lists what it does).\n' "$arg" >&2; exit 2 ;;
    esac
  done

  REPO_URL="${HEARTH_CODE_REPO_URL:-https://github.com/BuzzScud/hearth-code.git}"
  DIR="${HEARTH_CODE_DIR:-$HOME/hearth-code}"
  BIN_DIR="$HOME/.local/bin"

  bold() { printf '\n\033[1m%s\033[0m\n' "$1"; }
  ok() { printf '  \033[32m✓\033[0m %s\n' "$1"; }
  warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }
  fail() { printf '\n\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }
  # Runs a step with its output in a log; shows the end of the log only if the step fails.
  LOG="${TMPDIR:-/tmp}/hearth-code-install.$$.log"
  quiet() { "$@" >"$LOG" 2>&1 || { tail -20 "$LOG" >&2; fail "that step failed (the full log: $LOG)"; }; }

  # The script arrives on stdin (curl | sh), so answers are read from the terminal.
  # With no terminal to ask, the answer is no, unless HEARTH_CODE_YES=1.
  ask() {
    [ "${HEARTH_CODE_YES:-0}" = 1 ] && return 0
    if ! (exec </dev/tty) 2>/dev/null; then warn "no terminal to ask \"$1\": skipped (HEARTH_CODE_YES=1 says yes)"; return 1; fi
    printf '  %s [Y/n] ' "$1"
    read -r answer </dev/tty || return 1
    case "$answer" in [nN]*) return 1 ;; *) return 0 ;; esac
  }

  printf '\033[1mhearth code installer\033[0m: a coding agent for your terminal.\n'

  # ---- 1. the Mac -----------------------------------------------------------------------------
  bold "1/4  Checking this Mac"
  [ "$(uname -s)" = Darwin ] || fail "hearth code runs on macOS only."
  ok "macOS $(sw_vers -productVersion 2>/dev/null)"
  ok "$(uname -m)"
  if xcode-select -p >/dev/null 2>&1; then ok "Apple's command line tools (git, compilers)"
  else
    xcode-select --install >/dev/null 2>&1 || true
    fail "Apple's command line tools are missing. A window to install them just opened: finish it, then run this installer again."
  fi

  # ---- 2. Bun ---------------------------------------------------------------------------------
  bold "2/4  Bun (runs and builds the app)"
  BUN="$(command -v bun 2>/dev/null || true)"
  [ -z "$BUN" ] && [ -x "$HOME/.bun/bin/bun" ] && BUN="$HOME/.bun/bin/bun"
  if [ -n "$BUN" ]; then ok "Bun $("$BUN" --version) is here"
  elif ask "Bun is not installed. Install it now (from bun.sh)?"; then
    curl -fsSL https://bun.sh/install | bash >/dev/null
    BUN="$HOME/.bun/bin/bun"
    [ -x "$BUN" ] || fail "Bun did not install. Install it by hand (https://bun.sh), then run this installer again."
    ok "Bun $("$BUN" --version) installed"
  else fail "hearth code needs Bun. Install it (https://bun.sh), then run this installer again."; fi

  # ---- 3. the code ----------------------------------------------------------------------------
  bold "3/4  Getting the code"
  if [ -d "$DIR/.git" ]; then
    if git -C "$DIR" pull --ff-only --quiet 2>/dev/null; then ok "updated $DIR"
    else warn "could not update $DIR (local changes?): using it as it is"; fi
  elif [ -e "$DIR" ]; then
    fail "$DIR already exists and is not hearth code. Move it, or pick another folder: HEARTH_CODE_DIR=~/somewhere"
  else
    quiet git clone "$REPO_URL" "$DIR"
    ok "downloaded to $DIR"
  fi

  # ---- 4. the app and the `hearth` command -----------------------------------------------------
  bold "4/4  Building the app"
  cd "$DIR"
  quiet "$BUN" install
  ok "packages installed"
  # Updating itself from GitHub whenever a Terminal opens adds a few lines to ~/.zshrc: asked first (18 Nov 2026, the
  # audit), and passed on to the launcher (HEARTH_CODE_ON_OPEN_HOOK). A no is kept, so it does not ask again; with no
  # terminal to ask on, nothing is added and the first hearth in a Terminal asks.
  HOOK=off
  if [ "${SHELL##*/}" = zsh ] && [ ! -e "$HOME/.hearth-code/on-open.hook" ]; then
    if [ "${HEARTH_CODE_YES:-0}" = 1 ]; then HOOK=on
    elif (exec </dev/tty) 2>/dev/null; then
      if ask "Update hearth code from GitHub whenever a Terminal opens? (adds a few lines to ~/.zshrc)"; then HOOK=on
      else mkdir -p "$HOME/.hearth-code" && echo "declined $(date)" > "$HOME/.hearth-code/on-open.hook"; fi
    fi
  fi
  quiet env HEARTH_CODE_ON_OPEN_HOOK="$HOOK" "$BUN" run install-cli
  ok "the hearth command is at $BIN_DIR/hearth (it rebuilds itself when the code changes)"
  case ":$PATH:" in
    *":$BIN_DIR:"*) ;;
    *)
      case "${SHELL##*/}" in bash) rc="$HOME/.bash_profile" ;; *) rc="$HOME/.zshrc" ;; esac
      if ! grep -qs '\.local/bin' "$rc"; then
        printf '\n# hearth code: the hearth command\nexport PATH="$HOME/.local/bin:$PATH"\n' >>"$rc"
        ok "added ~/.local/bin to your PATH in $rc"
      fi
      NEW_TERMINAL=1
      ;;
  esac

  # ---- your hearth key ------------------------------------------------------------------------------
  bold "Your hearth API key"
  if (exec </dev/tty) 2>/dev/null; then
    echo "  The model runs on hearth. Paste your API key (hc_..., from hearth's API page): it is checked, then kept in the Keychain."
    if "$BIN_DIR/hearth" connect </dev/tty; then MODEL_READY=1
    else warn "not saved: run  hearth connect  when you have it (or /remote inside the app)"; fi
  else
    warn "no terminal to ask: run  hearth connect  (or /remote inside the app) to give it your key"
  fi

  # ---- done -------------------------------------------------------------------------------------
  bold "Done."
  [ "${NEW_TERMINAL:-0}" = 1 ] && echo "  Open a new terminal window first (so it finds the hearth command)."
  [ "${MODEL_READY:-0}" = 1 ] || echo "  Run  hearth connect  to give it your hearth API key."
  echo "  Then go to any project and start:"
  echo "    cd ~/your-project"
  echo "    hearth"
  echo "  With Rust installed (rustup.rs), hearth opens in its own window and offers to add the hearth code app to Applications."
}

main "$@"
