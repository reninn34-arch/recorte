// Escribe python/kit/EDITOR.md: el manual de las operaciones del editor (el mismo de `ayuda_operaciones`, por temas)
// para que el equipo de agentes (director y especialistas) conozca TODO lo que sabe el editor de Recorte y lo use desde
// la receta con la clave `editor`. Sale de src/shared/manualops.ts: si cambia el manual, se vuelve a generar
// (node --experimental-strip-types --no-warnings --import ./scripts/ts-sin-extension.mjs scripts/generar-manual-editor.mjs)
// y la prueba `prueba:equipo` avisa si el archivo quedó viejo. `--comprobar` solo compara.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { TEMAS_OPS, textoTema } from '../src/shared/manualops.ts'

const destino = resolve(import.meta.dirname, '..', 'python', 'kit', 'EDITOR.md')

export function manualEditor() {
  const partes = [
    '# Todo lo que sabe el editor de Recorte (la clave `editor` de la receta)',
    '',
    'GENERADO desde el manual del editor (src/shared/manualops.ts): no lo edites a mano.',
    '',
    'El editor de Recorte sabe mucho más que las piezas de la receta: claves de posición, tamaño, giro y opacidad con curva',
    '(también en textos y capas), animaciones de entrada y de salida de los textos (de borroso a nítido, palabra a palabra,',
    'las letras que se juntan…), zoom y cámara por clip, rampas de velocidad, color, transiciones, filtros, capas de ajuste,',
    'chroma, marcadores y más. TÚ también puedes usarlo todo desde la receta: añade la clave `editor`, una lista de',
    'operaciones del editor, y `kit.py armar` las aplica sobre lo armado antes de exportar. Lo que ves es lo que el usuario',
    'abre y retoca en el editor.',
    '',
    '```json',
    '"editor": [',
    '  {"op": "clave_texto", "texto_n": 2, "parametro": "tamano", "en": 0, "valor": 1.0},',
    '  {"op": "clave_texto", "texto_n": 2, "parametro": "tamano", "en": 1.2, "valor": 1.5, "curva": "frena"},',
    '  {"op": "cambiar_texto", "texto_n": 1, "animacion": "desenfoque"},',
    '  {"op": "clave", "clip": 3, "parametro": "zoom", "en": 0, "valor": 1.0},',
    '  {"op": "clave", "clip": 3, "parametro": "zoom", "en": 0.5, "valor": 1.3}',
    ']',
    '```',
    '',
    '## Cómo se usa',
    '1. Arma la receta con `python kit/kit.py armar receta.json` (o con `--prueba`). Deja `revision/inventario.txt`: la lista de',
    '   lo armado con su NÚMERO (clips en la pista de video, textos, capas «Encima», sonidos). Esos números son los `clip`,',
    '   `texto_n`, `capa_n` y `sonido_n` de las operaciones. Cambian si cambias el orden de la receta: vuelve a leer el inventario.',
    '2. Escribe las operaciones en `"editor"` y vuelve a armar. Se aplican en orden, siempre sobre lo recién armado (nunca se',
    '   acumulan de un armado al otro). La salida trae `editor`: cuántas se aplicaron y las que el editor no pudo (con el motivo).',
    '3. Los tiempos de `clave*` van en segundos desde que empieza ese clip, texto o capa; los de `anadir_*` y `dividir`, en la',
    '   timeline. Para la forma exacta de cada operación y sus límites, abajo está el manual completo.',
    '4. Lo que ya hace la receta (`camara`, `encuadre`, `rotulo`, `titulo`, `capas`…) sigue valiendo: usa `editor` para lo que',
    '   la receta no dice (una curva de zoom con golpe, un texto que crece con la cámara, una entrada borrosa a nítida).',
    '5. Nada de esto sustituye al usuario: todo queda editable en el editor.',
    ''
  ]
  for (const t of TEMAS_OPS) {
    partes.push(`## ${t.titulo}`, '', textoTema(t.id) ?? '', '')
  }
  return partes.join('\n')
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const nuevo = manualEditor()
  if (process.argv.includes('--comprobar')) {
    let actual = ''
    try {
      actual = readFileSync(destino, 'utf8')
    } catch {
      /* no existe */
    }
    if (actual !== nuevo) {
      console.error('python/kit/EDITOR.md está viejo: corre scripts/generar-manual-editor.mjs')
      process.exit(1)
    }
    console.log('EDITOR.md al día')
  } else {
    writeFileSync(destino, nuevo, 'utf8')
    console.log(`escrito ${destino} (${nuevo.length} caracteres)`)
  }
}
