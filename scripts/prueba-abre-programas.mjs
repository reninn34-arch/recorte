// Lo que Recorte no deja hacer al agente porque abriría algo en la pantalla, y lo que sí debe seguir corriendo.
// npm run prueba:abre-programas
import assert from 'node:assert/strict'
import { abreAlgo, permisoQueAbre, sinAppAntigravity } from '../src/main/abreprogramas.ts'

const abren = [
  'start revision\\hoja.html',
  'Start-Process notas.md',
  'Invoke-Item .\\salida\\final.mp4',
  'ii .',
  'explorer salida',
  'antigravity .',
  'agy receta.json',
  'code receta.json',
  '& "C:\\Users\\a\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe"',
  'cmd /c start "" notas.txt',
  'powershell -Command "Start-Process notas.md"',
  'cd salida; .\\render.py',
  'kit\\kit.py armar receta.json',
  'receta.json',
  'python -c "import os; os.startfile(\'a.png\')"',
  'python -c "import webbrowser; webbrowser.open(\'http://x\')"'
]
for (const c of abren) assert.ok(abreAlgo(c, 'win32'), `debía rechazarse: ${c}`)

const corren = [
  'python kit/kit.py armar receta.json --todo',
  'python -m pip list',
  'ffmpeg -y -i entrada/a.mp4 -vf "scale=1080:-2;crop=1080:1920" salida/b.mp4',
  'ffmpeg -y -i a.mp4 `\n  salida.mp4',
  'Get-ChildItem -Force | Where-Object { $_.Name -match \'x.py\' }',
  'Get-Content receta.json',
  'Get-Content -Path "notas.md" | Select-String "start"',
  '& "C:\\ffmpeg\\bin\\ffprobe.exe" -v error salida/final.mp4',
  'Start-Process python -ArgumentList render.py -NoNewWindow -Wait',
  "@'\nimport json\ncode = 'x'\nstart = r'C:\\a.py'\nnotas.md\n'@ | python -",
  "python - <<'EOF'\nstart = 1\nreceta.json\nEOF",
  'node -e "const start = 1; console.log(start)"',
  'open("x.txt")'
]
for (const c of corren) assert.equal(abreAlgo(c, 'win32'), null, `no debía rechazarse: ${c}`)

assert.ok(abreAlgo('open salida/final.mp4', 'darwin'))
assert.equal(abreAlgo('./render.py', 'linux'), null)

assert.ok(permisoQueAbre({ toolCall: { rawInput: { CommandLine: 'start a.html' } } }, 'win32'))
assert.ok(permisoQueAbre({ toolCall: { title: 'open_browser_url' } }, 'win32'))
assert.equal(permisoQueAbre({ toolCall: { rawInput: { command: 'python a.py' } } }, 'win32'), null)
assert.equal(permisoQueAbre({ toolCall: { title: 'Editar receta.json' } }, 'win32'), null)

assert.equal(
  sinAppAntigravity('C:\\a;C:\\Users\\x\\AppData\\Local\\Programs\\Antigravity\\bin;C:\\recorte\\agentes\\antigravity', ';'),
  'C:\\a;C:\\recorte\\agentes\\antigravity'
)
console.log('Abrir programas: bien')
