from pathlib import Path
from base64 import b64encode
import re
root=Path(__file__).parent
def read(name):return (root/'src'/name).read_text(encoding='utf-8-sig')
def font(m):return 'url(data:font/woff2;base64,'+b64encode((root/'src/fonts'/m[1]).read_bytes()).decode()+')'
css=re.sub(r'url\(../web/fonts/([^.]+.woff2)\)',font,read('style.css'))
js='\n;\n'.join(read(f+'.js') for f in ['math','onnx_scorer','lens','download','game','card'])
js=js.replace('__CPU_GRAPH__',b64encode((root/'src/cpu.onnx.gz').read_bytes()).decode())
html=read('index.html').replace('<link rel="stylesheet" href="style.css">','<style>'+css+'</style>').replace('<script type="module" src="game.js"></script>','<script type="module">'+js+'</script>')
assert '../web' not in html and 'src="game.js"' not in html
(root/'index.html').write_text(html,encoding='utf8')
