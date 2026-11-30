#!/usr/bin/env bash
set -u

cd "$(dirname "$0")" || exit 1

PORT="${PORT:-8000}"

pause_on_error() {
    echo
    echo "ERROR: $1"
    echo
    read -r -p "Press Enter to close this window..."
}

if [ ! -f "local_server.py" ]; then
    pause_on_error "Server script not found (local_server.py is missing)."
    exit 1
fi

if [ ! -f "prebuilt/index.html" ] && [ ! -f "dist/index.html" ] && [ ! -f "src/main.tsx" ]; then
    pause_on_error "Application files are missing (neither prebuilt/index.html nor src/main.tsx found)."
    exit 1
fi

PYTHON_CMD=""
if command -v python3 >/dev/null 2>&1; then
    PYTHON_CMD="python3"
elif command -v python >/dev/null 2>&1; then
    if python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 8) else 1)" >/dev/null 2>&1; then
        PYTHON_CMD="python"
    fi
fi

if [ -z "$PYTHON_CMD" ]; then
    pause_on_error "Python 3.8+ is required to run Neon Atelier PRO."
    exit 1
fi

if ! "$PYTHON_CMD" -u local_server.py --port "$PORT"; then
    pause_on_error "Neon Atelier PRO failed to start or stopped unexpectedly."
    exit 1
fi