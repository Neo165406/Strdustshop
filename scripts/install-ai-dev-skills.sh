#!/usr/bin/env bash
set -euo pipefail

# Run from the StrDustShop repository root.
# This installs developer-agent tooling only; it does not alter storefront dependencies.

command -v node >/dev/null 2>&1 || { echo "Node.js is required for the skills CLI and Impeccable."; exit 1; }
command -v npx >/dev/null 2>&1 || { echo "npm/npx is required."; exit 1; }

echo "Installing Ponytail agent skills..."
npx skills add DietrichGebert/ponytail

echo "Installing Hallmark design skill..."
npx skills add nutlope/hallmark

echo "Installing Impeccable design review tooling..."
npx impeccable install

echo "Installing Graphify (requires Python 3.11.5–3.14 and uv)..."
if ! command -v uv >/dev/null 2>&1; then
  echo "uv is not installed. Install uv, then rerun this script to install Graphify."
  exit 1
fi
uv tool install graphifyy
graphify install --project --platform codex

echo "Agent tooling installation completed."
echo "Review .agents/skills and git status before committing generated skill files."
