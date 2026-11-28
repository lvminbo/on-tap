#!/bin/zsh
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")/Raycast"
if ! command -v node >/dev/null || ! node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 14) ? 0 : 1)'; then
  printf '%s\n' '请先安装 Node.js 22.14 或更新版本。' 'Install Node.js 22.14 or later and run this installer again.'
  exit 1
fi
if command -v pnpm >/dev/null && pnpm install --frozen-lockfile --ignore-scripts; then
  exec pnpm run dev
elif command -v npm >/dev/null; then
  npm install --ignore-scripts --no-audit --no-fund
  exec npm run dev
fi
printf '%s\n' '请安装 npm 或 pnpm 11 后重新运行。' 'Install npm or pnpm 11 and run this installer again.'
exit 1
