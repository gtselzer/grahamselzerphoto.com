#!/bin/bash
# Double-click this file to open the photo & gallery editor in your browser.
cd "$(dirname "$0")" || exit 1
for PY in /Library/Frameworks/Python.framework/Versions/Current/bin/python3 /opt/homebrew/bin/python3 /usr/local/bin/python3 "$(command -v python3)" /usr/bin/python3; do
  if [ -n "$PY" ] && [ -x "$PY" ] && "$PY" -c "import sys; sys.exit(sys.version_info < (3, 7))" 2>/dev/null; then
    exec "$PY" editor/editor.py
  fi
done
echo "Python 3 is needed to run the editor. Install it from https://www.python.org/downloads/ and try again."
read -r -p "Press Return to close."
