import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Icon } from '../Icons'
import { ReportarFallo } from './ReportarFallo'

/**
 * Si una pantalla falla al dibujarse, React la quita entera y queda en blanco. Esto la reemplaza por un aviso con salida:
 * intentarlo otra vez, volver al inicio o reportarlo. Lo de fuera (la barra, el guardado) sigue vivo.
 */
interface Props {
  children: ReactNode
  /** Al cambiar (otro proyecto, otra pantalla), se vuelve a intentar solo. */
  clave?: string
  /** Lleva a un sitio seguro. Sin esto, se recarga la ventana. */
  onInicio?: () => void
  /** Ocupa toda la ventana (el de más afuera). */
  entero?: boolean
}

export class Protector extends Component<Props, { error: boolean; reportando: boolean }> {
  state = { error: false, reportando: false }

  static getDerivedStateFromError() {
    return { error: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    const e = error instanceof Error ? error : new Error(String(error))
    const componentes = (info.componentStack ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8).join('\n')
    try {
      window.recorte.falloAnotar({ origen: 'pantalla', mensaje: `${e.name}: ${e.message}`, detalle: `${pila(e)}\nEn:\n${componentes}` })
    } catch {
      /* sin puente no se anota */
    }
  }

  componentDidUpdate(antes: Props) {
    if (this.state.error && antes.clave !== this.props.clave) this.setState({ error: false, reportando: false })
  }

  render() {
    if (!this.state.error) return this.props.children
    const { onInicio, entero } = this.props
    return (
      <div className={`protector ${entero ? 'is-entero' : ''}`} role="alert">
        <div className="protector-caja">
          <Icon name="alerta" size={22} />
          <h2>Esta pantalla falló</h2>
          <p>Tus proyectos se guardan solos mientras editas. Puedes intentarlo otra vez{onInicio ? ' o volver al inicio' : ''}.</p>
          <div className="protector-botones">
            <button className="btn primary" onClick={() => this.setState({ error: false })}>Intentar otra vez</button>
            <button className="btn" onClick={() => (onInicio ? onInicio() : window.location.reload())}>{onInicio ? 'Volver al inicio' : 'Reiniciar la ventana'}</button>
            <button className="btn ghost" onClick={() => this.setState({ reportando: true })}>Reportar el fallo</button>
          </div>
        </div>
        {this.state.reportando && <ReportarFallo onCerrar={() => this.setState({ reportando: false })} />}
      </div>
    )
  }
}

const pila = (e: Error) => (e.stack ?? '').split('\n').filter((l) => /^\s*at /.test(l)).slice(0, 12).join('\n')

/** Los errores que no rompen la pantalla (un clic, una promesa): solo se anotan. Una vez, al abrir. */
export function anotarErroresSueltos(): void {
  const anotar = (error: unknown, donde = '') => {
    const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Error sin mensaje')
    // El navegador avisa así de un cambio de tamaño que deja para el cuadro siguiente: no es un fallo.
    if (/ResizeObserver loop/.test(e.message) || e.name === 'AbortError') return
    window.recorte?.falloAnotar({ origen: 'interfaz', mensaje: `${e.name}: ${e.message}`, detalle: pila(e) || donde })
  }
  window.addEventListener('error', (ev) => {
    if (ev.error || ev.message) anotar(ev.error ?? ev.message, ev.filename ? `at ${ev.filename}:${ev.lineno}:${ev.colno}` : '')
  })
  window.addEventListener('unhandledrejection', (ev) => anotar(ev.reason))
}
