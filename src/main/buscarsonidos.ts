import { SONIDOS_INCLUIDOS } from '../shared/timeline'
import { buscarPaquete, sonidosPaquete } from './paquetesonidos'
import { buscarSonidosIA, estadoActualIA, listarSonidosPropios } from './sonidosia'

/**
 * Buscar un efecto de sonido en todo lo que hay a la vez: los de siempre, los propios y el paquete. Entiende el plural, las
 * formas de un verbo y lo que se dice de otra manera («mensaje» encuentra la notificación); si no hay ninguno, dice con qué
 * palabra crearlo con IA.
 */

const plano = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Palabras que nombran lo mismo. La primera en inglés es la que se busca en «Sonidos con IA». */
const GRUPOS: { en: string; es: string[]; mas?: string[] }[] = [
  { en: 'vibrate', es: ['vibracion', 'vibrar', 'vibrando', 'celular', 'movil'], mas: ['vibration', 'buzzing'] },
  { en: 'notification', es: ['notificacion', 'mensaje', 'aviso', 'whatsapp', 'chat', 'sms'], mas: ['message', 'alert'] },
  { en: 'phone', es: ['telefono', 'llamada', 'timbre'], mas: ['ring', 'call'] },
  { en: 'snore', es: ['ronquido', 'roncar', 'roncando'] },
  { en: 'yawn', es: ['bostezo', 'bostezar'] },
  { en: 'gasp', es: ['jadeo', 'susto', 'asustado', 'sorpresa'], mas: ['breath'] },
  { en: 'breath', es: ['respiracion', 'respirar', 'suspiro', 'aliento'], mas: ['sigh'] },
  { en: 'cry', es: ['llanto', 'llorar', 'llorando', 'sollozo'], mas: ['sob'] },
  { en: 'laugh', es: ['risa', 'reir', 'carcajada'] },
  { en: 'footsteps', es: ['pasos', 'paso', 'caminar', 'caminando', 'correr', 'corriendo', 'pisada'], mas: ['step', 'walk'] },
  { en: 'steam', es: ['vapor', 'humo'], mas: ['hiss'] },
  { en: 'curtain', es: ['cortina', 'persiana'] },
  { en: 'door', es: ['puerta', 'portazo'] },
  { en: 'cricket', es: ['grillo', 'noche'] },
  { en: 'bird', es: ['pajaro', 'ave', 'canto'] },
  { en: 'dog', es: ['perro', 'ladrido', 'ladrar'], mas: ['bark'] },
  { en: 'cat', es: ['gato', 'maullido'], mas: ['meow'] },
  { en: 'rain', es: ['lluvia', 'llover'] },
  { en: 'thunder', es: ['trueno', 'tormenta', 'rayo'] },
  { en: 'wind', es: ['viento', 'brisa'] },
  { en: 'fire', es: ['fuego', 'fogata', 'incendio'] },
  { en: 'water', es: ['agua', 'chapoteo', 'gota'], mas: ['splash', 'drop'] },
  { en: 'traffic', es: ['trafico', 'ciudad', 'calle', 'auto', 'coche', 'carro'], mas: ['car', 'city'] },
  { en: 'crowd', es: ['multitud', 'gente', 'publico', 'restaurante', 'plaza'], mas: ['people'] },
  { en: 'applause', es: ['aplausos', 'aplauso', 'ovacion', 'festejo'], mas: ['clapping', 'cheer'] },
  { en: 'keyboard', es: ['teclado', 'tecla', 'teclear', 'escribir', 'escribiendo'], mas: ['typing'] },
  { en: 'click', es: ['clic', 'boton', 'interruptor'], mas: ['button', 'switch'] },
  { en: 'clock', es: ['reloj', 'tictac', 'tiempo'], mas: ['tick'] },
  { en: 'cash', es: ['caja', 'registradora', 'venta', 'dinero', 'cobrar', 'pago'], mas: ['money', 'register'] },
  { en: 'coin', es: ['moneda', 'monedas'] },
  { en: 'hit', es: ['golpe', 'impacto', 'choque', 'pisoton'], mas: ['impact', 'punch', 'thud'] },
  { en: 'explosion', es: ['explosion', 'estallido', 'boom'] },
  { en: 'whoosh', es: ['whoosh', 'barrido', 'transicion', 'zumbido'], mas: ['swish'] },
  { en: 'bell', es: ['campana', 'campanilla'], mas: ['ding'] },
  { en: 'alarm', es: ['alarma', 'despertador', 'sirena'], mas: ['siren'] },
  { en: 'glass', es: ['cristal', 'vidrio'] },
  { en: 'paper', es: ['papel', 'pagina', 'libro'], mas: ['page'] },
  { en: 'sparkle', es: ['destello', 'magia', 'brillo'], mas: ['magic', 'shimmer'] },
  { en: 'jump', es: ['salto', 'saltar', 'rebote', 'brincar'], mas: ['boing', 'bounce'] },
  { en: 'knife', es: ['cuchillo', 'cortar'], mas: ['chop'] },
  { en: 'frying', es: ['freir', 'sarten', 'cocina', 'cocinar'], mas: ['sizzle', 'kitchen'] }
]

