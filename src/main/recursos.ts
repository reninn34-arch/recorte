import { app } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join, relative } from 'node:path'
import { elementosDeGrafico } from '../shared/grafico'
import { estiloEnCapas, insertarPiezas, estilosCapaIncluidos, type CatalogoRecursos, type EstiloCapaGuardado, type FichaRecurso, type Piezas } from '../shared/recursos'
import { duracionTimeline, plantillaDeCapa, type CapaTL, EFECTOS_TEXTO, ponerPlantillaTexto, esDebajo, esIdLetra, movimientoDeTexto, normalizarLetras, pintaDeTexto, type Timeline } from '../shared/timeline'
import type { MedioProyecto, Project } from '../shared/types'
import { agregarABiblioteca, letraDeBibliotecaParaProyecto } from './bibliotecaletras'
import { guardar } from './disco'
import { compararEdicion, perfilEdicion, type PerfilEdicion } from './analizarvideo'
import { buscarEstiloTexto, guardarEstiloAutomatico, leerEstilosTexto } from './estilostexto'

interface Entrada extends FichaRecurso {
  piezas: Piezas
  medios: MedioProyecto[]
}
interface Aparicion { id: string; inicio: number; duracion: number; capa?: CapaTL }
interface Referencia {
  titulo?: string
  subtitulo?: string
  secuencia?: { titulo: string[]; subtitulo: string[] }
  objetos: string[]
  apariciones?: Aparicion[]
  perfil?: PerfilEdicion
}
interface Indice { referencias?: Record<string, Referencia>; estilos: EstiloCapaGuardado[]; recursos: Entrada[] }
const raiz = () => join(app.getPath('userData'), 'biblioteca-visual')
const indice = () => join(raiz(), 'indice.json')
const bandas: FichaRecurso = { id: 'bandas-cine', nombre: 'Bandas de cine', tipo: 'bandas', duracion: 3, capas: 2, textos: 0 }

function leer(): Indice {
  if (!existsSync(indice())) return { estilos: [], recursos: [] }
  return JSON.parse(readFileSync(indice(), 'utf8'))
}
function escribir(datos: Indice) {
  mkdirSync(raiz(), { recursive: true })
  guardar(indice(), JSON.stringify(datos))
}
export function catalogo(d = leer()): CatalogoRecursos {
  return { estilos: d.estilos, recursos: [bandas, ...d.recursos.map(({ piezas, medios, ...ficha }) => ficha)] }
}
export function guardarCapa(estilo: EstiloCapaGuardado) {
  const nombre = estilo.nombre.trim().slice(0, 48)
  const d = leer()
  if (!nombre || !Number.isFinite(estilo.plantilla?.duracion) || estilo.plantilla.duracion <= 0) throw new Error('Estilo de capa inválido.')
  if ([...estilosCapaIncluidos, ...d.estilos].some(e => e.nombre.toLowerCase() === nombre.toLowerCase())) throw new Error('Ese nombre ya existe.')
  d.estilos.unshift({ nombre, plantilla: estilo.plantilla })
  escribir(d)
}
export function quitarRecurso(id: string, estilo = false) {
  const d = leer()
  if (estilo) d.estilos = d.estilos.filter(e => e.nombre !== id)
  else {
    d.recursos = d.recursos.filter(e => e.id !== id)
    for (const ref of Object.values(d.referencias ?? {})) {
      ref.objetos = ref.objetos.filter(x => x !== id)
      ref.apariciones = ref.apariciones?.filter(x => x.id !== id)
    }
  }
  escribir(d)
}

function fuentes(piezas: Piezas, cambiar: (id: string) => string) {
  for (const c of piezas.capas) {
    c.fuente = cambiar(c.fuente)
    if (c.animada) c.animada.base = cambiar(c.animada.base)
    if (c.grafico) for (const e of elementosDeGrafico(c.grafico)) {
      if (e.tipo === 'imagen' && e.medio !== 'logo') e.medio = cambiar(e.medio)
    }
  }
}

function copiarMedio(m: MedioProyecto, destino: string) {
  if (!/^r-(?:[a-f0-9]{24}|bandas-cine)$/.test(m.id)) throw new Error('Identificador de medio inválido.')
  const ext = extname(m.ruta).toLowerCase()
  if (!/^\.(webm|mp4|mov|m4v|png|jpe?g|gif|webp|avif)$/.test(ext)) throw new Error('Formato de recurso no compatible.')
  const archivo = join(destino, m.id + ext)
  if (!existsSync(archivo)) copyFileSync(m.ruta, archivo)
  return { ...m, ruta: archivo }
}

