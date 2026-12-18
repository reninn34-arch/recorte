import { mkdirSync, realpathSync, renameSync, rmSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { buscarEstiloGrafico, graficoDeEstilo, letrasDeGrafico, textosDeEstilo } from '../../shared/estilografico'
import { capasPlanas, type Grafico } from '../../shared/grafico'
import { agregarABiblioteca, listarBiblioteca, rutaLetraBiblioteca } from '../bibliotecaletras'
import { carpetaVistasEstilos, guardarEstiloGrafico, leerEstilosGrafico, vistaDeEstilo } from '../estilosgraficos'
import { dibujarGrafico } from '../graficos'
import type { EstilosKit } from '../servidorgraficos'
import { sugerirRecursos } from '../recursos'

/**
 * La biblioteca de estilos de gráfico para el agente (`kit.py estilos`, por el servidor de gráficos): la misma que el
 * usuario ve en «Mis estilos» de Gráficos. El agente la mira primero; si un estilo sirve, lo pone con sus textos y la
 * marca, y si compone uno nuevo que sale bien, lo guarda.
 */

/** Un archivo dentro de la carpeta de trabajo (con los enlaces resueltos), o null. */
function dentroDeBase(base: string, rel: string): string | null {
  if (!rel || isAbsolute(rel)) return null
  try {
    const ruta = realpathSync(resolve(base, rel))
    const r = relative(base, ruta)
    return r && !r.startsWith('..') && !isAbsolute(r) ? ruta : null
  } catch {
    return null
  }
}

/** Los textos y las imágenes de un gráfico (los objetos mismos: cambiarlos cambia el gráfico). */
const piezas = (g: Grafico) => (g.capas?.length ? capasPlanas(g.capas) : g.elementos)

const ESCALA_VISTA = 0.5

export const estilosParaKit: EstilosKit = {
  sugerir: sugerirRecursos,
  ver: () => {
    const lista = leerEstilosGrafico()
    return {
      estilos: lista.map((e) => ({
        id: e.id,
        nombre: e.nombre,
        ...(e.para ? { para: e.para } : {}),
        textos: textosDeEstilo(e),
        colores_marca: Boolean(e.marca?.primary || e.marca?.secondary),
        logo: piezas(e.grafico).some((x) => x.tipo === 'imagen' && x.medio === 'logo'),
        ...(e.capa ? { capa: e.capa } : {})
      })),
      uso: lista.length
        ? 'Si uno sirve, ponlo: `kit.py estilos --poner "<nombre>" --textos "PALABRA|segunda" --marca "#hex,#hex" --logo entrada/logo.png --salida graficos/x.png`. Sus textos van en orden; los colores de su marca pasan a los de esta.'
        : 'Aún no hay estilos guardados: compón el gráfico con capas y, si sale bien, guárdalo con `kit.py estilos --guardar diseno.json --nombre "…" --para "…"`.'
    }
  },

  poner: ({ estilo, textos, marca, logo }) => {
    const lista = leerEstilosGrafico()
    const e = buscarEstiloGrafico(lista, estilo)
    if (!e) throw new Error(lista.length ? `No hay un estilo «${estilo}». Los que hay: ${lista.map((x) => x.nombre).join(', ')}.` : 'Aún no hay estilos guardados.')
    const g = graficoDeEstilo(e, { marca: { primary: marca?.[0], secondary: marca?.[1], ...(logo ? { logo } : {}) }, textos })
    if (!g) throw new Error('A ese estilo no le queda nada que se vea sin su logo: pásale --logo.')
    // El logo del estilo es el de esta marca (su ruta en la carpeta de trabajo).
    if (logo) for (const x of piezas(g)) if (x.tipo === 'imagen' && x.medio === 'logo') x.medio = logo
    // Sus letras de «Mis letras»: el kit las copia a su fuentes/ y las pone por archivo.
    const biblioteca = listarBiblioteca()
    const letras = letrasDeGrafico(g)
      .map((id) => biblioteca.find((l) => l.id === id))
      .filter((l) => l !== undefined)
      .map((l) => ({ id: l.id, ruta: rutaLetraBiblioteca(l), archivo: l.archivo }))
    return { nombre: e.nombre, grafico: g, ...(letras.length ? { letras } : {}), ...(e.capa ? { capa: e.capa } : {}) }
  },

  guardar: async ({ grafico, nombre, para, marca, logo, base }) => {
    const g = JSON.parse(JSON.stringify(grafico)) as Grafico
    delete g.parte
    // Sus letras por archivo pasan a «Mis letras» (y el estilo las usa por su id); su logo, al de cada marca.
    for (const x of piezas(g)) {
      if (x.tipo === 'texto' && x.fuente && /\.(ttf|otf)$/i.test(x.fuente)) {
        const ruta = dentroDeBase(base, x.fuente)
        const l = ruta ? agregarABiblioteca(ruta, x.peso ?? 400) : null
        if (!l) throw new Error(`No pude pasar la letra ${x.fuente} a «Mis letras».`)
        x.fuente = l.id
      }
      if (x.tipo === 'imagen' && logo && x.medio === logo) x.medio = 'logo'
    }
    // La vista previa, con el diseño tal cual (sus letras e imágenes por archivo de la carpeta de trabajo).
    mkdirSync(carpetaVistasEstilos(), { recursive: true })
    const provisional = join(carpetaVistasEstilos(), `nueva-${Date.now()}.png`)
    await dibujarGrafico(base, grafico, { imagenes: {}, escala: ESCALA_VISTA, base, salida: provisional })
    const hecho = guardarEstiloGrafico({ nombre, ...(para ? { para } : {}), grafico: g, ...(marca?.length ? { marca: { primary: marca[0], secondary: marca[1] } } : {}) })
    if (!hecho) {
      rmSync(provisional, { force: true })
      throw new Error('No pude guardar ese gráfico como estilo.')
    }
    renameSync(provisional, vistaDeEstilo(hecho.estilo.id))
    return { id: hecho.estilo.id, nombre: hecho.estilo.nombre, textos: textosDeEstilo(hecho.estilo), nota: 'Guardado: el usuario lo ve en «Mis estilos» de Gráficos y lo puede usar en cualquier proyecto.' }
  }
}
