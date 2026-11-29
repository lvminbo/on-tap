#!/bin/zsh
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")/Raycast"

if ! /usr/bin/open -g -b com.raycast.macos >/dev/null 2>&1; then
  printf '%s\n' '系统找不到 Raycast。请安装并启动 Raycast 后重新运行。' \
    '使用 Tinycast 时，在「设置 → 扩展 → Add from folder」选取解压后的 Tinycast 文件夹。' \
    'Raycast could not be opened. Install and launch Raycast, then retry.' \
    'For Tinycast, use Settings → Extensions → Add from folder and select the extracted Tinycast folder.' >&2
  exit 1
fi

runtime_dir=""
cleanup() {
  if [[ -n "$runtime_dir" ]]; then /bin/rm -rf -- "$runtime_dir"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if ! command -v node >/dev/null ||
   ! node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 14) ? 0 : 1)' ||
   ! (command -v npm >/dev/null || command -v pnpm >/dev/null); then
  runtime="node-v24.22.3-darwin-arm64"
  checksum="1d64136c8a43d648d1b3bad10797a4c995b1ca032d2bde8799de43b37f058fe5"
  runtime_dir="$(mktemp -d "${TMPDIR:-/tmp}/on-tap-node.XXXXXX")"
  archive="$runtime_dir/$runtime.tar.xz"
  printf '%s\n' '正在下载本次安装所需的官方 Node.js…' 'Downloading Node.js for this installation…'
  if ! /usr/bin/curl --fail --show-error --location --progress-bar --retry 2 --connect-timeout 10 --max-time 300 \
    --proto '=https' --proto-redir '=https' --output "$archive" "https://nodejs.org/dist/v24.22.3/$runtime.tar.xz"; then
    printf '%s\n' 'Node.js 下载失败。请检查网络后重试，或先从 https://nodejs.org/ 安装 Node.js。' \
      'Could not download Node.js. Check your connection or install it from https://nodejs.org/ and retry.' >&2
    exit 1
  fi
  if ! printf '%s  %s\n' "$checksum" "$archive" | /usr/bin/shasum -a 256 --check --status; then
    printf '%s\n' 'Node.js 下载文件校验失败，请重新运行安装器。' 'Node.js checksum verification failed. Rerun the installer.' >&2
    exit 1
  fi
  /usr/bin/tar -xf "$archive" -C "$runtime_dir"
  export PATH="$runtime_dir/$runtime/bin:$PATH"
fi

if [[ -z "$runtime_dir" ]] && command -v pnpm >/dev/null && pnpm install --frozen-lockfile --ignore-scripts; then
  pnpm run dev
elif command -v npm >/dev/null; then
  npm install --ignore-scripts --no-audit --no-fund
  npm run dev
else
  printf '%s\n' '请安装 npm 或 pnpm 11 后重新运行。' 'Install npm or pnpm 11 and run this installer again.' >&2
  exit 1
fi
