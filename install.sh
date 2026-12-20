#!/bin/sh
# Installs hearth code on a Mac in one go:
#   curl -fsSL https://raw.githubusercontent.com/BuzzScud/hearth-code/main/install.sh | sh
# 1. checks the Mac (macOS, Apple Silicon, memory, Apple's command line tools)
# 2. installs Bun if it is missing (asks first)
# 3. gets the code into ~/hearth-code (or updates it when it is already there)
# 4. builds the app and puts the `hearth` command in ~/.local/bin
# 5. the model: asks where it runs. On this Mac: builds the model server and downloads the
#    models (`hearth setup`). Somewhere else (another machine, or an API): downloads nothing,
#    and asks for the address and key (`hearth connect`).
# Safe to run again: finished parts are skipped.
#   HEARTH_CODE_DIR=~/somewhere   where the code goes (default ~/hearth-code)
#   HEARTH_CODE_YES=1             answer yes to every question (no prompts; the model goes on this Mac)
#   --terminal-only           no models: only the terminal, to use a model somewhere else
#                             (curl ... | sh -s -- --terminal-only, or HEARTH_CODE_TERMINAL_ONLY=1)
# The whole script is one function, run on its last line: a download cut off part way (curl | sh) runs nothing.

usage() {
  cat <<'USAGE'
Installs hearth code on a Mac in one go:
  curl -fsSL https://raw.githubusercontent.com/BuzzScud/hearth-code/main/install.sh | sh
1. checks the Mac (macOS, Apple Silicon, memory, Apple's command line tools)
2. installs Bun if it is missing (asks first)
3. gets the code into ~/hearth-code (or updates it when it is already there)
4. builds the app and puts the `hearth` command in ~/.local/bin
5. the model: asks where it runs. On this Mac: builds the model server and downloads the
   models (`hearth setup`). Somewhere else (another machine, or an API): downloads nothing,
   and asks for the address and key (`hearth connect`).
Safe to run again: finished parts are skipped.
  HEARTH_CODE_DIR=~/somewhere   where the code goes (default ~/hearth-code)
  HEARTH_CODE_YES=1             answer yes to every question (no prompts; the model goes on this Mac)
  --terminal-only           no models: only the terminal, to use a model somewhere else
                            (curl ... | sh -s -- --terminal-only, or HEARTH_CODE_TERMINAL_ONLY=1)
USAGE
}

main() {
  set -e

  MODE=ask   # ask | local (models on this Mac) | remote (terminal only)
  [ "${HEARTH_CODE_TERMINAL_ONLY:-0}" = 1 ] && MODE=remote
  for arg in "$@"; do
    case "$arg" in
      --terminal-only) MODE=remote ;;
      -h|--help) usage; exit 0 ;;
      *) printf 'install.sh: I do not know "%s" (--terminal-only is the one option).\n' "$arg" >&2; exit 2 ;;
    esac
  done

  REPO_URL="${HEARTH_CODE_REPO_URL:-https://github.com/BuzzScud/hearth-code.git}"
  # Its copy of the code was ~/agentic-coder until 20 Dec 2026: a Mac that has it keeps using it.
  if [ -z "${HEARTH_CODE_DIR:-}" ] && [ ! -e "$HOME/hearth-code" ] && [ -d "$HOME/agentic-coder/.git" ]; then HEARTH_CODE_DIR="$HOME/agentic-coder"; fi
  DIR="${HEARTH_CODE_DIR:-${AGENTIC_DIR:-$HOME/hearth-code}}"
  BIN_DIR="$HOME/.local/bin"

  bold() { printf '\n\033[1m%s\033[0m\n' "$1"; }
  ok() { printf '  \033[32m✓\033[0m %s\n' "$1"; }
  warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }
  fail() { printf '\n\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }
  # Runs a step with its output in a log; shows the end of the log only if the step fails.
  LOG="${TMPDIR:-/tmp}/agentic-coder-install.$$.log"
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

  # ---- where the model runs ---------------------------------------------------------------------
  if [ "$MODE" = ask ]; then
    if [ "${HEARTH_CODE_YES:-0}" = 1 ]; then MODE=local
    elif (exec </dev/tty) 2>/dev/null; then
      bold "Where will the model run?"
      echo "  1) On this Mac: it downloads a model (about 8.2 GB) and runs it here. Nothing leaves the Mac."
      echo "  2) Somewhere else: another machine of yours, or an API. It installs the terminal only,"
      echo "     with no model download, and you give it the address (and key) in step 5."
      printf '  Choose 1 or 2 [1]: '
      read -r where </dev/tty || where=1
      case "$where" in 2*) MODE=remote ;; *) MODE=local ;; esac
    else
      MODE=later
    fi
  fi

  # ---- 1. the Mac -----------------------------------------------------------------------------
  bold "1/5  Checking this Mac"
  [ "$(uname -s)" = Darwin ] || fail "hearth code runs on macOS only."
  ok "macOS $(sw_vers -productVersion 2>/dev/null)"
  if [ "$(uname -m)" = arm64 ]; then ok "Apple Silicon"
  elif [ "$MODE" = remote ]; then ok "$(uname -m) (fine: the model runs somewhere else)"
  else warn "this is not an Apple Silicon Mac: the model will run very slowly, if at all"; fi
  mem_gb=$(( $(sysctl -n hw.memsize) / 1073741824 ))
  if [ "$MODE" = remote ]; then ok "${mem_gb} GB of memory (the model runs somewhere else: nothing to fit here)"
  elif [ "$mem_gb" -ge 16 ]; then ok "${mem_gb} GB of memory"
  else warn "${mem_gb} GB of memory: the model needs about 16 GB and may not start"; fi
  if xcode-select -p >/dev/null 2>&1; then ok "Apple's command line tools (git, compilers)"
  else
    xcode-select --install >/dev/null 2>&1 || true
    fail "Apple's command line tools are missing. A window to install them just opened: finish it, then run this installer again."
  fi

  # ---- 2. Bun ---------------------------------------------------------------------------------
  bold "2/5  Bun (runs and builds the app)"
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
  bold "3/5  Getting the code"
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
  bold "4/5  Building the app"
  cd "$DIR"
  quiet "$BUN" install
  ok "packages installed"
  # Updating itself from GitHub whenever a Terminal opens adds a few lines to ~/.zshrc: asked first (18 Nov 2026, the
  # audit), and passed on to the launcher (HEARTH_CODE_ON_OPEN_HOOK). A no is kept, so coding does not ask again; with no
  # terminal to ask on, nothing is added and the first coding in a Terminal asks.
  HOOK=off
  # Its folder was ~/.agentic-coder until 20 Dec 2026: moved to ~/.hearth-code once, the old name left as a link to it.
  if [ ! -e "$HOME/.hearth-code" ] && [ ! -L "$HOME/.hearth-code" ] && [ -d "$HOME/.agentic-coder" ] && [ ! -L "$HOME/.agentic-coder" ]; then
    mv "$HOME/.agentic-coder" "$HOME/.hearth-code" && ln -s .hearth-code "$HOME/.agentic-coder"
  fi
  if [ "${SHELL##*/}" = zsh ] && [ ! -e "$HOME/.hearth-code/on-open.hook" ]; then
    if [ "${HEARTH_CODE_YES:-0}" = 1 ]; then HOOK=on
    elif (exec </dev/tty) 2>/dev/null; then
      if ask "Update hearth code from GitHub whenever a Terminal opens? (adds a few lines to ~/.zshrc)"; then HOOK=on
      else mkdir -p "$HOME/.hearth-code" && echo "declined $(date)" > "$HOME/.hearth-code/on-open.hook"; fi
    fi
  fi
  quiet env HEARTH_CODE_ON_OPEN_HOOK="$HOOK" "$BUN" run install-cli
  ok "the hearth command is at $BIN_DIR/hearth, and coding still works (it rebuilds itself when the code changes)"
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

  # ---- 5. the model --------------------------------------------------------------------------------
  if [ "$MODE" = remote ]; then
    bold "5/5  The model: somewhere else (nothing is downloaded)"
    if (exec </dev/tty) 2>/dev/null; then
      echo "  Next: the address of the model, and its API key if it has one. They are checked first."
      if "$BIN_DIR/coding" connect </dev/tty; then MODEL_READY=1
      else warn "not saved: run  hearth connect  when you have the address (or /remote inside the app)"; fi
    else
      warn "no terminal to ask: run  hearth connect  (or /remote inside the app) to give it the address"
    fi
  else
    bold "5/5  The model"
    echo "  Next: build the model server (llama.cpp, about 3 minutes) and download the models,"
    echo "  about 8.2 GB: Qwen3.5 9B (6.9 GB, its speed-up helper built in) and two small models for"
    echo "  the memory and the code search. Everything runs on this Mac afterwards."
    free_gb=$(( $(df -k "$HOME" | awk 'NR==2 {print $4}') / 1048576 ))
    [ "$free_gb" -ge 12 ] || warn "only ${free_gb} GB free on this disk: about 12 GB is needed"
    if [ "$MODE" = local ] && ask "Build the model server and download the models now?"; then
      if ! command -v cmake >/dev/null 2>&1; then
        if command -v brew >/dev/null 2>&1 && ask "The build needs cmake. Install it with Homebrew?"; then
          brew install cmake
        else
          fail "The build needs cmake. Install it (brew install cmake), then run: hearth setup"
        fi
      fi
      "$BIN_DIR/coding" setup
      MODEL_READY=1
    else
      warn "skipped: run  hearth setup  when you are ready (needs cmake: brew install cmake), or  hearth connect  to use a model somewhere else"
    fi
  fi

  # ---- done -------------------------------------------------------------------------------------
  bold "Done."
  [ "${NEW_TERMINAL:-0}" = 1 ] && echo "  Open a new terminal window first (so it finds the hearth command)."
  [ "${MODEL_READY:-0}" = 1 ] || echo "  Run  hearth setup  to get a model here, or  hearth connect  to use one somewhere else."
  echo "  Then go to any project and start:"
  echo "    cd ~/your-project"
  echo "    coding"
}

main "$@"
