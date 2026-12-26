#!/bin/zsh
# Double-click to play. Starts the camera brain on this computer and opens the game in Chrome.
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
PORT=8791; URL=http://127.0.0.1:$PORT/
echo "Starting WHOOSH!..."
open_game() { open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL"; }
health=$(curl -s -m 2 "${URL}health")
if [[ "$health" == *'"version": 2'* ]]; then echo "Already running. Opening it."; open_game; exit 0; fi
if [[ "$health" == *'"conf": 0.45'* ]]; then   # an older version of this game is still running
  echo "Updating the game..."; pid=$(lsof -tnP -iTCP:$PORT -sTCP:LISTEN)
  [[ "$(ps -o command= -p "$pid")" == *server.py* ]] && kill "$pid" && sleep 2
fi
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Another program is using port $PORT:"; lsof -nP -iTCP:$PORT -sTCP:LISTEN
  read -r "?Close it, then open this again. Press Return to finish"; exit 1
fi
if [[ ! -f .venv/.ready ]] || ! .venv/bin/python -c "import importlib.util as u, sys; sys.exit(not u.find_spec('trackers'))" 2>/dev/null; then
  echo "First run here: setting up (needs internet once, a few minutes)..."
  uv sync --frozen && touch .venv/.ready || { echo "Setup failed. Install uv from https://docs.astral.sh/uv/ and try again."; read -r "?Press Return to close"; exit 1; }
fi
( for i in {1..120}; do curl -s -m 1 "${URL}health" >/dev/null && { open_game; break; }; sleep 0.5; done ) &
caffeinate -di .venv/bin/python server.py || read -r "?The game stopped. Press Return to close"
