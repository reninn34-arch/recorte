// Firma la receta de los agentes: lee recetas/agentes.json, la comprueba con las mismas reglas que la app y escribe
// recetas/agentes.json.firma. La clave privada (Ed25519, PEM) va en RECETAS_CLAVE (ruta) o como primer argumento.
// Subir los dos archivos a master es «publicar»: las apps los bajan solas, sin versión nueva.
// npm run recetas:firmar -- ruta/clave-privada-recetas.pem
import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { validarReceta, firmaValida } = await import('../src/main/recetas.ts')
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const clave = process.argv[2] || process.env.RECETAS_CLAVE
if (!clave) {
  console.error('Falta la clave privada: npm run recetas:firmar -- ruta/clave-privada-recetas.pem')
  process.exit(1)
}
const archivo = join(raiz, 'recetas', 'agentes.json')
const bytes = readFileSync(archivo)
const v = validarReceta(JSON.parse(bytes.toString('utf8')))
if (!v.ok) {
  console.error(`La receta no vale: ${v.motivo}`)
  process.exit(1)
}
const firma = sign(null, bytes, createPrivateKey(readFileSync(clave, 'utf8'))).toString('base64')
if (!firmaValida(bytes, firma)) {
  console.error('Esa clave no es la de Obsicut (la firma no sale válida con la clave pública de la app).')
  process.exit(1)
}
writeFileSync(`${archivo}.firma`, `${firma}\n`)
console.log(`Receta serie ${v.receta.serie} firmada. Sube recetas/agentes.json y recetas/agentes.json.firma a master.`)
