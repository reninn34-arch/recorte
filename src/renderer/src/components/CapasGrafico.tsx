import { DESENFOQUE_CRISTAL, normalizarGrafico, type CapaGrafico, type EntradaParte, type Grafico, hayCapaVisible } from '../../../shared/grafico'
import type { MedioProyecto } from '../../../shared/types'
import { Icon } from '../Icons'

/** Una capa dentro de la lista (con las de los grupos): su camino de índices desde arriba. */
type Ruta = number[]

/** Las capas con un cambio en la capa de `ruta` (sin tocar las demás). */
function conCambio(capas: CapaGrafico[], ruta: Ruta, cambio: (c: CapaGrafico) => CapaGrafico | null): CapaGrafico[] {
  const [i, ...resto] = ruta
  const r: CapaGrafico[] = []
  capas.forEach((c, j) => {
    if (j !== i) r.push(c)
    else if (!resto.length) {
      const nueva = cambio(c)
      if (nueva) r.push(nueva)
    } else if (c.tipo === 'grupo') r.push({ ...c, capas: conCambio(c.capas, resto, cambio) })
    else r.push(c)
  })
  return r
}

/** Las capas con la de `ruta` cambiada de sitio con su vecina (dentro de su grupo). */
function conMovida(capas: CapaGrafico[], ruta: Ruta, d: -1 | 1): CapaGrafico[] {
  if (ruta.length > 1) {
    const [i, ...resto] = ruta
    return capas.map((c, j) => (j === i && c.tipo === 'grupo' ? { ...c, capas: conMovida(c.capas, resto, d) } : c))
  }
  const i = ruta[0]
  const j = i + d
  if (j < 0 || j >= capas.length) return capas
  const l = [...capas]
  ;[l[i], l[j]] = [l[j], l[i]]
  return l
}

const ENTRADAS: { id: EntradaParte; nombre: string }[] = [
  { id: 'pop', nombre: 'Pop' },
  { id: 'fundido', nombre: 'Fundido' },
  { id: 'izquierda', nombre: 'Desde la izquierda' },
  { id: 'derecha', nombre: 'Desde la derecha' },
  { id: 'arriba', nombre: 'Desde arriba' },
  { id: 'abajo', nombre: 'Desde abajo' }
]

/** Las capas sin los grupos que quedaron vacíos. */
function sinVacios(capas: CapaGrafico[]): CapaGrafico[] {
  return capas.flatMap((c): CapaGrafico[] => {
    if (c.tipo !== 'grupo') return [c]
    const dentro = sinVacios(c.capas)
    return dentro.length ? [{ ...c, capas: dentro }] : []
  })
}

const NOMBRE: Record<CapaGrafico['tipo'], string> = { forma: 'Forma', texto: 'Texto', imagen: 'Imagen', grupo: 'Grupo' }

/**
 * Un gráfico por capas (como un gráfico esencial de Premiere): la lista de sus capas, de arriba (la que se ve encima)
 * abajo, y en cada una lo que se cambia de ella: el texto, los colores, el cristal, el brillo, la sombra y su sitio.
 */
