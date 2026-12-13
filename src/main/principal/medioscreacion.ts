import { ipcMain } from 'electron'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, join, resolve, sep } from 'node:path'
import { COSTO_CLIP, TOPE_CLIP_VEO, type MedioGenerado } from '../../shared/creacion'
import { limpiarZonas, type Zona } from '../../shared/editarimagen'
import { pedirFlow } from '../flow'
import { guiaDeZonas } from '../mcprecorte'
import { creaciones } from './estado'

/**
 * Las imágenes y clips que el agente generó en una creación, para cambiarlos uno por uno desde el chat: se lee el
 * registro que ya deja (`trabajo/medios/pedido-X.json` y `respuesta-X.json`) y se rehace solo la imagen (Nano Banana,
 * a partir de ella) y luego solo su clip. Lo nuevo se guarda con el mismo formato de registro, así que el agente también lo ve.
 */

const EXT_IMAGEN = ['.png', '.jpg', '.jpeg', '.webp']

const leer = (ruta: string): Record<string, unknown> | null => {
  try {
    return JSON.parse(readFileSync(ruta, 'utf8').replace(/^﻿/, '')) as Record<string, unknown>
  } catch {
    return null
  }
}

/** Una ruta relativa a la creación, solo si cae dentro de `trabajo/` y el archivo existe. */
function dentroDeTrabajo(carpeta: string, rel: unknown, exts: string[]): string | null {
  if (typeof rel !== 'string' || !rel.trim()) return null
  const trabajo = resolve(carpeta, 'trabajo')
  const ruta = resolve(carpeta, rel.trim())
  if (!ruta.toLowerCase().startsWith((trabajo + sep).toLowerCase())) return null
  if (!exts.includes(extname(ruta).toLowerCase())) return null
  return existsSync(ruta) ? ruta : null
}

const relativo = (carpeta: string, ruta: string): string => ruta.slice(resolve(carpeta).length + 1).split(sep).join('/')

/** Una referencia de un pedido del agente (relativa a `trabajo/`) a la forma relativa a la creación. */
const refDe = (r: unknown): string | null => (typeof r === 'string' && r.trim() ? `trabajo/${r.trim().replace(/^\.?\/+/, '')}` : null)

export function leerMediosGenerados(carpeta: string): MedioGenerado[] {
  const dir = join(carpeta, 'trabajo', 'medios')
  if (!existsSync(dir)) return []
  const lista: MedioGenerado[] = []
  for (const n of readdirSync(dir)) {
    const id = /^respuesta-([\w-]{1,40})\.json$/.exec(n)?.[1]
    if (!id) continue
    const r = leer(join(dir, n))
    const p = leer(join(dir, `pedido-${id}.json`))
    if (!r || !p || r.ok !== true || typeof r.archivo !== 'string') continue
    const ruta = join(carpeta, 'trabajo', r.archivo)
    if (!existsSync(ruta)) continue
    const refs = Array.isArray(p.referencias) ? p.referencias.map(refDe).filter((x): x is string => Boolean(x)) : []
    lista.push({
      id,
      tipo: r.tipo === 'clip' ? 'clip' : 'imagen',
      archivo: `trabajo/${r.archivo}`,
      prompt: typeof p.prompt === 'string' ? p.prompt : '',
      referencias: refs,
      ...(typeof p.versionDe === 'string' ? { versionDe: p.versionDe } : {}),
      ...(typeof r.hecho === 'string' ? { modelo: r.hecho } : {}),
      fecha: statSync(ruta).mtimeMs
    })
  }
  return lista.sort((a, b) => a.fecha - b.fecha)
}

