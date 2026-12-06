// Cuánto tarda exportar con el motor y con el camino de siempre (solo FFmpeg), en la app de verdad: Electron, con la
// ventana oculta del motor y la de los rótulos. Arma un proyecto de prueba (un video 1920×1080 de 30 s, fotos, una pieza
// con transparencia, un LUT) y exporta en vertical 1080×1920 varias timelines, cada una con y sin motor.
//   npm run medir:exportar            (en Linux sin pantalla: xvfb-run -a npm run medir:exportar)
// Deja el resultado en la consola y en out/medir/resultado.json. Variables: MEDIR_VECES (2), MEDIR_CASOS (los índices,
// p. ej. 0,2), MEDIR_MODOS (ffmpeg,motor) y MEDIR_PINTOR_FALSO=1 (un pintor que no pinta: lo que cuesta el resto).
import { app } from 'electron'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportarTimeline } from '../src/main/exportar'
import { registrarMotor } from '../src/main/principal/motor'
import { usarPintorMotor } from '../src/main/motor/videoMotor'
import { normalizarTimeline } from '../src/shared/timeline'
import { escribirCube } from '../src/shared/lut'

const VECES = Number(process.env.MEDIR_VECES ?? 2)
const ff = (args: string[]): void => {
  const r = spawnSync(process.env.RECORTE_FFMPEG ?? 'ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(r.stderr)
}

function preparar(dir: string) {
  mkdirSync(join(dir, 'media', 'luts'), { recursive: true })
  const fondo = join(dir, 'fondo.mp4')
  // Algo parecido a lo que graba un teléfono: imagen con movimiento y algo de grano, a 1080p y con sonido.
  ff([
    '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30:d=30,noise=alls=12:allf=t',
    '-f', 'lavfi', '-i', 'sine=f=300:d=30',
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', fondo
  ])
  const foto = join(dir, 'media', 'foto.jpg')
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=3024x4032:r=1', '-frames:v', '1', foto])
  const logo = join(dir, 'media', 'logo.png')
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=480x320:r=1', '-frames:v', '1', '-vf', 'format=rgba,geq=r=r(X\\,Y):g=g(X\\,Y):b=b(X\\,Y):a=if(lt(hypot(X-W/2\\,Y-H/2)\\,140)\\,255\\,90)', logo])
  const pieza = join(dir, 'media', 'pieza.webm')
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=400x400:r=30:d=4', '-vf', 'format=yuva420p,geq=lum=lum(X\\,Y):cb=cb(X\\,Y):cr=cr(X\\,Y):a=if(lt(abs(X-200)+abs(Y-200)\\,180)\\,255\\,0)', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '4M', pieza])
  const n = 17
  const datos = new Float32Array(n * n * n * 3)
  for (let b = 0, i = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++, i += 3) {
        datos[i] = Math.min(1, (r / (n - 1)) * 1.1 + 0.03)
        datos[i + 1] = (g / (n - 1)) * 0.9
        datos[i + 2] = Math.min(1, (b / (n - 1)) * 0.8 + 0.08)
      }
  writeFileSync(join(dir, 'media', 'luts', 'look.cube'), escribirCube({ tamano: n, datos }))
  const proyecto = {
    id: 'medir',
    name: 'medir',
    source: { path: fondo, width: 1920, height: 1080, fps: 30, duration: 30 },
    brand: { primary: '#ffffff' },
    medios: [
      { id: 'foto', ruta: foto, tipo: 'imagen', conAudio: false, nombre: 'foto.jpg', duracion: 0, ancho: 3024, alto: 4032 },
      { id: 'logo', ruta: logo, tipo: 'imagen', conAudio: false, nombre: 'logo.png', duracion: 0, ancho: 480, alto: 320 },
      { id: 'pieza', ruta: pieza, tipo: 'video', conAudio: false, nombre: 'pieza.webm', duracion: 4, ancho: 400, alto: 400 }
    ]
  }
  return proyecto
}

const duraciones = { foto: 5, logo: 5, pieza: 4 }
/** Seis tomas de 5 s del video principal, como un reel normal. */
const tomas = (extra: (i: number) => Record<string, unknown> = () => ({})) =>
  Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, fuente: 'principal', entrada: i * 4.5, salida: i * 4.5 + 5, ...extra(i) }))
