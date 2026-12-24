#!/bin/bash
set -e
cd -- "$(dirname -- "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is required for the local preview. You can also host the site folder with your existing GitHub Pages workflow."
  exit 1
fi
exec python3 site/preview.py
