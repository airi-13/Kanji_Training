"""アプリをネット接続不要のHTML一つにまとめる。Python 3標準ライブラリのみ。"""
from pathlib import Path
from base64 import b64encode
import re
import sys

root = Path(__file__).resolve().parent.parent
target = Path(sys.argv[1]) if len(sys.argv)>1 else root / 'dist' / 'Kanji_Training.html'
target.parent.mkdir(parents=True, exist_ok=True)

def read(name):
    return (root / name).read_text(encoding='utf-8')

html = read('index.html')
html = re.sub(r'<a id="teacherLink".*?</a>', '<span id="teacherLink"></span>', html)
icon = b64encode((root/'icon.svg').read_bytes()).decode()
html = html.replace('href="icon.svg"', 'href="data:image/svg+xml;base64,' + icon + '"')
html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>\n' + read('styles.css') + '\n</style>')
scripts = re.findall(r'<script defer src="(.*?)"></script>', html)
if scripts != ['lessons.js','catalog.js','practice.js','cloud.js','curriculum/checks.js','mastery-core.js','stroke-order.js','mastery.js','app.js']:
    raise ValueError('index.htmlのスクリプト構成を確認してください。')
html = re.sub(r' *<script defer src=".*?"></script>\n', '', html)
scripts.insert(0,"curriculum/strokes.js")
# DOM生成後、外部ファイルと同じ順序で実行する。
body = ''.join('<script>\n' + re.sub(r"const classroomEndpoint = '[^']*';", "const classroomEndpoint = '';", read(name)) + '\n</script>\n' for name in scripts)
target.write_text(html.replace('</body>', body+'</body>'), encoding='utf-8')
print(target)
