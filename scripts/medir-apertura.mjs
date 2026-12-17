// node scripts/medir-apertura.mjs ruta/al/registro.jsonl
// Informe local sin textos, argumentos de herramientas, rutas ni identificadores de sesión.
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { createHash } from 'node:crypto'

function medir(valor) {
  const json = JSON.stringify(valor)
  return { bytes: Buffer.byteLength(json), huella: createHash('sha256').update(json).digest('hex') }
}

export async function medirApertura(archivo) {
  const mensajes = new Map(), formas = new Map(), llamadas = new Set(), respuestas = new Set()
  const entorno = {}
  let primera, uso
  for await (const linea of createInterface({ input: createReadStream(archivo), crlfDelay: Infinity })) {
    if (!linea.trim()) continue
    const r = JSON.parse(linea)
    if (!primera) {
      if (r.shapeHash && r.shape) formas.set(r.shapeHash, r.shape)
      if (r.hash && r.message) mensajes.set(r.hash, r.message)
      const a = r.attachment
      if (a?.type === 'deferred_tools_delta') entorno.herramientasDiferidas = a.addedNames?.length
      if (a?.type === 'agent_listing_delta') entorno.agentes = a.addedTypes?.length
      if (a?.type === 'mcp_instructions_delta') entorno.servidores = a.addedNames?.length
      if (a?.type === 'skill_listing') entorno.habilidades = a.names?.length
      if (a?.type === 'instructions') entorno.instrucciones = a.files?.length
      if (r.type === 'api-request') primera = r
    }
    if (primera && r.type === 'assistant' && r.message?.id) {
      respuestas.add(r.message.id)
      uso ??= r.message.usage
      for (const b of r.message.content ?? []) if (b.type === 'tool_use' && b.id) llamadas.add(b.id)
    }
  }
  const forma = formas.get(primera?.shapeHash)
  const cola = primera?.tail?.map(h => mensajes.get(h))
  if (!forma || !cola?.length || cola.some(m => !m) || primera.keep || !uso) {
    throw new Error('Registro incompleto.')
  }
  const bloques = [medir(forma.system), medir(forma.tools), ...cola.flatMap(m => m.content.map(medir))]
  return {
    bytesJSON: medir(forma).bytes + cola.reduce((n, m) => n + medir(m).bytes, 0),
    sistema: medir(forma.system), herramientas: medir(forma.tools), cantidad: forma.tools.length, entorno,
    mensajes: cola.map(m => ({ rol: m.role, ...medir(m), bloques: m.content.map(medir) })),
    bloquesRepetidos: bloques.length - new Set(bloques.map(b => b.huella)).size,
    primeraRespuesta: { directa: uso.input_tokens, crearCache: uso.cache_creation_input_tokens, leerCache: uso.cache_read_input_tokens },
    respuestas: respuestas.size, llamadas: llamadas.size
  }
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await medirApertura(process.argv[2]), null, 2))
  } catch {
    console.error('Indica un registro JSONL local con la apertura completa de la sesión.')
    process.exitCode = 1
  }
}
