import { tamLetraRotulo } from './entradaTexto'
import { estiloTexto, LIMITES_TAMANO, PISTAS_TEXTO, type Timeline, type TextoTL } from './timeline'

// Solo migramos rótulos que se pueden representar completos en la pista de texto.
// Una composición con iconos, efectos o seguimiento se conserva íntegra.
export function separarTitulos(tl: Timeline, medios: { id: string; ancho?: number }[], ancho: number, alto: number, solo?: string): Timeline {
  if (!tl.capas?.length || tl.pistas?.encima?.bloqueada || tl.pistas?.texto?.bloqueada ||
      tl.pistas?.encima?.oculta || tl.pistas?.texto?.oculta || !(ancho > 0 && alto > 0)) return tl
  const textos = [...tl.textos]
  const anchos = new Map(medios.map(m => [m.id, m.ancho]))
  const permitidos = new Set(['id', 'fuente', 'inicio', 'duracion', 'x', 'y', 'ancho', 'entrada', 'durEntrada', 'salida', 'durSalida', 'grafico', 'pista', 'giro'])
  const capas = tl.capas.filter(c => {
    const g = c.grafico
    if (!g || (solo && c.id !== solo) || (c.pista ?? 1) < 1 || Object.keys(c).some(k => !permitidos.has(k))) return true
    if (g.parte || g.capas || g.acento || g.ancho || g.sombra || g.elementos.length !== 1 || !g.fondo) return true
    const e = g.elementos[0]
    if (e.tipo !== 'texto' || e.caja || e.cursiva || e.anchoMax || e.contorno || !e.texto.trim() || !e.tamano) return true
    if ((c.entrada && c.entrada !== 'pop') || (c.salida && c.salida !== 'fundido' && c.salida !== 'encoger')) return true
    const w = anchos.get(c.fuente)
    if (!w || textos.some(t => t.id === c.id)) return true
    const tamano = e.tamano * c.ancho * ancho / w / tamLetraRotulo(ancho, alto)
    if (tamano < LIMITES_TAMANO[0] || tamano > LIMITES_TAMANO[1]) return true
    const ocupadas = new Set(textos.filter(t => t.inicio < c.inicio + c.duracion && c.inicio < t.inicio + t.duracion).map(t => t.pista ?? 1))
    let pista = 1
    while (ocupadas.has(pista)) pista++
    if (pista > PISTAS_TEXTO) return true
    const f = g.fondo
    const titulo: TextoTL = {
      id: c.id, inicio: c.inicio, duracion: c.duracion, posicion: 'centro', x: c.x, y: c.y,
      ...(pista > 1 ? { pista } : {}), texto: e.texto,
      ...estiloTexto({
        tamano, giro: c.giro, fuente: e.fuente, color: e.color, mayusculas: e.mayusculas,
        espaciado: e.espaciado, interlineado: e.interlinea, animacion: c.entrada, durEntrada: c.durEntrada, caja: f.color,
        salida: c.salida, durSalida: c.durSalida,
        placa: {
          color2: f.color2, angulo: f.angulo, opacidad: f.opacidad, peso: e.peso,
          radio: f.radio / e.tamano, margenX: g.margenX / e.tamano, margenY: g.margenY / e.tamano,
          borde: (f.borde ?? 0) / e.tamano, colorBorde: f.colorBorde
        }
      })
    }
    textos.push(titulo)
    return false
  })
  return capas.length === tl.capas.length ? tl : { ...tl, textos, capas }
}
