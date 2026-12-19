import { tiemposAdornos } from '../../../shared/efectosTitulo'
import { CarrilClaves } from './CarrilClaves'
import { ColorBoton, coloresDelProyecto } from './ControlesTexto'
import { CurvaLibre } from './CurvaLibre'
import {
  COLOR_BRILLO,
  FUENTES_TEXTO,
  INTERLINEADO_TEXTO,
  LIMITE_BRILLO,
  cambiarTexto,
  bezierClaveTexto,
  cambiarTextoEn,
  claveCercana,
  moverClaveEnLista,
  curvaClaveTexto,
  LIMITE_TRAZO,
  ponerClaveTexto,
  quitarClaveTexto,
  sitioDeTexto,
  textoEn,
  type AlineacionTexto,
  type ClaveTL,
  type ParametroClaveTexto,
  type TextoTL,
  type Timeline
} from '../../../shared/timeline'
import type { Historial } from '../hooks/timeline'
import { porcentajeFino, ValorArrastrable } from './ValorArrastrable'
import { reanclarTexto, rotuloEnMonitor } from '../rotulos'

/**
 * El rombo de fotograma clave de un ajuste de un texto, con sus flechas a la clave anterior y a la siguiente (como el de
 * las capas y el de CapCut). ◆ pone (o quita) la clave en el cabezal con lo que vale ahí; luego, en otro momento, se
 * cambia y se mueve solo. En una clave con otra después, elige cómo va hasta ella.
 */
export function RomboTexto({
  t,
  params,
  nombre,
  dt,
  valor,
  timeline,
  historial,
  onBuscar
}: {
  t: TextoTL
  params: ParametroClaveTexto[]
  nombre: string
  dt: number
  /** Lo que vale cada parámetro en el cabezal (lo que guarda la clave nueva). */
  valor: () => Partial<Record<ParametroClaveTexto, number>>
  timeline: Timeline
  historial: Historial
  onBuscar: (t: number) => void
}) {
  const lista = clavesDeTexto(t, params)
  const aqui = claveCercana(lista, dt)
  const anterior = [...lista].reverse().find(x => x.f < (aqui?.f ?? dt))
  const siguiente = lista.find(x => x.f > (aqui?.f ?? dt))
  const n = nombre.toLowerCase()
  const bloqueado = textoBloqueado(t, timeline)
  return (
    <span className="ed-claves" onClick={(e) => e.preventDefault()}>
      {lista.length > 0 && (
        <button className="ed-clave-ir" disabled={!anterior} title="Ir a la clave anterior" aria-label={`Clave anterior de ${nombre}`} onClick={() => anterior && onBuscar(t.inicio + anterior.f)}>
          ‹
        </button>
      )}
      <button
        disabled={bloqueado}
        className={`ed-clave ${aqui ? 'is-on' : lista.length ? 'is-animado' : ''}`}
        aria-pressed={Boolean(aqui)}
        title={aqui ? `Quitar este fotograma clave de ${n}` : lista.length ? `Añadir un fotograma clave de ${n} en el cabezal` : `Animar ${n}: pone un fotograma clave en el cabezal. Mueve el cabezal, cámbialo y se anima solo.`}
        aria-label={aqui ? `Quitar la clave de ${nombre}` : `Poner una clave de ${nombre}`}
        onClick={() => {
          let nueva = timeline
          if (aqui) for (const p of params) nueva = quitarClaveTexto(nueva, t.id, p, aqui.f)
          else {
            const v = valor()
            for (const p of params) nueva = ponerClaveTexto(nueva, t.id, p, dt, v[p] ?? 0)
          }
          historial.aplicar(nueva)
        }}
      >
        ◆
      </button>
      {lista.length > 0 && (
        <button className="ed-clave-ir" disabled={!siguiente} title="Ir a la clave siguiente" aria-label={`Clave siguiente de ${nombre}`} onClick={() => siguiente && onBuscar(t.inicio + siguiente.f)}>
          ›
        </button>
      )}
      {aqui && siguiente && (
        <CurvaLibre key={`${t.id}:${nombre}:${aqui.f}`} nombre={nombre} bezier={aqui.bezier} curva={aqui.curva} bloqueado={bloqueado}
          onCambio={forma => {
            let nueva = timeline
            for (const p of params) {
              if (!t.claves?.[p]?.some(k => k.f === aqui.f)) continue
              nueva = typeof forma === 'string'
                ? curvaClaveTexto(nueva, t.id, p, aqui.f, forma)
                : bezierClaveTexto(nueva, t.id, p, aqui.f, forma)
            }
            historial.aplicar(nueva)
          }} />
      )}
    </span>
  )
}