export function registrarMediosCreacion(): void {
  /** Imágenes de referencia propias: se copian a la carpeta de trabajo para poder mandarlas junto a la que se edita. */
  ipcMain.handle('creacion:agregar-referencia', (_e, id: unknown, rutas: unknown) => {
    const c = typeof id === 'string' ? creaciones.get(id) : null
    if (!c) throw new Error('Esa creación ya no existe.')
    const dir = join(creaciones.carpeta(c.id), 'trabajo', 'medios')
    mkdirSync(dir, { recursive: true })
    const hechas: string[] = []
    for (const r of (Array.isArray(rutas) ? rutas : []).slice(0, 13)) {
      if (typeof r !== 'string' || !EXT_IMAGEN.includes(extname(r).toLowerCase()) || !existsSync(r) || statSync(r).size > 40 * 1024 * 1024) continue
      const nombre = `ref-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}${extname(r).toLowerCase()}`
      copyFileSync(r, join(dir, nombre))
      hechas.push(`trabajo/medios/${nombre}`)
    }
    if (!hechas.length) throw new Error('No pude leer esa imagen (usa PNG, JPG o WebP).')
    return hechas
  })

  ipcMain.handle('creacion:medios-ia', (_e, id: unknown) => {
    if (typeof id !== 'string' || !creaciones.get(id)) return []
    return leerMediosGenerados(creaciones.carpeta(id))
  })

  /**
   * Rehace una imagen (con la actual de referencia y el cambio pedido) o su clip (mismo pedido, con la imagen nueva).
   * Devuelve el medio nuevo, ya anotado en el registro.
   */
  ipcMain.handle('creacion:rehacer-medio', async (_e, id: unknown, pedido: unknown) => {
    const c = typeof id === 'string' ? creaciones.get(id) : null
    if (!c) throw new Error('Esa creación ya no existe.')
    const p = (pedido ?? {}) as { tipo?: unknown; prompt?: unknown; referencias?: unknown; versionDe?: unknown; modelo?: unknown; zonas?: unknown }
    const tipo = p.tipo === 'clip' ? 'clip' : 'imagen'
    const prompt = typeof p.prompt === 'string' ? p.prompt.replace(/\s+/g, ' ').trim().slice(0, 1500) : ''
    if (!prompt) throw new Error('Escribe qué quieres cambiar.')
    const carpeta = creaciones.carpeta(c.id)
    const refsRel = Array.isArray(p.referencias) ? p.referencias.slice(0, 14) : []
    const refs = refsRel.map((r) => dentroDeTrabajo(carpeta, r, EXT_IMAGEN)).filter((x): x is string => Boolean(x))
    if (tipo === 'imagen' && !refs.length) throw new Error('No encuentro la imagen que quieres cambiar.')
    const original = typeof p.versionDe === 'string' ? p.versionDe : ''
    const modelo = typeof p.modelo === 'string' && p.modelo.trim() ? p.modelo.trim().slice(0, 80) : tipo === 'clip' ? c.flow?.modeloVideo : c.flow?.modeloImagen
    const dir = join(carpeta, 'trabajo', 'medios')
    const nuevo = `r${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
    // Con zonas marcadas, la segunda imagen es la misma con recuadros de colores: solo señalan, no salen en el resultado.
    const zonas: Zona[] = tipo === 'imagen' ? limpiarZonas(p.zonas) : []
    const tmp = zonas.length ? mkdtempSync(join(tmpdir(), 'recorte-zonas-')) : null
    let r: Awaited<ReturnType<typeof pedirFlow>>
    try {
      const guia = tmp ? guiaDeZonas(refs[0], zonas, tmp) : null
      r = await pedirFlow(
      {
        tipo: tipo === 'clip' ? 'video' : 'imagen',
        prompt: guia ? `${prompt} La segunda imagen es una copia de la primera con recuadros de colores que solo señalan las zonas: el resultado no lleva ningún recuadro.` : prompt,
        formato: c.formato === 'horizontal' ? '16:9' : '9:16',
        ...(modelo ? { modelo } : {}),
        ...(tipo === 'clip' ? { tope: Math.max(TOPE_CLIP_VEO, COSTO_CLIP[modelo ?? ''] ?? 0) } : {}),
        ...(refs.length ? { referencias: guia ? [refs[0], guia, ...refs.slice(1)] : refs } : {})
      },
      dir
      )
    } finally {
      if (tmp) rmSync(tmp, { recursive: true, force: true })
    }
    const nombre = `${tipo === 'clip' ? 'clip' : 'img'}-${nuevo}${extname(r.archivo)}`
    renameSync(r.archivo, join(dir, nombre))
    // Primero la respuesta y luego el pedido: así el buzón del agente no lo toma por un pedido sin atender.
    writeFileSync(join(dir, `respuesta-${nuevo}.json`), JSON.stringify({ ok: true, tipo, archivo: `medios/${nombre}`, hecho: `Google Flow · ${modelo ?? ''}`.trim(), creditos: r.creditos }, null, 2))
    writeFileSync(
      join(dir, `pedido-${nuevo}.json`),
      JSON.stringify({ tipo, prompt, referencias: refs.map((x) => relativo(join(carpeta, 'trabajo'), x)), ...(original ? { versionDe: original } : {}) }, null, 2)
    )
    const medio: MedioGenerado = {
      id: nuevo,
      tipo,
      archivo: `trabajo/medios/${basename(nombre)}`,
      prompt,
      referencias: refs.map((x) => relativo(carpeta, x)),
      ...(original ? { versionDe: original } : {}),
      ...(modelo ? { modelo } : {}),
      fecha: Date.now()
    }
    return medio
  })
}
