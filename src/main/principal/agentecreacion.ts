import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { ajustePuntual } from '../ajustepuntual'
import { randomUUID } from 'node:crypto'
import { cpSync, existsSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { type Creacion, MAX_CLIPS_VEO, type MensajeCreacion } from '../../shared/creacion'
import { estiloPorId } from '../../shared/estilos'
import { clipsDelPlan, duracionConPlan, esAprobacion, planVigente, capitulosDe, esLargo, esPedidoVago, MAX_CLIPS_GUION, maxClipsDe, OPCIONES_QUE_CAMBIAR, pasoAnunciado, PASOS_CAMBIO, pasosAnunciados, PREGUNTA_QUE_CAMBIAR, ultimoPedidoDelUsuario } from '../../shared/modoagente'
import { bloqueRetoques } from '../../shared/retoques'
import { medirEntrega } from '../../shared/equipo'
import { leerMedicion } from '../equipo'
import { estadoFlow, pedirFlow } from '../flow'
import { empezarTrabajo, esParado, pararTrabajo, terminarTrabajo } from '../ia'
import { estadoChatGPT, generarImagenChatGPT } from '../imagenchatgpt'
import { atenderMedios, MAX_IMAGENES_RONDA } from '../mediosagente'
import { guardarModelos } from '../modelos3d'
import { anotar, archivoEntregado, definirConectadas, LimiteUso, pasoHacer, pasoPlan, portadaClara, revisarYPublicar } from '../modoagente'
import { apuntarVoz, avisoAntesDeHacer } from '../uso'
import { generarVozGemini } from '../voz'
import { atenderVoz, avisoVozFaltante, vozQueFalto } from '../vozagente'
import { estadoVozGoogle, generarVozGoogle } from '../vozgoogle'
import { agenteDeLaTarea, configParaVideo } from './agentesconectados'
import { copiarCreacion } from './ajustesapp'
import { retoquesDe } from './creacionaleditor'
import { ajustes, creaciones, enviarProgreso, inicioCreacion, proyectos } from './estado'
import { pausar } from './pausasagente'
import { usoAhora } from './usoagentes'

/** El agente que hace una creación: la charla del plan, hacer el video y lo que pide mientras trabaja. */

let carpetaEstilos!: string

// ===== Crear con IA =====
export const creandoAhora = new Set<string>()
export const mensaje = (rol: MensajeCreacion['rol'], texto: string, error = false): MensajeCreacion => ({
  id: randomUUID(),
  rol,
  texto,
  fecha: Date.now(),
  ...(error ? { error: true } : {})
})
export const conCreacion = async (
  id: unknown,
  trabajo: (c: Creacion, senal: AbortSignal) => Promise<Creacion>
): Promise<Creacion> => {
  if (typeof id !== 'string') throw new Error('Creación inválida.')
  const c = creaciones.get(id)
  if (!c) throw new Error('Esa creación ya no existe.')
  if (creandoAhora.has(id)) throw new Error('El agente ya está trabajando en este video.')
  creandoAhora.add(id)
  inicioCreacion.set(id, Date.now())
  const senal = empezarTrabajo(`creacion:${id}`)
  try {
    return await trabajo(c, senal)
  } finally {
    terminarTrabajo(`creacion:${id}`, senal)
    creandoAhora.delete(id)
    inicioCreacion.delete(id)
  }
}
export const textoError = (e: unknown) => (e instanceof Error ? e.message : String(e))

// ===== Modo agente: el agente trabaja con herramientas en la carpeta de la creación =====
/** El avance según el tiempo: se acerca al 95 % sin llegar (lo que suele tardar = ~63 %). */
const pctPorTiempo = (desde: number, suele: number) => 0.05 + 0.9 * (1 - Math.exp(-(Date.now() - desde) / 1000 / suele))
const avisarAgente = (c: Creacion, linea: string, pct: number) => {
  if (!c.agente) c.agente = { registro: [], rondas: 0 }
  anotar(c.agente, linea)
  // «PASO 3: …»: el agente anuncia cada paso del plan y el chat lo marca (nunca hacia atrás).
  const lista = c.fase === 'video' ? pasosAnunciados(linea) : null
  // Con pasos ya marcados (al seguir tras una pausa), una lista repetida no los borra.
  if (lista && !c.agente.paso) {
    c.agente.pasos = lista
    delete c.agente.paso
  }
  const total = c.agente.pasos?.length ?? 0
  const paso = c.fase === 'video' && total ? pasoAnunciado(linea, total) : null
  if (paso && paso > (c.agente.paso ?? 0)) c.agente.paso = paso
  enviarProgreso({
    id: c.id,
    fase: 'creacion',
    pct,
    texto: linea.slice(0, 140),
    registro: c.agente.registro.slice(-10),
    ...(c.agente.paso ? { paso: c.agente.paso } : {}),
    ...(c.fase === 'video' && total ? { pasos: c.agente.pasos } : {})
  })
}
/** Una frase con la voz de Gemini del usuario (su clave de AI Studio o su cuenta de Google). */
export const generarFraseVoz = async (texto: string, voz: string, salida: string): Promise<void> => {
  const clave = await ajustes.claveVoz()
  if (clave) {
    try {
      await generarVozGemini(texto, voz, clave, salida)
      apuntarVoz('hecha', Date.now(), undefined, 'llave')
      return
    } catch (e) {
      // La cuota del día de la clave: se recuerda hasta cuándo (para el panel de uso y el aviso antes de hacer).
      if (/cuota de voz de tu clave por hoy/i.test(e instanceof Error ? e.message : String(e))) apuntarVoz('cuota-dia', Date.now(), undefined, 'llave')
      throw e
    }
  }
  if (!estadoVozGoogle().correo) throw new Error('no hay una cuenta de Google ni una clave de AI Studio conectada (Ajustes → Voz)')
  // Con la cuenta, AI Studio responde 429 tanto por el límite por minuto como por el del día: se espera un minuto y se
  // vuelve a pedir unas veces; si sigue, es la cuota del día.
  for (let intento = 0; ; intento++) {
    try {
      await generarVozGoogle(texto, voz, salida)
      apuntarVoz('hecha', Date.now(), undefined, estadoVozGoogle().correo ?? undefined)
      return
    } catch (e) {
      const es429 = /\(429\)/.test(e instanceof Error ? e.message : String(e))
      if (es429 && intento >= 4) apuntarVoz('limite', Date.now(), e instanceof Error ? e.message : String(e), estadoVozGoogle().correo ?? undefined)
      if (intento >= 4 || !es429) throw e
      await new Promise((r) => setTimeout(r, 60_000))
    }
  }
}
/**
 * Mientras el agente trabaja (en la charla del plan o haciendo el video), Obsicut atiende sus
 * pedidos de voz (con la voz elegida en la caja) y de imágenes y clips (Flow o ChatGPT).
 * Devuelve con qué dejar de atenderlos.
 */
/**
 * Los clips de Flow que ya están hechos en esta producción: un video largo se reanuda varias veces (límite de uso,
 * fallos) y cada vez empieza un contador nuevo; sin esto, cada reanudación volvería a poder pedir todos los clips.
 * Solo cuenta en un video largo que aún no se entregó (en un cambio, vale lo que pida ese cambio).
 */
const clipsYaGenerados = (c: Creacion, trabajo: string): number => {
  if (c.agente?.resultado) return 0
  try {
    // Solo los de hacer el video: las muestras de la charla del plan no cuentan para el tope del plan aprobado.
    const desde = c.agente?.videoDesde ?? Infinity
    const dir = join(trabajo, 'medios')
    return readdirSync(dir).filter((n) => /^clip-.*\.(mp4|webm|mov)$/i.test(n) && statSync(join(dir, n)).mtimeMs >= desde - 2000).length
  } catch {
    return 0
  }
}

const atenderPedidos = (c: Creacion, senal: AbortSignal): (() => void) => {
  const trabajo = join(creaciones.carpeta(c.id), 'trabajo')
  const pararVoz = atenderVoz(trabajo, c.vozElegida, generarFraseVoz, (l) => avisarAgente(c, l, 0.5))
  const pararMedios = atenderMedios(
    trabajo,
    c.flow,
    c.formato === 'horizontal' ? '16:9' : '9:16',
    {
      confirmar: async ({ tipo, proveedor, archivos, prompt, tope }) => {
        if (senal.aborted) return false
        const conectado = proveedor.startsWith('Google Flow') ? estadoFlow().cuentas.length : estadoChatGPT().conectado
        if (!conectado) {
          avisarAgente(c, `Sin conexión a ${proveedor}. Se usará una alternativa local.`, 0.5)
          return false
        }
        const { response } = await dialog.showMessageBox({
          type: 'question', title: 'Obsicut · Generación externa', signal: senal,
          message: `¿Generar ${tipo === 'clip' ? 'un clip' : 'una imagen'} con ${proveedor}?`,
          detail: [
            tope ? `Tope de este pedido: ${tope} créditos.` : 'Coste sin confirmar. Puede consumir cuota de tu cuenta.',
            archivos.length ? 'Se enviará material de tu proyecto: ' + archivos.join(', ') : '',
            'Si eliges edición local se omiten también los siguientes pedidos de imágenes y clips de este turno.',
            'Descripción que se enviará:\n' + prompt
          ].filter(Boolean).join('\n\n'),
          buttons: ['Seguir con edición local', 'Generar solo este recurso'], defaultId: 0, cancelId: 0
        })
        return !senal.aborted && response === 1
      },
      flow: (pedido, destino) => pedirFlow(pedido, destino, senal),
      chatgpt: (pedido, destino, nombre) => generarImagenChatGPT(pedido, destino, nombre, senal)
    },
    (l) => avisarAgente(c, l, 0.5),
    // Haciendo el video: los clips del guion gráfico aprobado. En la charla, uno o dos de muestra como mucho.
    // En un cambio que el usuario pide sobre lo ya hecho («anima también estas»), lo que pida, hasta el máximo.
    c.fase === 'video' ? Math.max(0, (c.agente?.resultado ? MAX_CLIPS_GUION : clipsDelPlan(c.agente?.plan, c.duracion) || (esLargo(c.duracion) ? maxClipsDe(c.duracion) : MAX_CLIPS_VEO)) - clipsYaGenerados(c, trabajo)) : 2,
    // Un video largo pide sus imágenes por capítulos: la tanda de siempre por cada uno.
    MAX_IMAGENES_RONDA * capitulosDe(c.duracion)
  )
  let parado = false
  return () => {
    if (parado) return
    parado = true
    pararVoz()
    pararMedios()
  }
}
/** Antes de trabajar: la plantilla que funcionó en videos anteriores de ese tipo, a trabajo/plantilla/. */
const traerPlantilla = (c: Creacion) => {
  const estilo = estiloPorId(c.estilo)
  if (!estilo.plantilla) return
  const origen = join(carpetaEstilos, estilo.id)
  const destino = join(creaciones.carpeta(c.id), 'trabajo', 'plantilla')
  if (existsSync(origen) && !existsSync(destino)) cpSync(origen, destino, { recursive: true })
}
/** Tras un video que salió bien: su plantilla queda para los siguientes (sin dependencias ni renders pesados). */
const guardarPlantilla = (c: Creacion) => {
  const estilo = estiloPorId(c.estilo)
  const origen = join(creaciones.carpeta(c.id), 'trabajo', 'plantilla')
  if (!estilo.plantilla || !existsSync(origen)) return
  const destino = join(carpetaEstilos, estilo.id)
  const nueva = `${destino}.nueva`
  rmSync(nueva, { recursive: true, force: true })
  cpSync(origen, nueva, {
    recursive: true,
    filter: (ruta) => {
      if (/[\\/](node_modules|\.cache|renders?|out|salida)([\\/]|$)/i.test(ruta)) return false
      try {
        return statSync(ruta).isDirectory() || statSync(ruta).size < 40 * 1024 * 1024
      } catch {
        return false
      }
    }
  })
  rmSync(destino, { recursive: true, force: true })
  renameSync(nueva, destino)
}
/** Las imágenes y clips que el agente generó desde `desde` (para verlos en su mensaje del chat). */
const mediosNuevos = (c: Creacion, desde: number): string[] => {
  const dir = join(creaciones.carpeta(c.id), 'trabajo', 'medios')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((n) => /\.(png|jpe?g|webp|mp4|mov|webm)$/i.test(n))
    .map((n) => ({ n, t: statSync(join(dir, n)).mtimeMs }))
    .filter((x) => x.t >= desde - 1000)
    .sort((a, b) => a.t - b.t)
    .slice(0, 12)
    .map((x) => `trabajo/medios/${x.n}`)
}
/** Un turno de la charla del plan (y, con «Hazlo directo» y sin dudas, el video). */
export async function charlaConAgente(c: Creacion, senal: AbortSignal): Promise<void> {
    traerPlantilla(c)
    c.fase = 'plan'
    creaciones.guardar(c)
    enviarProgreso({ id: c.id, fase: 'creacion', pct: 0.1, texto: 'El agente está mirando tus archivos' })
    // En la charla también puede generar imágenes o clips para enseñarte una idea (o porque se los pides).
    const dejarDeAtender = atenderPedidos(c, senal)
    const desdeCharla = Date.now()
    try {
      const desde = desdeCharla
      const config = await configParaVideo(c.tareas?.video)
      const { charla, sesion } = await pasoPlan(c, creaciones.carpeta(c.id), config, (l) => avisarAgente(c, l, pctPorTiempo(desde, 180)), senal)
      // La conversación queda viva: cada respuesta, «Hazlo» y cada cambio la retoman (no se vuelve a mirar todo).
      // Si el agente solo contó lo que hará (sin el plan en limpio), eso ya es su plan: el usuario nunca se queda sin
      // «Hazlo» ni tiene que volver a pedírselo (la conversación del agente sabe el resto de su idea).
      const plan = planVigente(charla, c.agente?.plan)
      c.agente = { ...(c.agente ?? { registro: [], rondas: 0 }), ...(plan ? { plan } : {}), ...(sesion ? { sesion } : {}) }
      // «Hazlo directo»: sin preguntas pendientes, empieza sin esperar la aprobación.
      // «Hazlo directo»: con el plan listo empieza sin esperar, aunque el agente dude de algo (decide él).
      const directo = c.directo === true && Boolean(plan) && !c.agente.resultado
      // Lo que dice el agente es su mensaje; si no dijo nada, el plan en limpio.
      const texto = charla.mensaje || (plan ? [plan.entendi, ...(plan.preguntas.length ? [`Antes de hacerlo: ${plan.preguntas.join(' ')}`] : [])].join('\n') : '')
      const propuestas = directo ? [] : charla.propuestas.length ? charla.propuestas : plan && !plan.preguntas.length ? ['Hazlo'] : []
      const generados = mediosNuevos(c, desde)
      c.mensajes.push({ ...mensaje('agente', texto), propuestas, ...(charla.plan ? { plan: charla.plan } : {}), ...(generados.length ? { medios: generados } : {}) })
      // Con el plan listo, antes de hacer el video: si al agente le queda poco o la voz ya se acabó por hoy, se dice ya
      // (no a mitad del video).
      if (plan) {
        try {
          const aviso = avisoAntesDeHacer(await usoAhora(), await agenteDeLaTarea(c), Boolean(c.vozElegida))
          if (aviso) c.mensajes.push(mensaje('agente', aviso, true))
        } catch {
          // Sin leer el uso, se sigue sin aviso.
        }
      }
      dejarDeAtender()
      if (directo) {
        creaciones.guardar(c)
        await hacerConAgente(c, senal)
      }
    } catch (e) {
      if (esParado(e)) c.mensajes.push(mensaje('agente', 'Lo paraste. Cuando quieras, escríbeme qué hacemos.'))
      else if (e instanceof LimiteUso) pausar(c, 'plan', desdeCharla, e)
      else c.mensajes.push(mensaje('agente', `No pude preparar el plan: ${textoError(e)}`, true))
    } finally {
      dejarDeAtender()
    }
}
/** El agente hace (o cambia) el video, Obsicut lo revisa y lo deja publicado en la creación. */
export async function hacerConAgente(c: Creacion, senal: AbortSignal, texto?: string, seguir = false): Promise<void> {
    const faseAntes = c.fase
    let config: Awaited<ReturnType<typeof configParaVideo>>
    try {
      config = await configParaVideo(c.tareas?.video)
    } catch (e) {
      c.mensajes.push(mensaje('agente', textoError(e), true))
      return
    }
    traerPlantilla(c)
    c.fase = 'video'
    if (!c.agente) c.agente = { registro: [], rondas: 0 }
    c.agente.videoDesde ??= Date.now()
    // El plan aprobado manda: un pedido largo de descripción no es un guion de varios minutos.
    if (!c.agente.resultado) c.duracion = duracionConPlan(c.duracion, c.agente.plan)
    c.agente.registro = []
    // Al seguir tras una pausa, lo ya marcado se queda (aunque siga otro agente).
    if (!seguir) {
      delete c.agente.paso
      c.agente.pasos = c.agente.resultado && texto && !esAprobacion(texto) ? [...PASOS_CAMBIO] : c.agente.plan?.pasos
    }
    creaciones.guardar(c)
    const carpeta = creaciones.carpeta(c.id)
    // Mientras trabaja, Obsicut atiende sus pedidos de voz, imágenes y clips.
    const dejarDeAtender = atenderPedidos(c, senal)
    let desdeHacer = Date.now()
    // Lo que se pidió en una ronda cortada por el límite sigue pendiente hasta entregarlo.
    const pendiente = c.agente.pausa?.etapa === 'hacer' ? c.agente.pausa : undefined
    // Si pide un cambio sobre lo hecho, va como pedido; si solo aprobó el plan, sin pedido.
    const pedido = texto && !esAprobacion(texto) ? texto : pendiente?.pedido
    let cambio: string | undefined
    try {
      enviarProgreso({ id: c.id, fase: 'creacion', pct: 0.05, texto: seguir ? 'El agente sigue donde iba' : 'El agente está trabajando' })
      // Lo que retocó a mano en el editor viaja con el pedido, para que la versión nueva no lo pise.
      const retoques = c.agente.resultado && !seguir ? retoquesDe(c) : []
      if (retoques.length) avisarAgente(c, `Le paso al agente ${retoques.length === 1 ? 'tu retoque' : `tus ${retoques.length} retoques`} a mano`, 0.06)
      const cambio0 = pedido || retoques.length ? `${pedido ?? 'Haz una versión nueva conservando lo que retoqué.'}${bloqueRetoques(retoques)}` : undefined
      // Si volvió a una versión anterior, el agente lo sabe antes de tocar nada.
      cambio = seguir ? (pendiente?.cambio ?? cambio0) : cambio0 && c.agente.nota ? `${c.agente.nota}\n\n${cambio0}` : cambio0
      // Al seguir tras el límite, lo que dejó desde la ronda cortada cuenta como de esta ronda.
      const desde = seguir ? (c.agente.pausa?.desde ?? Date.now()) : Date.now()
      desdeHacer = desde
      // Lo último que dijo el agente: si no escribe su resumen en resultado.json, vale como resumen.
      let dicho = ''
      try {
        const turno = await pasoHacer(c, carpeta, config, cambio, (l) => avisarAgente(c, l, pctPorTiempo(desde, 480)), senal, false, seguir)
        dicho = turno.respuesta
        if (turno.sesion) c.agente.sesion = turno.sesion
        creaciones.guardar(c)
      } catch (e) {
        // Si el agente falló al salir pero ya dejó un video nuevo, se revisa igual: no se
        // tira el trabajo (ni los créditos) por un error al cerrar.
        if (esParado(e) || !archivoEntregado(carpeta, desde)) throw e
        avisarAgente(c, `El agente terminó con un aviso (${textoError(e).slice(0, 120)}), pero dejó su entrega`, 0.93)
      }
      // El último paso («revisar y entregar») es este, lo anuncie el agente o no.
      if (c.agente.pasos?.length) c.agente.paso = c.agente.pasos.length
      avisarAgente(c, 'Obsicut revisa la entrega', 0.95)
      // Solo vale lo que el agente escribió en esta ronda (nunca el video anterior).
      let revisado = await revisarYPublicar(c, carpeta, c.version + 1, desde, (l) => avisarAgente(c, l, 0.96))
      if (revisado.problemas.length) {
        if (config.evitarReintentos) throw new Error(`La revisión encontró problemas. Detuve el intento antes de volver a llamar al agente. ${revisado.problemas.join(' ')}`)
        const recordar = cambio ? ` Recuerda lo que pidió el usuario, que tiene que verse en la entrega (no rearmes la versión anterior): ${cambio}` : ''
        // Obsicut encontró algo mal: el agente lo corrige una vez.
        avisarAgente(c, `Obsicut revisó y encontró: ${revisado.problemas.join(' ')}`, 0.85)
        // Sin archivo, casi siempre es un render que quedó en segundo plano y se cortó al cerrar el turno.
        const sinArchivo = !archivoEntregado(carpeta, desde)
          ? ' Si dejaste un render en segundo plano, se cortó al terminar tu turno: vuelve a lanzarlo EN PRIMER PLANO y espera a que acabe antes de escribir resultado.json.'
          : ''
        const turno = await pasoHacer(c, carpeta, config, `La revisión de Obsicut encontró problemas en tu entrega: ${revisado.problemas.join(' ')}${sinArchivo}${recordar} Corrígelo y vuelve a entregar.`, (l) => avisarAgente(c, l, 0.9), senal, true)
        if (turno.respuesta) dicho = turno.respuesta
        if (turno.sesion) c.agente.sesion = turno.sesion
        revisado = await revisarYPublicar(c, carpeta, c.version + 1, desde, (l) => avisarAgente(c, l, 0.96))
      }
      if (revisado.igual) {
        delete c.agente.pausa
        c.fase = 'listo'
        // La vigente puede no ser la última (si volvió a una anterior).
        const vigente = c.versiones?.find((v) => v.archivo === c.agente?.resultado?.archivo)?.n ?? c.version
        c.mensajes.push(mensaje('agente', `El video salió idéntico a la versión ${vigente}, así que no lo guardé como versión nueva. Dime qué quieres que cambie (ritmo, letras, colores, sonidos u orden) y lo rehago.`, true))
        return
      }
      if (!revisado.resultado) throw new Error(revisado.problemas.join(' '))
      delete c.agente.pausa
      try {
        guardarPlantilla(c)
        guardarModelos(join(creaciones.carpeta(c.id), 'trabajo'))
      } catch {
        // Si no se pudo guardar, el video igual está bien: la próxima vez la arma otra vez.
      }
      c.version += 1
      c.agente.rondas += 1
      // Sin resumen en resultado.json, lo que dijo el agente al terminar (no un «Listo.» a secas).
      if (revisado.resultado.resumen === 'Listo.' && dicho.trim()) {
        revisado.resultado.resumen = dicho.replace(/```[\s\S]*?```/g, '').replace(/\s+/g, ' ').trim().slice(0, 900) || 'Listo.'
      }
      // Entregado: todos los pasos del plan quedan hechos (aunque no los anunciara uno a uno).
      if (c.agente.pasos?.length) c.agente.paso = c.agente.pasos.length
      c.agente.resultado = revisado.resultado
      // Cada entrega queda en el historial: se puede volver a ella o aprobarla.
      c.versiones = [
        ...(c.versiones ?? []).filter((v) => v.n !== c.version),
        { n: c.version, archivo: revisado.resultado.archivo, fecha: Date.now(), ...(pedido ? { pedido: pedido.slice(0, 600) } : {}), resultado: revisado.resultado }
      ]
      // El aviso (volvió a una versión) ya lo recibió.
      delete c.agente.nota
      if (revisado.resultado.tipo === 'video') {
        c.salida = revisado.resultado.archivo
        c.portada = await portadaClara(carpeta, revisado.resultado.revision)
      }
      c.fase = 'listo'
      const copia = revisado.resultado.tipo === 'video' ? await copiarCreacion(c) : null
      // Lo comprobado va como lista aparte (no pegado al resumen con «;»); la carpeta, en el botón de la tarjeta.
      const comprobado = revisado.resultado.comprobaciones.map((x) => x.trim().replace(/[\s;.]+$/, '')).filter(Boolean)
      // Lo que tardó y costó esta versión (y todo el video), para saber cuánto gasta cada creación.
      const gasto = medirEntrega(leerMedicion(join(carpeta, 'trabajo')), desdeHacer, Date.now())
      c.mensajes.push({
        ...mensaje('agente', revisado.resultado.resumen || (copia ? 'Listo: tu video está en tu carpeta de videos.' : 'Listo.')),
        ...(comprobado.length ? { comprobado } : {}),
        gasto,
        // Los pasos quedan marcados en la entrega.
        ...(c.agente.pasos?.length ? { pasos: [...c.agente.pasos] } : {}),
        propuestas: []
      })
      // Si parte de la narración no se pudo generar (casi siempre, la cuota diaria de voz), el video se entrega igual,
      // pero Obsicut lo dice claro: cuánto faltó, por qué y qué hacer (el agente no siempre lo cuenta en su resumen).
      const faltante = vozQueFalto(join(carpeta, 'trabajo'), desde)
      if (faltante) c.mensajes.push(mensaje('agente', avisoVozFaltante(faltante), true))
    } catch (e) {
      c.fase = c.agente?.resultado ? 'listo' : faseAntes === 'video' ? 'plan' : faseAntes
      // Si lo paraste, el cambio en pausa ya no se repite.
      if (esParado(e)) delete c.agente?.pausa
      if (esParado(e)) c.mensajes.push(mensaje('agente', c.agente?.resultado ? 'Lo paraste. La versión anterior sigue intacta.' : 'Lo paraste. El plan sigue aquí.'))
      else if (e instanceof LimiteUso) pausar(c, 'hacer', desdeHacer, e, { ...(pedido ? { pedido } : {}), ...(cambio ? { cambio } : {}) })
      else c.mensajes.push(mensaje('agente', `No pude terminarlo: ${textoError(e)}`, true))
    } finally {
      dejarDeAtender()
    }
}

/** Sus canales de la interfaz (y lo que arranca con ellos): una vez, al abrir la app. */
export function registrarAgenteCreacion(): void {
  ipcMain.handle('creacion:parar', (_evento, id: unknown) => typeof id === 'string' && pararTrabajo(`creacion:${id}`))
  // El agente ve todo lo que el usuario tiene conectado (para proponérselo aunque no lo eligiera).
  definirConectadas(async () => ({
    voz: Boolean((await ajustes.claveVoz()) || estadoVozGoogle().correo),
    flow: estadoFlow().cuentas.length > 0,
    chatgpt: Boolean(estadoChatGPT().conectado)
  }))
  // ===== Plantillas de las tarjetas con estilo propio (Explicativo 3D) =====
  carpetaEstilos = join(app.getPath('userData'), 'estilos')
  ipcMain.handle('agente:plan', (_evento, id: unknown, pedido: unknown) =>
    conCreacion(id, async (c, senal) => {
      const texto = typeof pedido === 'string' && pedido.trim() ? pedido.trim().slice(0, 20_000) : undefined
      if (texto) c.mensajes.push(mensaje('usuario', texto))
      await charlaConAgente(c, senal)
      enviarProgreso({ id: c.id, fase: 'creacion', pct: 1, texto: 'Listo' })
      return creaciones.guardar(c)
    })
  )
  ipcMain.handle('agente:hacer', (_evento, id: unknown, pedido: unknown) =>
    conCreacion(id, async (c, senal) => {
      const texto = typeof pedido === 'string' && pedido.trim() ? pedido.trim().slice(0, 20_000) : undefined
      if (texto) c.mensajes.push(mensaje('usuario', texto))
      // Una queja sin decir qué cambiar: se pregunta una vez antes de llamar al agente (no gasta nada).
      const yaPregunte = [...c.mensajes].reverse().find((m) => m.rol === 'agente')?.texto === PREGUNTA_QUE_CAMBIAR
      const local = texto ? ajustePuntual(c, texto, proyectos) : null
      if (local) {
        c.mensajes.push({ ...mensaje('agente', local.mensaje), ajusteLocal: true })
        if (local.proyecto) {
          const { transcript: _t, ...proyecto } = local.proyecto
          for (const w of BrowserWindow.getAllWindows()) {
            if (!w.webContents.isDestroyed()) w.webContents.send('proyecto:externo', { proyecto, quien: 'recorte', conTimeline: true })
          }
        }
      } else if (texto && c.agente?.resultado && !yaPregunte && esPedidoVago(texto)) {
        c.mensajes.push({ ...mensaje('agente', PREGUNTA_QUE_CAMBIAR), propuestas: OPCIONES_QUE_CAMBIAR })
      } else {
        // Si contesta a la pregunta, el agente recibe también la queja que la provocó (no la vio).
        const queja = texto && yaPregunte ? ultimoPedidoDelUsuario(c.mensajes.slice(0, -1)) : ''
        await hacerConAgente(c, senal, queja ? `${queja}. Aclaración: ${texto}` : texto)
      }
      enviarProgreso({ id: c.id, fase: 'creacion', pct: 1, texto: 'Listo' })
      return creaciones.guardar(c)
    })
  )
}