export function CapasGrafico({
  grafico,
  letras,
  imagenes,
  hayLogo,
  onCambiar
}: {
  grafico: Grafico
  letras: { id: string; nombre: string }[]
  imagenes: MedioProyecto[]
  hayLogo: boolean
  onCambiar: (g: Grafico) => void
}) {
  const capas = grafico.capas ?? []
  // Animado por partes: cada capa de arriba del todo es su capa del video, así que esas no se cambian de sitio ni se quitan.
  const porPartes = Boolean(grafico.parte)
  const cambiar = (ruta: Ruta, c: Partial<CapaGrafico>) => onCambiar({ ...grafico, capas: conCambio(capas, ruta, (x) => ({ ...x, ...c }) as CapaGrafico) })
  const sinLa = (ruta: Ruta) => ({ ...grafico, capas: conCambio(capas, ruta, () => null) })
  // Quitar una capa vale si el gráfico sigue siendo válido y no se queda sin nada que se vea (contando lo que oculta un
  // grupo); un grupo vacío se va con ella.
  const sePuedeQuitar = (ruta: Ruta) => {
    // Lo que queda, tal como se dibuja (sin los textos vacíos que el normalizador quita).
    const queda = normalizarGrafico(sinLa(ruta))
    return queda !== null && (!hayCapaVisible(normalizarGrafico(grafico)?.capas ?? []) || hayCapaVisible(queda.capas ?? []))
  }
  const quitar = (ruta: Ruta) => {
    if (sePuedeQuitar(ruta)) onCambiar({ ...grafico, capas: sinVacios(sinLa(ruta).capas) })
  }
  const mover = (ruta: Ruta, d: -1 | 1) => onCambiar({ ...grafico, capas: conMovida(capas, ruta, d) })
  const numero = (v: string, d: number) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d)

  const deslizador = (etiqueta: string, valor: number | undefined, poner: (v: number | undefined) => void, max = 1, paso = 0.05) => (
    <label className="pz-campo">
      <span>{etiqueta}</span>
      <input type="range" min={0} max={max} step={paso} value={valor ?? 0} onChange={(x) => poner(Number(x.target.value) || undefined)} />
    </label>
  )

  const fila = (c: CapaGrafico, ruta: Ruta, hermanas: number, hondura: number): React.JSX.Element => {
    const i = ruta[ruta.length - 1]
    return (
      <div key={ruta.join('-')} className="gr-elemento" style={hondura ? { marginLeft: 12 * hondura } : undefined}>
        <div className="gr-cabeza">
          <span>{c.nombre || `${NOMBRE[c.tipo]} ${i + 1}`}</span>
          <span className="gr-acciones">
            <button className={`chip ${c.oculta ? '' : 'is-on'}`} title={c.oculta ? 'Mostrar' : 'Ocultar'} onClick={() => cambiar(ruta, { oculta: c.oculta ? undefined : true })}>
              <Icon name={c.oculta ? 'ojo-no' : 'ojo'} size={12} />
            </button>
            {/* La lista va de la de encima a la de abajo: «subir» la pone más arriba (encima de la otra). */}
            {!(porPartes && hondura === 0) && (
              <>
                <button className="chip" title="Encima" disabled={i === hermanas - 1} onClick={() => mover(ruta, 1)}>
                  ↑
                </button>
                <button className="chip" title="Debajo" disabled={i === 0} onClick={() => mover(ruta, -1)}>
                  ↓
                </button>
                <button className="chip" title="Quitar" disabled={!sePuedeQuitar(ruta)} onClick={() => quitar(ruta)}>
                  <Icon name="trash" size={12} />
                </button>
              </>
            )}
          </span>
        </div>
        {c.tipo === 'texto' && (
          <>
            <textarea className="tl-texto-input gr-texto" rows={Math.min(4, c.texto.split('\n').length)} value={c.texto} onChange={(x) => cambiar(ruta, { texto: x.target.value })} />
            <div className="gr-fila">
              <label className="pz-campo">
                <span>Tamaño</span>
                <input className="tl-texto-input" type="number" min={8} max={600} value={c.tamano} onChange={(x) => cambiar(ruta, { tamano: numero(x.target.value, c.tamano) })} />
              </label>
              <label className="pz-campo">
                <span>Color</span>
                <input type="color" className="tl-color" value={c.color} onChange={(x) => cambiar(ruta, { color: x.target.value })} />
              </label>
              <label className="pz-campo">
                <span>Degradado</span>
                <span className="pz-color">
                  <input type="checkbox" checked={Boolean(c.color2)} onChange={(x) => cambiar(ruta, { color2: x.target.checked ? '#ffffff' : undefined, angulo: x.target.checked ? 90 : undefined })} />
                  {c.color2 && <input type="color" className="tl-color" value={c.color2} onChange={(x) => cambiar(ruta, { color2: x.target.value })} />}
                </span>
              </label>
            </div>
            <div className="gr-fila">
              <label className="pz-campo">
                <span>Letra</span>
                <select value={c.fuente ?? 'normal'} onChange={(x) => cambiar(ruta, { fuente: x.target.value === 'normal' ? undefined : x.target.value })}>
                  {letras.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="pz-campo">
                <span>Grosor</span>
                <select value={c.peso} onChange={(x) => cambiar(ruta, { peso: Number(x.target.value) })}>
                  <option value={400}>Normal</option>
                  <option value={600}>Media</option>
                  <option value={700}>Negrita</option>
                  <option value={900}>Negra</option>
                </select>
              </label>
            </div>
          </>
        )}
        {c.tipo === 'forma' && (
          <>
            <div className="gr-fila">
              <label className="pz-campo">
                <span>Relleno</span>
                <span className="pz-color">
                  <input
                    type="checkbox"
                    checked={Boolean(c.relleno)}
                    disabled={Boolean(c.relleno) && !c.borde && !c.cristal}
                    title={c.relleno && !c.borde && !c.cristal ? 'Una forma sin borde ni cristal necesita relleno' : undefined}
                    onChange={(x) => cambiar(ruta, { relleno: x.target.checked ? '#ffffff' : undefined, relleno2: undefined })}
                  />
                  {c.relleno && <input type="color" className="tl-color" value={c.relleno} onChange={(x) => cambiar(ruta, { relleno: x.target.value })} />}
                </span>
              </label>
              {c.relleno && (
                <label className="pz-campo">
                  <span>Degradado</span>
                  <span className="pz-color">
                    <input type="checkbox" checked={Boolean(c.relleno2)} onChange={(x) => cambiar(ruta, { relleno2: x.target.checked ? '#000000' : undefined, angulo: x.target.checked ? 90 : undefined })} />
                    {c.relleno2 && <input type="color" className="tl-color" value={c.relleno2} onChange={(x) => cambiar(ruta, { relleno2: x.target.value })} />}
                  </span>
                </label>
              )}
              <label className="pz-campo">
                <span>Cristal</span>
                <span className="pz-color">
                  <input
                    type="checkbox"
                    checked={Boolean(c.cristal)}
                    disabled={Boolean(c.cristal) && !c.relleno && !c.borde}
                    title={c.cristal && !c.relleno && !c.borde ? 'Una forma sin relleno ni borde necesita el cristal' : undefined}
                    onChange={(x) => cambiar(ruta, { cristal: x.target.checked ? { tinte: '#ffffff', opacidad: 0.35 } : undefined })}
                  />
                  {c.cristal && <input type="color" className="tl-color" value={c.cristal.tinte} onChange={(x) => cambiar(ruta, { cristal: { ...c.cristal!, tinte: x.target.value } })} />}
                </span>
              </label>
            </div>
            {c.cristal && deslizador('Tinte del cristal', c.cristal.opacidad ?? 0.35, (v) => cambiar(ruta, { cristal: { ...c.cristal!, opacidad: v ?? 0 } }))}
            {/* Cuánto desenfoca el video que tiene detrás (px de diseño; sin poner, 24). En 0, deja verlo nítido. */}
            {c.cristal && deslizador('Desenfoca lo de detrás', c.cristal.desenfoque ?? DESENFOQUE_CRISTAL, (v) => cambiar(ruta, { cristal: { ...c.cristal!, desenfoque: v ?? 0 } }), 60, 1)}
            <div className="gr-fila">
              <label className="pz-campo">
                <span>Ancho</span>
                <input className="tl-texto-input" type="number" min={1} max={8000} value={c.ancho} onChange={(x) => cambiar(ruta, { ancho: numero(x.target.value, c.ancho) })} />
              </label>
              <label className="pz-campo">
                <span>Alto</span>
                <input className="tl-texto-input" type="number" min={1} max={8000} value={c.alto} onChange={(x) => cambiar(ruta, { alto: numero(x.target.value, c.alto) })} />
              </label>
            </div>
            <div className="gr-fila">
              {deslizador('Brillo por dentro', c.brilloDentro, (v) => cambiar(ruta, { brilloDentro: v, colorBrilloDentro: v ? (c.colorBrilloDentro ?? '#ffffff') : undefined }))}
              {c.brilloDentro !== undefined && <input type="color" className="tl-color" value={c.colorBrilloDentro ?? '#ffffff'} onChange={(x) => cambiar(ruta, { colorBrilloDentro: x.target.value })} />}
            </div>
          </>
        )}
        {c.tipo === 'imagen' && (
          <div className="gr-fila">
            <label className="pz-campo">
              <span>Imagen</span>
              <select value={c.medio} onChange={(x) => cambiar(ruta, { medio: x.target.value })}>
                {hayLogo && <option value="logo">El logo de la marca</option>}
                {imagenes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="pz-campo">
              <span>Alto</span>
              <input className="tl-texto-input" type="number" min={8} max={1600} value={c.alto} onChange={(x) => cambiar(ruta, { alto: numero(x.target.value, c.alto) })} />
            </label>
          </div>
        )}
        <div className="gr-fila">
          {deslizador('Brillo', c.brillo, (v) => cambiar(ruta, { brillo: v, colorBrillo: v ? (c.colorBrillo ?? '#ffffff') : undefined }))}
          {c.brillo !== undefined && <input type="color" className="tl-color" value={c.colorBrillo ?? '#ffffff'} onChange={(x) => cambiar(ruta, { colorBrillo: x.target.value })} />}
        </div>
        <div className="gr-fila">
          {deslizador('Sombra', c.sombra, (v) => cambiar(ruta, { sombra: v, colorSombra: v ? (c.colorSombra ?? '#000000') : undefined }))}
          {deslizador('Opacidad', c.opacidad ?? 1, (v) => cambiar(ruta, { opacidad: v === undefined ? 0 : v >= 0.995 ? undefined : v }))}
        </div>
        <div className="gr-fila">
          <label className="pz-campo">
            <span>X</span>
            <input className="tl-texto-input" type="number" value={c.x} onChange={(x) => cambiar(ruta, { x: numero(x.target.value, c.x) })} />
          </label>
          <label className="pz-campo">
            <span>Y</span>
            <input className="tl-texto-input" type="number" value={c.y} onChange={(x) => cambiar(ruta, { y: numero(x.target.value, c.y) })} />
          </label>
          <label className="pz-campo">
            <span>Giro</span>
            <input className="tl-texto-input" type="number" min={-360} max={360} value={c.giro ?? 0} onChange={(x) => cambiar(ruta, { giro: numero(x.target.value, 0) || undefined })} />
          </label>
        </div>
        {hondura === 0 && !porPartes && capas.length > 1 && (
          <div className="gr-fila">
            <label className="pz-campo">
              <span>Entra</span>
              <select value={c.entrada ?? ''} onChange={(x) => cambiar(ruta, { entrada: (x.target.value || undefined) as EntradaParte | undefined })}>
                <option value="">Con el gráfico</option>
                {ENTRADAS.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="pz-campo">
              <span>Después de (s)</span>
              <input className="tl-texto-input" type="number" min={0} max={10} step={0.05} value={c.retraso ?? 0} onChange={(x) => cambiar(ruta, { retraso: numero(x.target.value, 0) || undefined })} />
            </label>
          </div>
        )}
        {c.tipo === 'grupo' && [...c.capas.keys()].reverse().map((j) => fila(c.capas[j], [...ruta, j], c.capas.length, hondura + 1))}
      </div>
    )
  }

  return (
    <>
      <p className="tl-dim">
        Capas de {grafico.lienzo?.ancho ?? 0} × {grafico.lienzo?.alto ?? 0}. La de arriba de la lista es la que se ve encima.
      </p>
      {[...capas.keys()].reverse().map((i) => fila(capas[i], [i], capas.length, 0))}
    </>
  )
}