/** La raíz de una palabra, a lo simple: basta para que «pájaros» encuentre «pájaro» y «vibrando», «vibrar». */
const raiz = (p: string): string => {
  let x = p
  if (x.length > 4) x = x.replace(/(iendo|ando|aciones|acion|ciones|cion)$/, '')
  if (x.length > 3) x = x.replace(/(es|s)$/, '')
  if (x.length > 4) x = x.replace(/(ar|er|ir|[aeo])$/, '')
  return x.length >= 3 ? x : p
}
const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'en', 'con', 'que', 'y', 'a', 'sonido', 'efecto', 'the', 'of', 'sound', 'para', 'al'])
const trozos = (s: string): string[] => plano(s).split(/[^a-z0-9]+/).filter(Boolean)
const parecida = (x: string, y: string): boolean => x === y || (Math.min(x.length, y.length) >= 4 && raiz(x) === raiz(y))
const grupoDe = (p: string) => GRUPOS.filter((g) => [g.en, ...g.es, ...(g.mas ?? [])].some((x) => parecida(x, p)))

export interface SonidoEncontrado {
  id: string
  nombre: string
  detalle: string
}

interface Candidato extends SonidoEncontrado {
  nombrePalabras: string[]
  otras: string[]
}

function candidatos(categoria: string): Candidato[] {
  const paquete = sonidosPaquete()
    .filter((s) => !categoria || s.categoria === categoria)
    .map((s) => ({
      id: s.id,
      nombre: s.nombre,
      detalle: `${s.en && s.en.toLowerCase() !== s.nombre.toLowerCase() ? `${s.en} · ` : ''}${s.categoria}${s.sub ? ` / ${s.sub}` : ''} · ${s.duracion.toFixed(1)} s`,
      nombrePalabras: trozos(`${s.nombre} ${s.en ?? ''}`),
      otras: trozos(`${s.categoria} ${s.sub ?? ''}`)
    }))
  if (categoria) return paquete
  const deCasa = [...SONIDOS_INCLUIDOS, ...listarSonidosPropios()].map((s) => ({ id: s.id, nombre: s.nombre, detalle: s.para, nombrePalabras: trozos(s.nombre), otras: trozos(s.para) }))
  return [...deCasa, ...paquete]
}

/** Los que tienen todas las palabras (o algo que se dice igual), mejores primero; sin ninguno, los que tienen alguna. */
export function buscarSonidos(consulta: string, categoria = '', limite = 25): { total: number; exactos: boolean; sonidos: SonidoEncontrado[] } {
  const palabras = trozos(consulta).filter((p) => !VACIAS.has(p))
  if (!palabras.length) {
    const r = buscarPaquete('', categoria, limite)
    return { total: r.total, exactos: true, sonidos: r.sonidos.map((s) => ({ id: s.id, nombre: s.nombre, detalle: `${s.categoria} · ${s.duracion.toFixed(1)} s` })) }
  }
  const buscadas = palabras.map((p) => ({ p, iguales: grupoDe(p).flatMap((g) => [g.en, ...g.es, ...(g.mas ?? [])]) }))
  const puntuados = candidatos(categoria)
    .map((c) => {
      let puntos = 0
      let halladas = 0
      for (const { p, iguales } of buscadas) {
        const n = c.nombrePalabras.some((x) => parecida(x, p)) ? 10
          : c.nombrePalabras.some((x) => p.length >= 4 && x.startsWith(p)) ? 8
            : c.otras.some((x) => parecida(x, p)) ? 6
              : iguales.some((y) => c.nombrePalabras.some((x) => parecida(x, y))) ? 5
                : iguales.some((y) => c.otras.some((x) => parecida(x, y))) ? 2 : 0
        if (n) halladas++
        puntos += n
      }
      return { c, puntos, halladas }
    })
    .filter((x) => x.halladas > 0)
  const todas = puntuados.filter((x) => x.halladas === palabras.length)
  const elegidos = (todas.length ? todas : puntuados).sort((a, b) => b.puntos - a.puntos)
  return { total: elegidos.length, exactos: todas.length > 0, sonidos: elegidos.slice(0, limite).map(({ c }) => ({ id: c.id, nombre: c.nombre, detalle: c.detalle })) }
}

/** Lo que se busca, en inglés, para «Sonidos con IA». */
export function enIngles(consulta: string): string {
  return [...new Set(trozos(consulta).filter((p) => !VACIAS.has(p)).map((p) => grupoDe(p)[0]?.en ?? p))].join(' ')
}

/** El resultado en palabras, para el agente. Sin ninguno que lo diga todo, mira también en el catálogo de «Sonidos con IA». */
export async function textoBuscarSonidos(consulta: string, categoria = ''): Promise<string> {
  const r = buscarSonidos(consulta, categoria)
  const partes: string[] = []
  if (r.total) {
    partes.push(
      `${r.exactos ? `${r.total} sonidos` : `Ninguno tiene todo lo que pides; ${r.total} se acercan`}${r.total > r.sonidos.length ? ` (los ${r.sonidos.length} mejores)` : ''}, con su id para anadir_sonido:\n` +
        r.sonidos.map((s) => `  ${s.id}: ${s.nombre} · ${s.detalle}`).join('\n')
    )
  } else partes.push(`No hay ningún sonido con «${consulta || categoria}» en la biblioteca.`)
  if (consulta.trim() && (!r.total || !r.exactos)) {
    const en = enIngles(consulta)
    if ((await estadoActualIA()).crear) {
      const ia = await buscarSonidosIA(en)
      partes.push(ia.ok ? `Con «Sonidos con IA» puedes crear uno (crear_sonido). ${ia.texto.split('\n').slice(0, 9).join('\n')}` : `Con «Sonidos con IA» puedes crear uno: crear_sonido con "pedido" («${en}», más concreto).`)
    } else partes.push('Si el usuario activa «Sonidos con IA» (Ajustes → Herramientas de video), podrás crear uno a medida.')
  }
  return partes.join('\n\n')
}