/**
 * El estilo fino de un rótulo en el inspector: alineación, mayúsculas, espaciado, opacidad, giro y, sin caja, su
 * contorno y su sombra. Todo se ve igual en el monitor y en el MP4.
 */
const textoBloqueado = (t: TextoTL, timeline: Timeline) => Boolean(t.bloqueado || timeline.pistas?.texto?.bloqueada)

function clavesDeTexto(t: TextoTL, params: ParametroClaveTexto[]): ClaveTL[] {
  if (params.length === 1) return t.claves?.[params[0]] ?? []
  // X e Y pueden tener tiempos distintos. Un rombo compartido mueve los ejes que coinciden.
  const porTiempo = new Map<number, ClaveTL>()
  for (const p of params) for (const k of t.claves?.[p] ?? []) {
    if (!porTiempo.has(k.f)) porTiempo.set(k.f, k)
  }
  return [...porTiempo.values()].sort((a, b) => a.f - b.f)
}

const pistasTexto: [string, ParametroClaveTexto[]][] = [
  ['Posición', ['x', 'y']], ['Tamaño', ['tamano']], ['Giro', ['giro']], ['Opacidad', ['opacidad']]
]

export function CarrilesTexto({ texto: t, timeline, historial, tiempo, cuadro, onBuscar }: Omit<PropsTexto, 'deslizar' | 'empezarAjuste'> & { cuadro: number }) {
  if (!t.claves) return null
  return <div className="ed-claves-texto">
    {pistasTexto.map(([nombre, params]) => {
      const claves = clavesDeTexto(t, params)
      if (!claves.length) return null
      return <div key={nombre}>
        <span>{nombre} · {claves.length}</span>
        <CarrilClaves cuadro={cuadro} claves={claves} desde={0} hasta={t.duracion} cabezal={tiempo - t.inicio}
          nombre={nombre + ' del texto'} bloqueado={textoBloqueado(t, timeline)} onIr={f => onBuscar(t.inicio + f)}
          onMover={(de, a) => {
            const editadas = { ...t.claves }
            for (const p of params) {
              const lista = editadas[p]
              if (lista?.some(k => k.f === de)) editadas[p] = moverClaveEnLista(lista, de, a)
            }
            historial.aplicar(cambiarTexto(timeline, t.id, { claves: editadas }))
          }}
          onQuitar={f => {
            let nueva = timeline
            for (const p of params) if (t.claves?.[p]?.some(k => k.f === f)) nueva = quitarClaveTexto(nueva, t.id, p, f)
            historial.aplicar(nueva)
          }} />
      </div>
    })}
  </div>
}

interface PropsTexto {
  texto: TextoTL
  timeline: Timeline
  historial: Historial
  deslizar: (nueva: Timeline) => void
  empezarAjuste: () => void
  /** El cabezal (segundo de la timeline): lo que tiene fotogramas clave se ve y se cambia ahí. */
  tiempo: number
  onBuscar: (t: number) => void
}

