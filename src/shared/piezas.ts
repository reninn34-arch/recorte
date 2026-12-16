/**
 * Las piezas animadas: diseño en movimiento (HyperFrames) que entra al editor como capa. La ficha dice qué se puede
 * cambiar; los valores «marca» y «marca2» toman los colores de la marca del proyecto y una imagen «marca», su logo.
 */

export type TipoValorPieza = 'texto' | 'color' | 'imagen' | 'numero' | 'si' | 'opcion'

export interface VariablePieza {
  id: string
  tipo: TipoValorPieza
  nombre: string
  /** Lo que trae si no se cambia. En colores, «marca» o «marca2»; en imágenes, «marca» (el logo) o vacío. */
  defecto: string | number | boolean
  /** Solo en «opcion»: las que se pueden elegir. */
  opciones?: { valor: string; nombre: string }[]
}

export interface PiezaAnimada {
  id: string
  nombre: string
  /** Para qué sirve, en una frase. */
  para: string
  categoria: string
  duracion: { defecto: number; min: number; max: number }
  /** Dónde va como capa (fracción del cuadro): la mayoría ocupa todo el cuadro. */
  capa: { x: number; y: number; ancho: number }
  vars: VariablePieza[]
  /** Ruta de un video de muestra (para verla antes de ponerla). */
  muestra?: string
  /** La creó el usuario con su agente (está en «Mis animaciones»). */
  propia?: boolean
  /** Lo que se le pidió al agente (para pedirle cambios después). */
  pedido?: string
  /** Es un estilo de subtítulos: dibuja las frases de `v.frases` (las de los textos de subtítulo) en toda la capa. */
  subtitulos?: boolean
}

export type ValoresPieza = Record<string, string | number | boolean>

/**
 * Los valores de una pieza con lo que trae de su ficha en lo que no se dio (colores, números, sí/no y opciones; los
 * textos e imágenes no): así el editor copia a las frases el mismo estilo que usa el render.
 */
export function valoresConDefectos(pieza: PiezaAnimada, valores: ValoresPieza = {}): ValoresPieza {
  const r: ValoresPieza = {}
  for (const x of pieza.vars) if (x.tipo !== 'texto' && x.tipo !== 'imagen' && x.defecto !== undefined && x.defecto !== '') r[x.id] = x.defecto
  return { ...r, ...valores }
}

/** Los valores con los de la marca resueltos (los colores «marca»/«marca2» y el logo). */
export function valoresConMarca(pieza: PiezaAnimada, valores: ValoresPieza, marca: { primary: string; secondary: string; logo?: string }): ValoresPieza {
  const salida: ValoresPieza = {}
  for (const x of pieza.vars) {
    let v = valores[x.id] ?? x.defecto
    if (x.tipo === 'color') v = v === 'marca' ? marca.primary : v === 'marca2' ? marca.secondary : v
    if (x.tipo === 'imagen' && v === 'marca') v = marca.logo ?? ''
    if (x.tipo === 'si') v = v === true || v === 'true'
    if (x.tipo === 'numero') v = Number(v) || 0
    salida[x.id] = v
  }
  return salida
}

const TIPOS = ['texto', 'color', 'imagen', 'numero', 'si', 'opcion']

/**
 * Las variables de la ficha, revisadas antes de guardar nada: una mal hecha dejaría una pieza que rompe la lista entera.
 * Una de imagen solo puede valer «marca» (el logo) o nada: nunca una ruta del equipo (el valor pasaría a copiarse a la composición).
 */
export function validarVariables(crudas: unknown): Record<string, unknown>[] {
  if (crudas === undefined) return []
  if (!Array.isArray(crudas)) throw new Error('«vars» tiene que ser una lista de variables.')
  if (crudas.length > 20) throw new Error('Demasiadas variables (máximo 20).')
  const vistos = new Set<string>()
  return crudas.map((x, i) => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error(`La variable ${i + 1} de «vars» no es un objeto.`)
    const v = x as Record<string, unknown>
    if (typeof v.id !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(v.id)) throw new Error(`La variable ${i + 1} necesita un «id» de letras y números (sin espacios ni símbolos).`)
    if (vistos.has(v.id)) throw new Error(`La variable «${v.id}» está repetida.`)
    vistos.add(v.id)
    if (typeof v.tipo !== 'string' || !TIPOS.includes(v.tipo)) throw new Error(`La variable «${v.id}» tiene un «tipo» que no existe (${TIPOS.join(', ')}).`)
    const nombre = typeof v.nombre === 'string' && v.nombre.trim() ? v.nombre.trim().slice(0, 60) : v.id
    const d = v.defecto
    let defecto: string | number | boolean
    if (v.tipo === 'imagen') {
      if (d !== undefined && d !== '' && d !== 'marca') throw new Error(`La variable de imagen «${v.id}» solo puede valer «marca» (el logo) o vacío.`)
      defecto = d === 'marca' ? 'marca' : ''
    } else if (v.tipo === 'numero') {
      defecto = typeof d === 'number' && Number.isFinite(d) ? d : 0
    } else if (v.tipo === 'si') {
      defecto = d === true || d === 'true'
    } else {
      defecto = typeof d === 'string' ? d.slice(0, 500) : v.tipo === 'color' ? '#ffffff' : ''
    }
    const salida: Record<string, unknown> = { id: v.id, tipo: v.tipo, nombre, defecto }
    if (v.tipo === 'opcion') {
      const ops = Array.isArray(v.opciones) ? v.opciones : []
      const vistas = new Set<string>()
      const lista = ops.slice(0, 20).map((o, k) => {
        const valor = o && typeof o === 'object' ? (o as { valor?: unknown }).valor : undefined
        // El valor identifica la opción: no se corta (dos que compartieran el principio serían la misma); se rechaza si es largo o repetido.
        if (typeof valor !== 'string' || !valor || valor.length > 80) throw new Error(`La opción ${k + 1} de «${v.id}» necesita un «valor» de texto de hasta 80 caracteres.`)
        if (vistas.has(valor)) throw new Error(`La opción «${valor}» de «${v.id}» está repetida.`)
        vistas.add(valor)
        const nombreOpcion = (o as { nombre?: unknown }).nombre
        return { valor, nombre: typeof nombreOpcion === 'string' && nombreOpcion.trim() ? nombreOpcion.slice(0, 80) : valor }
      })
      if (!lista.length) throw new Error(`La variable «${v.id}» es de opciones y no trae ninguna.`)
      salida.opciones = lista
      // El valor por defecto tiene que ser una de las opciones.
      if (!vistas.has(String(salida.defecto))) salida.defecto = lista[0].valor
    }
    return salida
  })
}

/** El primer texto visible del html que no es una variable (`data-var-text`), o null. Ignora estilos y scripts. */
export function textoFijoVisible(html: string): string | null {
  const sinCodigo = html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  for (const m of sinCodigo.matchAll(/<([a-z][a-z0-9]*)([^>]*)>([^<]+)(?=<)/gi)) {
    const texto = m[3].replace(/&[a-z#0-9]+;/gi, ' ').trim()
    if (/\p{L}{2}/u.test(texto) && !/data-var-text\s*=/.test(m[2])) return texto.slice(0, 40)
  }
  return null
}
