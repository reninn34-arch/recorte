import { adornosActivos, finOla, finTrama } from '../../shared/efectosTitulo'
import { animaEntero, entradaEntera, tamLetraRotulo } from '../../shared/entradaTexto'
import type { PinturaCapa } from '../../shared/motor/escena'
import { bucleTexto, pasoAnimacion, porPalabras, salidaTexto, tiemposPalabras, type TextoTL } from '../../shared/timeline'
import { abrirFotografoTextos, type FotografoTextos } from './textosMotor'
import { ocupado, recortar, type PedidoVideoMotor } from './videoMotor'

/**
 * Los rótulos de la exportación rápida. Fotografiar la página de textos en cada cuadro era casi todo lo que tardaba:
 * aquí cada rótulo se fotografía quieto una sola vez y su entrada, su salida y su bucle (que lo mueven entero) los hace
 * la tarjeta gráfica. Solo lo que cambia por dentro (palabra a palabra, karaoke, fotogramas clave) se vuelve a fotografiar.
 */

interface Foto {
  r: { x: number; y: number; w: number; h: number }
  datos: Uint8Array
}

export interface RotuloCuadro {
  capa: PinturaCapa
  clave: string
  /** Un subtítulo: va sobre los filtros, sin que lo toquen. */
  limpio?: boolean
}

export interface CuadroRotulos {
  debajo: RotuloCuadro[]
  encima: RotuloCuadro[]
  imagenes: Record<string, { ancho: number; alto: number; datos: Uint8Array }>
}

/** Hasta qué segundo cambia por dentro un rótulo que aparece por partes. */
function finEntrada(t: TextoTL): number {
  if (!t.animacion || (animaEntero(t.animacion) && t.animacion !== 'juntar')) return 0
  if (t.animacion === 'cascada') return Math.min((t.relojEfectos?.duracion ?? t.duracion) * 0.9, 0.85) - (t.relojEfectos?.pasado ?? 0)
  if (t.animacion === 'juntar') return 1.2
  if (t.animacion === 'ola') return finOla(t)
  if (t.animacion === 'trama') return finTrama(t)
  if (t.animacion === 'maquina') return pasoAnimacion(t) * t.texto.length + 0.35
  const tiempos = tiemposPalabras(t)
  if (!tiempos.length || (!porPalabras(t.animacion) && t.animacion !== 'pintar')) return t.duracion
  return Math.max(...tiempos.map((x) => x.inicio + Math.max(x.dura, 0.35))) + 0.05
}

/**
 * Las páginas de fotos, ya abiertas: abrir cada una (ventana + página + letras) tarda más de un segundo, y al cambiar
 * una cosa y exportar, casi todo el tiempo era eso. Al terminar una exportación se quedan esperando un rato.
 */
const libres: Promise<FotografoTextos>[] = []
let cierre: ReturnType<typeof setTimeout> | undefined
const ESPERA_CERRAR = 3 * 60_000

function tomarPagina(): Promise<FotografoTextos> {
  return libres.pop() ?? abrirFotografoTextos()
}

let saliendo = false

function devolverPagina(p: Promise<FotografoTextos>): void {
  if (saliendo) return void p.then((f) => f.cerrar()).catch(() => {})
  libres.push(p)
  clearTimeout(cierre)
  cierre = setTimeout(() => {
    for (const x of libres.splice(0)) x.then((f) => f.cerrar()).catch(() => {})
  }, ESPERA_CERRAR)
  cierre.unref?.()
}

/** Cierra las que esperan. */
/** Con una ventana nueva (en Mac la app sigue viva sin ninguna), las páginas vuelven a guardarse. */
export function reservarPaginas(): void {
  saliendo = false
}

export function cerrarPaginasLibres(): void {
  saliendo = true
  clearTimeout(cierre)
  for (const x of libres.splice(0)) x.then((f) => f.cerrar()).catch(() => {})
}