export function PosicionTextoInspector({ texto: t, timeline, historial, deslizar, empezarAjuste, tiempo, onBuscar }: PropsTexto) {
  const dt = Math.min(t.duracion, Math.max(0, tiempo - t.inicio))
  const ahora = textoEn(t, dt)
  const sitio = sitioDeTexto(ahora)
  // Medir el anclaje solo al editar, sin forzar el cálculo del diseño durante la reproducción.
  const ancla = () => typeof ahora.x === 'number' && typeof ahora.y === 'number'
    ? sitio : reanclarTexto(ahora, ahora.alineacion, rotuloEnMonitor(t.id)) ?? sitio
  return (
    <div className="ed-coordenadas">
      <div className="tl-ajuste-nombre">
        Posición libre
        <RomboTexto t={t} params={['x', 'y']} nombre="Sitio" dt={dt} valor={ancla} timeline={timeline} historial={historial} onBuscar={onBuscar} />
      </div>
      {(['x', 'y'] as const).map(eje => {
        const animado = Boolean(t.claves?.[eje]?.length)
        return (
          <div className="tl-ajuste aj en-linea" key={eje}>
            <span>{eje.toUpperCase()}
              <ValorArrastrable nombre={`Posición ${eje.toUpperCase()} del texto`} valor={sitio[eje]}
                min={animado ? -0.5 : 0} max={animado ? 1.5 : 1} paso={0.001} formato={porcentajeFino} desactivado={textoBloqueado(t, timeline)}
                onEmpezar={empezarAjuste}
                onCambio={v => deslizar(cambiarTextoEn(timeline, t.id, {
                  ...(typeof ahora.x === 'number' && typeof ahora.y === 'number' ? {} : ancla()),
                  [eje]: v
                }, dt))} />
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function EstiloTexto({ texto: t, timeline, historial, deslizar, empezarAjuste, tiempo, onBuscar }: PropsTexto) {
  const dt = Math.min(t.duracion, Math.max(0, tiempo - t.inicio))
  /** El texto como está en el cabezal (con sus claves). */
  const ahora = textoEn(t, dt)
  const cambiar = (cambio: Partial<TextoTL>) => cambiarTexto(timeline, t.id, cambio)
  /** Lo que puede tener claves (sitio, tamaño, giro, opacidad) se cambia en la clave del cabezal si la tiene. */
  const cambiarAhora = (cambio: Partial<TextoTL>) => cambiarTextoEn(timeline, t.id, cambio, dt)
  /** Alinear (o girar) necesita un punto de anclaje: el texto se queda donde se ve y pasa a tener sitio propio. */
  const alinear = (a: AlineacionTexto | undefined) => {
    const donde = reanclarTexto({ ...ahora, alineacion: t.alineacion }, a, rotuloEnMonitor(t.id))
    if (!donde) return
    historial.aplicar(cambiarTextoEn(timeline, t.id, { ...donde, alineacion: a }, dt))
  }
  const libre = typeof t.x === 'number'
  /**
   * Un ajuste del texto: su nombre (con ‹ ◆ › si se anima) y su número, que se arrastra o se escribe y tiene ↺ para
   * volver a su valor de siempre.
   */
  const ajuste = (
    nombre: string,
    valor: number,
    min: number,
    max: number,
    paso: number,
    formato: (v: number) => string,
    alCambiar: (v: number) => Timeline,
    porDefecto: number,
    titulo?: string,
    clave?: { params: ParametroClaveTexto[]; valor: () => Partial<Record<ParametroClaveTexto, number>> }
  ) => (
    <div className={`tl-ajuste aj en-linea ${clave ? 'con-claves' : ''}`} title={titulo}>
      <span>
        <span className="tl-ajuste-nombre">
          {nombre}
          {clave && <RomboTexto t={t} params={clave.params} nombre={nombre} dt={dt} valor={clave.valor} timeline={timeline} historial={historial} onBuscar={onBuscar} />}
        </span>
        <ValorArrastrable nombre={nombre} valor={valor} min={min} max={max} paso={paso} formato={formato} porDefecto={porDefecto} desactivado={Boolean(clave) && textoBloqueado(t, timeline)} onEmpezar={empezarAjuste} onCambio={(v) => deslizar(alCambiar(v))} />
      </span>
    </div>
  )

  const tiempos = tiemposAdornos(t)
  const trazoElegido = t.contorno !== undefined || t.sombra !== undefined
  return (
    <>
      <div className="ed-campo" role="group" aria-label="Alineación">
        <span>Alinear</span>
        <div className="ed-opciones">
          {(
            [
              [undefined, 'Centro', 'Las líneas centradas'],
              ['izquierda', 'Izquierda', 'Las líneas a la izquierda: el texto se ancla por su borde izquierdo'],
              ['derecha', 'Derecha', 'Las líneas a la derecha: el texto se ancla por su borde derecho']
            ] as const
          ).map(([a, nombre, titulo]) => (
            <button key={nombre} className={`chip ${t.alineacion === a ? 'is-on' : ''}`} title={titulo} aria-pressed={t.alineacion === a} onClick={() => t.alineacion !== a && alinear(a)}>
              {nombre}
            </button>
          ))}
        </div>
      </div>
      <label className="tl-check" title="Todo en mayúsculas (lo escrito no cambia)">
        <input type="checkbox" checked={t.mayusculas === true} onChange={(e) => historial.aplicar(cambiar({ mayusculas: e.target.checked }))} />
        <span>MAYÚSCULAS</span>
      </label>
      {ajuste('Espaciado', t.espaciado ?? 0, -0.1, 0.5, 0.01, (v) => `${Math.round(v * 100)}`, (v) => cambiar({ espaciado: v }), 0, 'El espacio entre letras')}
      {ajuste('Interlineado', t.interlineado ?? INTERLINEADO_TEXTO, 0.7, 2.5, 0.05, (v) => v.toFixed(2), (v) => cambiar({ interlineado: v }), INTERLINEADO_TEXTO, 'El espacio entre líneas')}
      {ajuste('Opacidad', ahora.opacidad ?? 1, 0, 1, 0.01, (v) => `${Math.round(v * 100)} %`, (v) => cambiarAhora({ opacidad: v }), 1, undefined, {
        params: ['opacidad'],
        valor: () => ({ opacidad: ahora.opacidad ?? 1 })
      })}
      {ajuste(
        'Giro',
        ahora.giro ?? 0,
        -180,
        180,
        1,
        (v) => `${Math.round(v)}°`,
        (v) => {
          // Sin sitio propio, primero lo toma (donde se ve): gira sobre él.
          const donde = libre ? {} : (reanclarTexto(ahora, undefined, rotuloEnMonitor(t.id)) ?? {})
          return cambiarAhora({ ...donde, giro: v })
        },
        0,
        'También se gira arrastrando el tirador redondo de arriba en el monitor',
        { params: ['giro'], valor: () => ({ giro: ahora.giro ?? 0 }) }
      )}

      <span className="ed-seccion">Efectos de tarjeta</span>
      <label className="tl-check">
        <input type="checkbox" checked={!!t.confeti} onChange={ev => historial.aplicar(cambiar({ confeti: ev.target.checked ? 19 : undefined }))} />
        Confeti en movimiento
      </label>
      {t.confeti ? <>
        {ajuste('Partículas', t.confeti, 1, 64, 1, String, confeti => cambiar({ confeti }), 19)}
        {ajuste('Vuelo', tiempos.vuelo, 0.1, 5, 0.01, v => v.toFixed(2) + ' s', durConfeti => cambiar({ durConfeti }), 0.92)}
      </> : null}
      <label className="tl-check">
        <input type="checkbox" checked={!!t.barrido} onChange={ev => historial.aplicar(cambiar({ barrido: ev.target.checked ? 0.42 : undefined }))} />
        Barrido de luz
      </label>
      {t.barrido ? <>
        {ajuste('Intensidad', t.barrido, 0.01, 1, 0.01, v => Math.round(v * 100) + '%', barrido => cambiar({ barrido }), 0.42)}
        {ajuste('Comienza', tiempos.inicio, 0, Math.max(0.01, t.duracion - 0.05), 0.01, v => v.toFixed(2) + ' s', inicioBarrido => cambiar({ inicioBarrido }), 0)}
        {ajuste('Barrido', tiempos.paso, 0.1, 5, 0.01, v => v.toFixed(2) + ' s', durBarrido => cambiar({ durBarrido }), 0.47)}
      </> : null}
      {t.animacion === 'pop' && ajuste('Rebote', t.durEntrada ?? 0.24, 0.1, 2, 0.01, v => v.toFixed(2) + ' s', v => cambiar({ durEntrada: v }), 0.24)}
      {t.animacion === 'trama' && <>
        <span className="ed-seccion">Trama de puntos</span>
        <span className="tl-dim">Separa el texto con Enter. La última línea será el titular.</span>
        {ajuste('Duración', t.durEntrada ?? 0.9, 0.1, 2, 0.01, v => v.toFixed(2) + ' s', durEntrada => cambiar({ durEntrada }), 0.9)}
        {ajuste('Densidad', t.densidadPuntos ?? 15, 7, 26, 1, String, densidadPuntos => cambiar({ densidadPuntos }), 15)}
        <ColorBoton titulo="Color de la trama" valor={t.colorClave ?? '#32b5ff'} colores={coloresDelProyecto(timeline)}
          onCambio={colorClave => historial.aplicar(cambiar({ colorClave }))}/>
      </>}
      {t.animacion === 'ola' && <>
        <span className="ed-seccion">Ola de letras</span>
        {ajuste('Duración', t.durEntrada ?? 1.2, 0.1, 2, 0.01, v => v.toFixed(2) + ' s', durEntrada => cambiar({ durEntrada }), 1.2)}
        {ajuste('Altura', t.alturaOla ?? 0.65, -2, 2, 0.01, v => v.toFixed(2) + ' em', alturaOla => cambiar({ alturaOla }), 0.65)}
        {ajuste('Desenfoque', t.desenfoqueOla ?? 0.16, 0, 0.5, 0.01, v => v.toFixed(2) + ' em', desenfoqueOla => cambiar({ desenfoqueOla }), 0.16)}
      </>}
      {(t.animacion === 'ola' || t.animacion === 'trama' || t.texto.includes('*') || t.fuenteClave) && t.animacion !== 'maquina' && t.animacion !== 'pintar' && (
        <label className="tl-dim">{t.animacion === 'trama' ? 'Fuente de apoyo' : 'Fuente para *palabras destacadas*'}
          <select value={t.fuenteClave ?? ''} onChange={e => historial.aplicar(cambiar({ fuenteClave: e.target.value || undefined }))}>
            <option value="">La del título</option>
            {Object.entries(FUENTES_TEXTO).map(([id, f]) => <option key={id} value={id}>{f.nombre}</option>)}
          </select>
        </label>
      )}
      {!t.sinCaja && t.caja && (
        <>
          <span className="ed-seccion">Fondo del título</span>
          <div className="ed-fila-color">
            <label className="tl-check"><input type="checkbox" checked={!!t.placa?.color2}
              onChange={ev => historial.aplicar(cambiar({ placa: { ...t.placa, color2: ev.target.checked ? '#ffffff' : undefined } }))} />Degradado</label>
            {t.placa?.color2 && <ColorBoton titulo="Segundo color" valor={t.placa.color2} colores={coloresDelProyecto(timeline)}
              onCambio={color2 => historial.aplicar(cambiar({ placa: { ...t.placa, color2 } }))} />}
          </div>
          {t.placa?.color2 && ajuste('Ángulo', t.placa.angulo ?? 90, -360, 360, 1, v => v + '°', angulo => cambiar({ placa: { ...t.placa, angulo } }), 90)}
          {ajuste('Opacidad del fondo', t.placa?.opacidad ?? 1, 0, 1, 0.01, v => Math.round(v * 100) + '%', opacidad => cambiar({ placa: { ...t.placa, opacidad } }), 1)}
          {ajuste('Esquinas', t.placa?.radio ?? 0.3, 0, 2, 0.01, v => v.toFixed(2), radio => cambiar({ placa: { ...t.placa, radio } }), 0.3)}
          {ajuste('Luz del borde', t.placa?.halo ?? 0, 0, 1, 0.01, v => Math.round(v * 100) + '%', halo => cambiar({ placa: { ...t.placa, halo } }), 0)}
          {ajuste('Margen lateral', t.placa?.margenX ?? 0.6, 0, 5, 0.05, v => v.toFixed(2), margenX => cambiar({ placa: { ...t.placa, margenX } }), 0.6)}
          {ajuste('Margen vertical', t.placa?.margenY ?? 0.25, 0, 5, 0.05, v => v.toFixed(2), margenY => cambiar({ placa: { ...t.placa, margenY } }), 0.25)}
          <div className="ed-fila-color">
            {ajuste('Borde', t.placa?.borde ?? 0, 0, 0.3, 0.005, v => v.toFixed(3), borde => cambiar({ placa: { ...t.placa, borde } }), 0)}
            <ColorBoton titulo="Color del borde" valor={t.placa?.colorBorde ?? '#ffffff'} colores={coloresDelProyecto(timeline)}
              onCambio={colorBorde => historial.aplicar(cambiar({ placa: { ...t.placa, colorBorde } }))} />
          </div>
        </>
      )}
      {t.sinCaja && (
        <>
          <span className="ed-seccion">Contorno, sombra y brillo</span>
          {!trazoElegido && <span className="tl-dim">Ahora lleva el halo oscuro de siempre. Mueve el contorno o la sombra para elegirlos tú.</span>}
          <div className="ed-fila-color">
            {ajuste('Contorno', t.contorno ?? 0, 0, LIMITE_TRAZO, 0.005, (v) => (v ? `${Math.round(v * 100)}` : 'no'), (v) => cambiar({ contorno: v, ...(t.sombra === undefined ? { sombra: 0 } : {}) }), 0, 'El grosor del borde de la letra')}
            <ColorBoton
              titulo="Color del contorno"
              valor={t.colorContorno ?? '#000000'}
              colores={coloresDelProyecto(timeline)}
              onCambio={(c) => historial.aplicar(cambiar({ colorContorno: c, ...(t.contorno === undefined ? { contorno: 0.06, sombra: t.sombra ?? 0 } : {}) }))}
            />
          </div>
          <div className="ed-fila-color">
            {ajuste('Sombra', t.sombra ?? 0, 0, LIMITE_TRAZO, 0.005, (v) => (v ? `${Math.round(v * 100)}` : 'no'), (v) => cambiar({ sombra: v, ...(t.contorno === undefined ? { contorno: 0 } : {}) }), 0, 'Lo que se separa la sombra (abajo a la derecha)')}
            <ColorBoton
              titulo="Color de la sombra"
              valor={t.colorSombra ?? '#000000'}
              colores={coloresDelProyecto(timeline)}
              onCambio={(c) => historial.aplicar(cambiar({ colorSombra: c, ...(t.sombra === undefined ? { sombra: 0.06, contorno: t.contorno ?? 0 } : {}) }))}
            />
          </div>
          <div className="ed-fila-color">
            {ajuste('Brillo', t.brillo ?? 0, 0, LIMITE_BRILLO, 0.01, (v) => (v ? `${Math.round(v * 100)}` : 'no'), (v) => cambiar({ brillo: v || undefined }), 0, 'Un brillo de color alrededor de la letra (como el neón)')}
            <ColorBoton
              titulo="Color del brillo"
              valor={t.colorBrillo ?? COLOR_BRILLO}
              colores={coloresDelProyecto(timeline)}
              onCambio={(c) => historial.aplicar(cambiar({ colorBrillo: c, ...(t.brillo ? {} : { brillo: 0.15 }) }))}
            />
          </div>
          {trazoElegido && (
            <button className="btn small ghost" onClick={() => historial.aplicar(cambiar({ contorno: undefined, sombra: undefined, colorContorno: undefined, colorSombra: undefined }))}>
              Volver al halo de siempre
            </button>
          )}
        </>
      )}
    </>
  )
}