const CASOS = [
  { nombre: 'Solo cortes', clips: tomas() },
  {
    nombre: 'Cortes con color, zoom y fundidos',
    clips: tomas((i) => ({
      ajustes: { brillo: 0.04, contraste: 1.15, saturacion: 1.2, ...(i % 2 ? { zoom: 1.3, cx: 0.4 } : { acercar: 0.3 }) },
      ...(i === 2 ? { lut: { archivo: 'media/luts/look.cube', nombre: 'look', intensidad: 0.7 } } : {}),
      ...(i > 0 && i % 2 === 0 ? { fundido: 0.5 } : {}),
      ...(i === 3 ? { fundido: 0.6, transicion: 'circulo' } : {})
    }))
  },
  {
    nombre: 'Reel completo: color, rótulos y capas',
    clips: tomas((i) => ({ ajustes: { saturacion: 1.15, ...(i % 2 ? { zoom: 1.25 } : {}) }, ...(i === 3 ? { fundido: 0.5 } : {}) })),
    textos: [
      { id: 't1', inicio: 0.3, duracion: 4, texto: 'Tres trucos *rápidos*', posicion: 'arriba', animacion: 'pop' },
      { id: 't2', inicio: 9, duracion: 6, texto: 'El segundo es el mejor', posicion: 'abajo' },
      { id: 't3', inicio: 20, duracion: 5, texto: 'Sígueme', x: 0.5, y: 0.7, tamano: 1.4, sinCaja: true, color: '#ffd23f' }
    ],
    capas: [
      { id: 'k1', fuente: 'logo', inicio: 0, duracion: 30, x: 0.82, y: 0.08, ancho: 0.22 },
      { id: 'k2', fuente: 'pieza', inicio: 6, duracion: 4, x: 0.5, y: 0.5, ancho: 0.4, sombraCapa: 0.6 },
      { id: 'k3', fuente: 'foto', inicio: 14, duracion: 4, x: 0.5, y: 0.35, ancho: 0.5, redondeo: 0.3, borde: 0.02, colorBorde: '#ffffff' }
    ]
  }
]

async function medir(): Promise<void> {
  registrarMotor()
  if (process.env.MEDIR_PINTOR_FALSO) {
    // Un pintor que no pinta (ni IPC ni GL): lo mínimo que cuesta el resto del camino del motor.
    usarPintorMotor(async () => ({
      pintar: async (e, _imagenes, _luts, yuv) => new Uint8Array(yuv && e.ancho % 8 === 0 && e.alto % 2 === 0 ? (e.ancho * e.alto * 3) / 2 : e.ancho * e.alto * 4),
      cerrar: () => {}
    }))
  }
  const dir = mkdtempSync(join(tmpdir(), 'recorte-medir-'))
  const proyecto = preparar(dir)
  const filas: Array<Record<string, unknown>> = []
  const elegidos = process.env.MEDIR_CASOS ? process.env.MEDIR_CASOS.split(',').map(Number).map((i) => CASOS[i]) : CASOS
  const modos = process.env.MEDIR_MODOS ? process.env.MEDIR_MODOS.split(',').map((m) => m === 'motor') : [false, true]
  for (const caso of elegidos) {
    const tl = normalizarTimeline({ clips: caso.clips, textos: caso.textos ?? [], capas: caso.capas ?? [] } as never, 30, duraciones)
    for (let vez = 0; vez < VECES; vez++)
      // Se alternan para que la caché del disco no favorezca a ninguno.
      for (const motor of vez % 2 ? [...modos].reverse() : modos) {
        const salidas = join(dir, 'salidas')
        rmSync(salidas, { recursive: true, force: true })
        const etapas: Record<string, number> = {}
        let etapa = ''
        let desde = performance.now()
        const inicio = desde
        const r = await exportarTimeline(proyecto as never, tl, dir, { formato: 'vertical', subtitulos: false, motor } as never, (_x, texto) => {
          if (texto && texto !== etapa) {
            const ahora = performance.now()
            if (etapa) etapas[etapa] = (etapas[etapa] ?? 0) + (ahora - desde) / 1000
            etapa = texto
            desde = ahora
          }
        }, salidas)
        const total = (performance.now() - inicio) / 1000
        if (etapa) etapas[etapa] = (etapas[etapa] ?? 0) + (performance.now() - desde) / 1000
        if (!r.ok) throw new Error(`${caso.nombre}: ${r.error}`)
        const fila = { caso: caso.nombre, motor, vez, segundos: Number(total.toFixed(1)), conMotor: !!r.conMotor, codificadoConGpu: !!r.codificadoConGpu, textosConMotor: !!r.textosConMotor, capasConMotor: !!r.capasConMotor, etapas }
        filas.push(fila)
        console.log(JSON.stringify(fila))
      }
  }
  mkdirSync(join(__dirname), { recursive: true })
  writeFileSync(join(__dirname, 'resultado.json'), JSON.stringify(filas, null, 2))
  rmSync(dir, { recursive: true, force: true })
}

// Sin ventanas visibles: que cerrar la del motor no cierre la app.
app.on('window-all-closed', () => {})
app.whenReady().then(() =>
  medir().then(
    () => app.quit(),
    (e) => {
      console.error(e)
      app.exit(1)
    }
  )
)