/** Abre ya las páginas (para cuando se espera exportar enseguida). */
export function calentarPaginas(n = 3): void {
  while (libres.length < n) {
    const p = abrirFotografoTextos()
    p.catch(() => {})
    devolverPagina(p)
  }
}

export class RotulosRapidos {
  // Varias páginas a la vez: cada foto tarda unos 50 ms y casi todo es esperar a que la página pinte.
  private paginas: { abre: Promise<FotografoTextos> | null; cola: Promise<unknown> }[] = Array.from({ length: 3 }, () => ({ abre: null, cola: Promise.resolve() }))
  private turno = 0
  private fallo = false
  private orden: Promise<unknown> = Promise.resolve()
  private quietas = new Map<string, Promise<Foto | null>>()
  private enviadas = new Set<string>()
  private readonly t: NonNullable<PedidoVideoMotor['textos']>
  private readonly W: number
  private readonly H: number

  constructor(t: NonNullable<PedidoVideoMotor['textos']>, W: number, H: number) {
    this.t = t
    this.W = W
    this.H = H
  }

  private fotografiar(texto: TextoTL, tiempo: number): Promise<Foto | null> {
    const pagina = this.paginas[this.turno++ % this.paginas.length]
    const foto = pagina.cola.then(async () => {
      pagina.abre ??= tomarPagina()
      return this.recortada(await pagina.abre, texto, tiempo)
    })
    pagina.cola = foto.catch(() => {
      this.fallo = true
    })
    return foto
  }

  private async recortada(fotografo: FotografoTextos, texto: TextoTL, tiempo: number): Promise<Foto | null> {
    const datos = await fotografo.pintar({ ancho: this.W, alto: this.H, tiempo, textos: [texto], letras: this.t.letras, urlLetras: this.t.urlLetras })
    if (datos.length !== this.W * this.H * 4) throw new Error('El motor de textos devolvió un cuadro de otro tamaño.')
    const r = ocupado(datos, this.W, this.H)
    return r ? { r, datos: recortar(datos, this.W, r) } : null
  }

  /**
   * Lo que se ve de los rótulos en el cuadro `i`, en el segundo `tiempo`. Las fotos se piden ya (se hacen a la vez);
   * las respuestas se arman en el orden en que se pidieron los cuadros, que es en el que los usa la tarjeta.
   */
  cuadro(i: number, tiempo: number): Promise<CuadroRotulos> {
    const fotos = new Map<string, Promise<Foto | null>>()
    for (const grupo of ['debajo', 'encima'] as const) {
      for (const [n, x] of (this.t[grupo] ?? []).entries()) {
        if (!x.texto.trim() || tiempo < x.inicio || tiempo >= x.inicio + x.duracion) continue
        const fuente = `texto:${grupo}:${n}`
        const completo = x.claves || adornosActivos(x, tiempo - x.inicio)
        if (completo || tiempo - x.inicio < finEntrada(x)) {
          // La salida y el bucle los hace la tarjeta (en armar): en la foto no van, o contarían dos veces.
          fotos.set(fuente, this.fotografiar(completo ? x : { ...x, salida: undefined, bucle: undefined }, tiempo))
          continue
        }
        let quieta = this.quietas.get(fuente)
        if (!quieta) {
          const entero = animaEntero(x.animacion) && x.animacion !== 'juntar'
          quieta = this.fotografiar({ ...x, salida: undefined, bucle: undefined, ...(entero ? { animacion: undefined } : {}) }, tiempo)
          this.quietas.set(fuente, quieta)
        }
        fotos.set(fuente, quieta)
      }
    }
    for (const f of fotos.values()) f.catch(() => {})
    const armado = this.orden.then(() => this.armar(i, tiempo, fotos))
    this.orden = armado.catch(() => {})
    return armado
  }

