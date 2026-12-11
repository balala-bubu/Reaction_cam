# 打包擴充：python3 scripts/package.py → out/reaction-cam-extension.zip
# 內容 = reaction-cam/（dist 的內容）＋ 使用說明.md（README）。
# 一定要用 Python zipfile：中文檔名才會有 UTF-8 標記，Mac／Windows 解壓才不會亂碼。
import os, sys, zipfile

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
dist = os.path.join(root, 'dist')
out_dir = os.path.join(root, 'out')
os.makedirs(out_dir, exist_ok=True)
out = os.path.join(out_dir, 'reaction-cam-extension.zip')

if not os.path.isdir(dist):
    sys.exit('找不到 dist/，請先跑 node scripts/build.mjs')

with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for base, _, files in os.walk(dist):
        for f in sorted(files):
            full = os.path.join(base, f)
            z.write(full, os.path.join('reaction-cam', os.path.relpath(full, dist)))
    z.write(os.path.join(root, 'README.md'), '使用說明.md')

print('打包完成 →', out)