export function guardarPiezas(nombre: string, seleccion: Piezas, medios: MedioProyecto[], carpeta: string, auto: boolean | 'composicion' = false, etiquetas?: string[]) {
  const piezas = structuredClone(seleccion)
  const elementos = [...piezas.textos, ...piezas.capas]
  if (!nombre.trim() || !elementos.length) throw new Error('Selecciona textos o capas y escribe un nombre.')
  if (piezas.capas.some(c => esDebajo(c) || c.sigue || c.esquinas || c.persona || c.roto || c.cielo || c.borrado))
    throw new Error('Selecciona capas superiores independientes del seguimiento o recorte de una toma.')
  const origen = Math.min(...elementos.map(x => x.inicio))
  for (const x of elementos) {
    x.inicio -= origen
    delete x.bloqueado
    delete x.oculto
  }
  const duracion = Math.max(...elementos.map(x => x.inicio + x.duracion))
  if (!Number.isFinite(duracion) || duracion <= 0) throw new Error('Duración inválida.')
  const letras = normalizarLetras(piezas.letras)
  const ids = new Set(piezas.textos.map(t => t.fuente).filter(esIdLetra))
  for (const c of piezas.capas) if (c.grafico) for (const e of elementosDeGrafico(c.grafico)) {
    if (e.tipo === 'texto' && esIdLetra(e.fuente)) ids.add(e.fuente)
  }
  piezas.letras = letras.filter(l => ids.has(l.id))
  for (const l of piezas.letras) {
    if (agregarABiblioteca(join(carpeta, l.archivo), 400, 'Mi equipo')?.id !== l.id) throw new Error('No se pudo conservar la fuente.')
  }
  const carpetaMedios = join(raiz(), 'medios')
  mkdirSync(carpetaMedios, { recursive: true })
  const copias = new Map<string, MedioProyecto>()
  fuentes(piezas, id => {
    const anterior = copias.get(id)
    if (anterior) return anterior.id
    const m = medios.find(m => m.id === id)
    if (!m || statSync(m.ruta).size > 80 * 1024 * 1024) throw new Error('Falta un medio o supera los 80 MB por archivo.')
    const huella = createHash('sha256').update(readFileSync(m.ruta)).digest('hex')
    const { proxy, miniatura, ...datos } = m
    const copia = copiarMedio({ ...datos, id: 'r-' + huella.slice(0, 24) }, carpetaMedios)
    copias.set(id, copia)
    return copia.id
  })
  const d = leer()
  const tipo = piezas.capas.length === 1 && !piezas.textos.length ? 'objeto' : 'composicion'
  const tags = Array.isArray(etiquetas) ? [...new Set(etiquetas.filter(x => typeof x === 'string').map(x => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 12) : []
  // Un render repetido crea ids nuevos para los mismos elementos. Compara el contenido.
  const id = auto === 'composicion'
    ? 'comp-' + createHash('sha256').update(JSON.stringify([nombre, piezas], (k, v) => k === 'id' || k === 'grupo' ? undefined : v)).digest('hex').slice(0, 24)
    : auto ? piezas.capas[0].fuente : randomUUID()
  if (d.recursos.some(e => e.id === id)) return id
  d.recursos.unshift({ id, ...(tags.length ? { etiquetas: tags } : {}), nombre: nombre.trim().slice(0, 64), tipo, duracion, textos: piezas.textos.length, capas: piezas.capas.length, piezas, medios: [...copias.values()] })
  escribir(d)
  return id
}

type Marco = { source: Pick<Project['source'], 'width' | 'height'>; medios?: MedioProyecto[] }
function bandasCine(p: Marco, duracion: number, destino: string): Entrada {
  if (!Number.isFinite(duracion) || duracion < 0.4) throw new Error('Selecciona al menos 0,4 segundos para las bandas.')
  const ruta = join(destino, 'r-bandas-cine.png')
  if (!existsSync(ruta)) writeFileSync(ruta, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAQAAAABACAIAAAB6Pz7pAAAACXBIWXMAAAABAAAAAQBPJcTWAAAAxElEQVR4nO3TMQ0AMAzAsE4af8yF0SM2gjx5A2H/OgAuGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAU7YloAD+66liRwAAAABJRU5ErkJggg==', 'base64'))
  const medio: MedioProyecto = { id: 'r-bandas-cine', tipo: 'imagen', nombre: 'Banda de cine', ruta, ancho: 256, alto: 64, duracion: 0, conAudio: false }
  const mitad = Math.min(0.48, p.source.width / p.source.height / 8)
  const tiempo = Math.min(0.45, duracion / 3)
  const capas = [0, 1].map(lado => {
    const fuera = lado === 0 ? -mitad - 0.005 : 1 + mitad + 0.005
    const dentro = lado === 0 ? 0.11 - mitad : 0.89 + mitad
    return { id: 'banda-' + lado, fuente: medio.id, pista: lado + 1, x: 0.5, y: lado, ancho: 1, inicio: 0, duracion,
      claves: { y: [{ f: 0, v: fuera }, { f: tiempo, v: dentro }, { f: duracion - tiempo, v: dentro }, { f: duracion, v: fuera }] } }
  })
  return { ...bandas, duracion, piezas: { capas, textos: [] }, medios: [medio] }
}

export function prepararRecurso(p: Marco, carpeta: string, id: string, duracion?: number, guardada?: Entrada, rotulos?: string[]) {
  const destino = join(carpeta, 'medios')
  mkdirSync(destino, { recursive: true })
  const entrada = id === bandas.id ? bandasCine(p, duracion ?? 3, destino) : guardada ?? leer().recursos.find(x => x.id === id)
  if (!entrada) throw new Error('El recurso ya no existe.')
  const piezas = structuredClone(entrada.piezas)
  if (rotulos !== undefined) {
    if (!Array.isArray(rotulos) || rotulos.length !== piezas.textos.length ||
        rotulos.some(t => typeof t !== 'string' || !t.trim())) throw new Error('Indica un rótulo nuevo por cada texto de la composición.')
    piezas.textos.forEach((t, i) => {
      if (t.texto === rotulos[i]) return
      t.texto = rotulos[i]
      delete t.tiempos
    })
  }
  piezas.letras = piezas.letras?.map(l => {
    const letra = letraDeBibliotecaParaProyecto(carpeta, l.id)
    if (!letra) throw new Error('Falta la fuente ' + l.nombre)
    return letra
  })
  const medios = [...(p.medios ?? [])]
  for (const m of entrada.medios) {
    const copia = copiarMedio(m, destino)
    if (!medios.some(x => x.id === m.id)) medios.push(copia)
  }
  return { piezas, medios }
}

/** Identifica una entrega aunque se renombre. Lee por bloques para no cargar el MP4 en memoria. */
export async function huellaEntrega(salida: string) {
  const hash = createHash('sha256')
  for await (const bloque of createReadStream(salida)) hash.update(bloque)
  return hash.digest('hex')
}

export function aprenderRecursos(tl: Timeline, medios: MedioProyecto[], trabajo: string, carpeta: string, pedido?: unknown, entrega?: string) {
  const secuencia = { titulo: [] as string[], subtitulo: [] as string[] }
  const apariciones: Aparicion[] = []
  const ref: Referencia = { objetos: [], secuencia, apariciones }
  const total = duracionTimeline(tl)
  const usadas = new Set<string>()
  const estilos = new Set<string>()
  const letras = normalizarLetras(tl.letras)
  for (const t of tl.textos) {
    if (!t.animacion && !t.barrido && !t.claves && !t.placa && !t.salida && !t.bucle && !pedido) continue
    const fuente = letras.find(l => l.id === t.fuente)
    if (esIdLetra(t.fuente) && !fuente) continue
    if (fuente && !usadas.has(fuente.id)) {
      if (agregarABiblioteca(join(carpeta, fuente.archivo), 400, 'Mi equipo')?.id !== fuente.id) continue
      usadas.add(fuente.id)
    }
    const id = guardarEstiloAutomatico(t.animacion ?? 'Título', pintaDeTexto(t), movimientoDeTexto(t))
    estilos.add(id)
    const tipo = t.subtitulo ? 'subtitulo' : 'titulo'
    secuencia[tipo].push(id)
    ref[tipo] ??= id
  }
  if (!trabajo || !existsSync(trabajo)) return { textos: estilos.size, objetos: 0 }
  const base = realpathSync(trabajo)
  const grupos = new Map<string, number[]>()
  const guardados = new Set(leer().recursos.filter(r => r.tipo === 'objeto').map(r => r.id))
  for (const [i, c] of (tl.capas ?? []).entries()) {
    if (c.oculto || esDebajo(c) || c.sigue || c.esquinas || c.persona || c.roto || c.cielo || c.borrado || !total) continue
    const tiempo = { inicio: c.inicio / total, duracion: c.duracion / total }
    if (c.fuente === 'r-bandas-cine') {
      if (!apariciones.some(a => a.id === bandas.id && a.inicio === tiempo.inicio)) apariciones.push({ id: bandas.id, ...tiempo })
      continue
    }
    const m = medios.find(m => m.id === c.fuente)
    if (!m || m.conAudio || !existsSync(m.ruta)) continue
    if (guardados.has(c.fuente)) {
      if (!ref.objetos.includes(c.fuente)) ref.objetos.push(c.fuente)
      apariciones.push({ id: c.fuente, ...tiempo, capa: { ...c, inicio: 0 } })
      continue
    }
    const ruta = realpathSync(m.ruta)
    const rel = relative(base, ruta).replaceAll('\\', '/')
    const grupo = /^recursos\/([\p{L}\d _-]{1,64})\//u.exec(rel)?.[1]
    if (grupo) {
      if (!grupos.has(grupo)) grupos.set(grupo, [])
      grupos.get(grupo)!.push(i + 1)
      continue
    }
    if (c.grafico || c.animada || isAbsolute(rel) || !/^(emoji[^/]*|objetos3d|stickers|graficos\/emoji)\/[\w.-]+\.(webm|png|webp)$/i.test(rel)) continue
    const nombre = basename(ruta, extname(ruta))
    const icono = /^[0-9a-f]{4,6}$/i.test(nombre) && parseInt(nombre, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(nombre, 16)) : ''
    const id = guardarPiezas((icono + ' ' + nombre).trim(), { capas: [c], textos: [] }, medios, carpeta, true)
    if (!ref.objetos.includes(id)) ref.objetos.push(id)
    apariciones.push({ id, ...tiempo, capa: { ...c, fuente: id, inicio: 0 } })
  }
  const opciones = pedido as Peticion | undefined
  const declaradas = opciones?.guardar ?? []
  const usadasEnGrupo = new Set(declaradas.flatMap(g => g.capas ?? []))
  const composiciones = [...declaradas]
  for (const [nombre, indices] of grupos) {
    const capas = indices.filter(i => !usadasEnGrupo.has(i))
    if (capas.length) composiciones.push({ nombre: nombre.replaceAll('-', ' '), capas })
  }
  for (const g of composiciones) {
    const piezas = { textos: seleccionar(g.textos, tl.textos), capas: seleccionar(g.capas, tl.capas ?? []), letras }
    // Los originales del usuario y los archivos de otras carpetas no se comparten automáticamente.
    fuentes(structuredClone(piezas), id => {
      const m = medios.find(x => x.id === id)
      const ruta = m && relative(base, realpathSync(m.ruta)).replaceAll('\\', '/')
      if (!ruta || isAbsolute(ruta) || /^(?:\.\.|entrada)(?:\/|$)/i.test(ruta) || m?.conAudio)
        throw new Error('La composición requiere un recurso visual generado sin audio en la carpeta de trabajo.')
      return id
    })
    guardarPiezas(g.nombre, piezas, medios, carpeta, 'composicion', g.etiquetas)
  }
  const clave = opciones?.aplicar === false ? undefined : opciones?.referencia
  const d = leer()
  d.referencias ??= {}
  if (entrega && (estilos.size || apariciones.length) && !d.referencias[entrega]) d.referencias[entrega] = structuredClone(ref)
  if (clave && /^[a-f0-9]{64}$/.test(clave)) {
    const antes = d.referencias[clave]
    ref.perfil = antes?.perfil
    const informe = join(base, 'analisis', clave, 'referencia.json')
    if (existsSync(informe) && !relative(base, realpathSync(informe)).startsWith('..') &&
        !isAbsolute(relative(base, realpathSync(informe))) && statSync(informe).size < 256 * 1024) {
      try {
        const datos = JSON.parse(readFileSync(informe, 'utf8'))
        if (datos.biblioteca?.referencia === clave) ref.perfil = perfilEdicion(datos.resumen) ?? ref.perfil
      } catch { /* Si se interrumpió el análisis, sigue disponible la coincidencia exacta. */ }
    }
    if (antes?.perfil) {
      for (const tipo of ['titulo', 'subtitulo'] as const) {
        const id = antes[tipo]
        if (id && buscarEstiloTexto(id)) ref[tipo] = id
      }
      ref.objetos = [...new Set([...antes.objetos, ...ref.objetos])]
      if (antes.apariciones?.length) ref.apariciones = antes.apariciones
      if (antes.secuencia) for (const tipo of ['titulo', 'subtitulo'] as const) {
        if (antes.secuencia[tipo].length) secuencia[tipo] = antes.secuencia[tipo]
      }
    }
    d.referencias[clave] = ref
  }
  if (clave || (entrega && d.referencias[entrega])) escribir(d)
  return { textos: estilos.size, objetos: ref.objetos.length }
}

export function seleccionar<T>(valor: unknown, lista: T[]) {
  if (valor === undefined) return []
  if (!Array.isArray(valor) || valor.some(n => !Number.isInteger(n) || !lista[n-1])) throw new Error('Número de texto o capa inválido.')
  return [...new Set(valor)].map(n => lista[n-1])
}

interface Peticion {
  guardar?: { nombre: string; etiquetas?: string[]; textos?: number[]; capas?: number[] }[]
  referencia?: string
  aplicar?: boolean
  objetos?: boolean
  textos?: Record<string, string>
  capas?: Record<string, string>
  insertar?: { id: string; inicio: number; duracion?: number; rotulos?: string[] }[]
}

export function sugerirRecursos(resumen: unknown) {
  const perfil = perfilEdicion(resumen)
  if (!perfil) return []
  const d = leer()
  const disponibles = new Set(leerEstilosTexto().map(e => e.id))
  return Object.values(d.referencias ?? {}).flatMap(ref => {
    const afinidad = ref.perfil && compararEdicion(perfil, ref.perfil)
    if (!afinidad) return []
    const titulo = ref.titulo && disponibles.has(ref.titulo) ? ref.titulo : undefined
    const subtitulo = ref.subtitulo && disponibles.has(ref.subtitulo) ? ref.subtitulo : undefined
    const objetos = ref.objetos.slice(0, 6)
    if (!titulo && !subtitulo && !objetos.length) return []
    return [{ ...afinidad, titulo, subtitulo, objetos }]
  }).sort((a, b) => b.puntos - a.puntos).slice(0, 3)
}

export function catalogoAgente() {
  const d = leer()
  return {
    textos: [...EFECTOS_TEXTO, ...leerEstilosTexto()].map(({ id, nombre }) => ({ id, nombre })),
    capas: [...estilosCapaIncluidos, ...d.estilos].map(e => e.nombre),
    recursos: catalogo(d).recursos,
    referencias: Object.fromEntries(Object.entries(d.referencias ?? {}).map(([id, { titulo, subtitulo, objetos, apariciones }]) =>
      [id, { titulo, subtitulo, objetos, apariciones: apariciones?.length }]))
  }
}

/** Reproduce cada aparición a su tiempo relativo. Un objeto solicitado a mano tiene prioridad. */
function aparicionesDe(ref: Referencia, tl: Timeline, p: Peticion, d: Indice, medios: MedioProyecto[]) {
  const total = duracionTimeline(tl)
  const pedidos = new Set(p.insertar?.map(x => x.id))
  const nombres = new Set((tl.capas ?? []).map(c => medios.find(m => m.id === c.fuente)?.nombre))
  return (ref.apariciones ?? []).flatMap(a => {
    if (pedidos.has(a.id)) return []
    const inicio = a.inicio * total
    const duracion = a.duracion * total
    if (a.id === bandas.id) return duracion >= 0.4 ? [{ id: a.id, inicio, duracion, entrada: undefined as Entrada | undefined }] : []
    const original = d.recursos.find(x => x.id === a.id)
    if (!original || !a.capa || duracion < 0.1 || original.medios.some(m => nombres.has(m.nombre) || !existsSync(m.ruta))) return []
    const capa = { ...a.capa, duracion: Math.min(a.capa.duracion, duracion) }
    const entrada = { ...original, duracion: a.capa.duracion, piezas: { capas: [capa], textos: [] } }
    return [{ id: a.id, inicio, duracion, entrada }]
  })
}

function resolver(p: Peticion, tl: Timeline, medios: MedioProyecto[]) {
  const d = leer()
  const ref = p.referencia && /^[a-f0-9]{64}$/.test(p.referencia) ? d.referencias?.[p.referencia] : undefined
  const plantillas = [...leerEstilosTexto(), ...EFECTOS_TEXTO]
  const textos = { ...p.textos }
  const cursor = { titulo: 0, subtitulo: 0 }
  if (ref && p.aplicar === true) tl.textos.forEach((t, i) => {
    const tipo = t.subtitulo ? 'subtitulo' : 'titulo'
    const id = ref.secuencia?.[tipo][cursor[tipo]++] ?? ref[tipo]
    if (id && buscarEstiloTexto(id, plantillas)) textos[i + 1] ??= id
  })
  const estilos = [...estilosCapaIncluidos, ...d.estilos]
  return {
    textos: Object.entries(textos).map(([n, clave]) => {
      const estilo = buscarEstiloTexto(clave, plantillas)
      if (!estilo) throw new Error('Falta el estilo de texto ' + clave)
      return { indice: Number(n) - 1, estilo }
    }),
    capas: Object.entries(p.capas ?? {}).map(([n, clave]) => {
      const estilo = estilos.find(e => e.nombre === clave)
      if (!estilo) throw new Error('Falta el estilo de capa ' + clave)
      return { indice: Number(n) - 1, estilo }
    }),
    automaticas: ref && p.aplicar && p.objetos !== false ? aparicionesDe(ref, tl, p, d, medios) : [],
    insertar: (p.insertar ?? []).map(x => {
      const entrada = d.recursos.find(e => e.id === x.id)
      if (!entrada && x.id !== bandas.id) throw new Error('Falta el recurso ' + x.id)
      return { id: x.id, inicio: x.inicio, duracion: x.duracion, entrada, rotulos: x.rotulos }
    })
  }
}

/** Congela la resolución por receta para que una biblioteca que cambia no cambie el montaje al reabrirlo. */
export function aplicarBiblioteca(receta: Record<string, unknown>, trabajo: string, carpeta: string, base: Timeline, medios: MedioProyecto[]) {
  const pedido = receta.biblioteca as Peticion
  if (!pedido) return base
  const huella = createHash('sha256').update(JSON.stringify([trabajo, receta])).digest('hex')
  const dir = join(raiz(), 'montajes')
  const ruta = join(dir, huella + '.json')
  const existe = existsSync(ruta)
  const plan: ReturnType<typeof resolver> = existe ? JSON.parse(readFileSync(ruta, 'utf8')) : resolver(pedido, base, medios)
  let tl = base
  for (const { indice, estilo } of plan.textos) {
    const t = tl.textos[indice]
    if (!t) throw new Error('Texto inexistente en biblioteca ' + (indice + 1))
    const f = estilo.pinta.fuente
    if (esIdLetra(f) && !tl.letras?.some(l => l.id === f)) {
      const letra = letraDeBibliotecaParaProyecto(carpeta, f)
      if (!letra || (tl.letras?.length ?? 0) >= 20) throw new Error('No se pudo registrar la fuente de ' + estilo.nombre)
      tl = { ...tl, letras: [...(tl.letras ?? []), letra] }
    }
    tl = ponerPlantillaTexto(tl, t.id, estilo.pinta, estilo.movimiento ?? {})
  }
  for (const { indice, estilo } of plan.capas) {
    const c = tl.capas?.[indice]
    if (!c) throw new Error('Capa inexistente en biblioteca ' + (indice + 1))
    tl = estiloEnCapas(tl, [c.id], estilo.plantilla, medios)
  }
  for (const x of [...plan.insertar, ...(plan.automaticas ?? [])]) {
    const source = { width: Number(receta.ancho) || 1080, height: Number(receta.alto) || 1920 }
    const r = prepararRecurso({ source, medios }, carpeta, x.id, x.duracion, x.entrada, 'rotulos' in x ? x.rotulos : undefined)
    tl = insertarPiezas(tl, r.piezas, x.inicio)
    const fuente = x.entrada?.piezas.capas[0]
    if (fuente && x.entrada?.tipo === 'objeto' && fuente.duracion < x.entrada.duracion) {
      const ultima = tl.capas!.at(-1)!
      tl = estiloEnCapas(tl, [ultima.id], plantillaDeCapa({ ...fuente, duracion: x.entrada.duracion }), r.medios)
    }
    medios.push(...r.medios.slice(medios.length))
  }
  if (!existe) {
    mkdirSync(dir, { recursive: true })
    guardar(ruta, JSON.stringify(plan))
  }
  return tl
}