  private async armar(i: number, tiempo: number, fotos: Map<string, Promise<Foto | null>>): Promise<CuadroRotulos> {
    const sal: CuadroRotulos = { debajo: [], encima: [], imagenes: {} }
    for (const grupo of ['debajo', 'encima'] as const) {
      const lista = this.t[grupo] ?? []
      for (const [n, x] of lista.entries()) {
        if (!x.texto.trim() || tiempo < x.inicio || tiempo >= x.inicio + x.duracion) continue
        const dt = tiempo - x.inicio
        const fuente = `texto:${grupo}:${n}`
        // Con fotogramas clave, todo lo hace la página, cuadro a cuadro.
        const porCuadro = Boolean(x.claves) || adornosActivos(x, dt)
        const entero = !porCuadro && animaEntero(x.animacion) && x.animacion !== 'juntar'
        const cambia = porCuadro || dt < finEntrada(x)
        const nueva = cambia
        if (cambia) this.enviadas.delete(fuente)
        const foto = await fotos.get(fuente)!
        if (!foto) continue
        const { r } = foto

        // La salida, el bucle y las entradas enteras mueven la foto como el CSS movía el rótulo.
        let escala = 1
        let opacidad = 1
        let giro = 0
        let desenfoque = 0
        let dx = 0
        let dy = 0
        const letra = tamLetraRotulo(this.W, this.H) * (x.tamano ?? 1)
        if (!porCuadro) {
          const s = salidaTexto(x, dt)
          const b = bucleTexto(x, dt)
          escala = s.escala * b.escala
          opacidad = s.opacidad
          desenfoque = s.desenfoque
          giro = b.giro
          if (entero) {
            const e = entradaEntera(x, dt)
            escala *= e.escala
            opacidad *= e.opacidad
            desenfoque += e.desenfoque
            const a = ((x.giro ?? 0) * Math.PI) / 180
            const lado = (e.lado ?? 0) * 1.2 * letra
            const sube = e.sube * 0.6 * letra
            dx = lado * Math.cos(a) - sube * Math.sin(a)
            dy = lado * Math.sin(a) + sube * Math.cos(a)
          }
        }
        const libre = typeof x.x === 'number' && typeof x.y === 'number'
        const ancla = {
          x: libre && x.alineacion === 'izquierda' ? 0 : libre && x.alineacion === 'derecha' ? 1 : 0.5,
          y: !libre && x.sinCaja && x.posicion === 'arriba' ? 0 : !libre && x.sinCaja && x.posicion === 'abajo' ? 1 : 0.5
        }
        // Un rótulo libre que se sale del cuadro: gira y crece sobre su sitio, no sobre el centro de lo que se ve.
        if (libre && (r.x === 0 || r.x + r.w === this.W)) ancla.x = (x.x! * this.W - r.x) / r.w
        if (libre && (r.y === 0 || r.y + r.h === this.H)) ancla.y = (x.y! * this.H - r.y) / r.h
        const capa: PinturaCapa = {
          id: fuente, fuente, tFuente: nueva ? i : 0,
          pivote: { x: r.x + r.w * ancla.x + dx, y: r.y + r.h * ancla.y + dy }, ancla, tam: { w: r.w * escala, h: r.h * escala },
          giro, opacidad, voltearH: false, voltearV: false, recorte: { izq: 0, der: 0, arr: 0, aba: 0 }, marco: null, sombra: null,
          desenfoque: desenfoque * letra, fusion: null
        }
        const clave = `${fuente}@${capa.tFuente}`
        // La foto quieta viaja una sola vez: después, sin datos.
        const mandar = nueva || !this.enviadas.has(fuente)
        if (!nueva) this.enviadas.add(fuente)
        sal.imagenes[clave] = { ancho: r.w, alto: r.h, datos: mandar ? foto.datos : new Uint8Array(0) }
        sal[grupo].push({ capa, clave, limpio: grupo === 'encima' && x.subtitulo === true })
      }
    }
    return sal
  }

  cerrar(): void {
    // Las que no fallaron quedan abiertas para la próxima; una que falló se cierra.
    for (const p of this.paginas) {
      const abre = p.abre
      if (!abre) continue
      p.cola.then(() => (this.fallo ? abre.then((f) => f.cerrar()) : devolverPagina(abre))).catch(() => {})
    }
  }
}
