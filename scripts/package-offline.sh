#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
root="$PWD"
test -s dist/index.html
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT HUP INT TERM
bundle="zhiwei-offline-preview"
mkdir -p "$stage/$bundle/docs" releases
cp dist/index.html "$stage/$bundle/index.html"
cp THIRD_PARTY_NOTICES.txt "$stage/$bundle/"
sed 's/`dist\/index.html`/`index.html`/g; s/项目根目录的 `index.html` 是 Vite 的开发入口，不是离线成品。/本离线包不包含开发依赖。/' README.md > "$stage/$bundle/README.md"
cp docs/NB-交互对照.md docs/离线使用.md docs/*清单.csv "$stage/$bundle/docs/"
cat > "$stage/$bundle/打开方式.txt" <<'TXT'
知微化学 · 离线实验台

解压整个文件夹，在新版 Chrome 打开同目录的 index.html。
不需要安装依赖或注册账号。使用主菜单进入预制实验或授课演示。
换设备前，请在保存实验中导出 JSON，避免丢失本机记录。
操作说明与存档方式见 docs/离线使用.md。
TXT
(cd "$stage" && zip -q -r "$bundle.zip" "$bundle")
mv "$stage/$bundle.zip" "releases/$bundle.zip"
(cd "$root/releases" && sha256sum "$bundle.zip" > "$bundle.sha256")
printf '离线包：%s/releases/%s.zip\n' "$root" "$bundle"
