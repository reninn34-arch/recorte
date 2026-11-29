/**
 * Tipos de video (tarjetas de tema). Cada tipo es una guía editorial que Recorte
 * inyecta en el prompt del agente: estructura, ritmo y cierre cambian según lo que
 * el usuario quiere contar. Catálogo propio de Recorte — el concepto de «estilos
 * como tarjetas» viene de la referencia del fundador, el contenido es nuestro.
 */

export interface EstiloVideo {
  id: string
  nombre: string
  icono: string
  /** Lo que ve el usuario en la tarjeta. */
  descripcion: string
  /** La dirección editorial que recibe el agente. */
  guia: string
  /** Para qué sirve: así se agrupan las tarjetas en «Crear con IA». */
  grupo: GrupoEstilo
  /**
   * Un estilo visual propio que se guarda la primera vez que sale bien y se reutiliza en los
   * siguientes videos (la carpeta `plantilla/` del agente): todos se ven igual y gastan menos.
   */
  plantilla?: boolean
}

export type GrupoEstilo = 'libre' | 'ensenar' | 'vender' | 'contar' | 'inspirar' | '3d'

/**
 * Un estilo de la sección «Estilos» (los que trae Recorte en `python/estilos/` y los que crea el usuario): se añade y
 * sale como tarjeta debajo de la caja. Su id en la creación es `cat-<id>`.
 */
export interface EstiloCatalogo {
  id: string
  nombre: string
  grupo: GrupoEstilo
  /** Lo que sale en la esquina de la tarjeta («3D», «MÍO»…). */
  etiqueta: string
  para: string
  descripcion: string
  vabien: string
  /** Fondo y dos tonos, para la vista previa dibujada cuando no hay video. */
  colores: string[]
  origen: 'recorte' | 'usuario'
  anadido: boolean
  /** La vista previa (recorte-media://estilos/<id>/vista.mp4) y su póster, si las tiene. */
  vista?: string
  poster?: string
  /** Cuántas cosas aprendió el agente usándolo. */
  lecciones: number
}

export const PREFIJO_CATALOGO = 'cat-'

/** Los estilos del catálogo, como tipos de video (los registra el proceso principal al arrancar y al cambiar). */
const registrados: EstiloVideo[] = []
export function registrarEstilos(lista: EstiloVideo[]): void {
  registrados.splice(0, registrados.length, ...lista)
}

export const GRUPOS: { id: Exclude<GrupoEstilo, 'libre'>; nombre: string }[] = [
  { id: 'ensenar', nombre: 'Enseñar' },
  { id: 'vender', nombre: 'Vender' },
  { id: 'contar', nombre: 'Contar' },
  { id: 'inspirar', nombre: 'Inspirar' }
]

export const ESTILOS: EstiloVideo[] = [
  {
    id: 'libre',
    grupo: 'libre',
    nombre: 'Libre',
    icono: 'sparkles',
    descripcion: 'El editor decide la estructura según lo que le pidas.',
    guia: `No hay molde: decide la estructura según la petición. Elige el ritmo que el tema pida y una sola idea fuerte por escena.`
  },
  {
    id: 'leccion',
    grupo: 'ensenar',
    nombre: 'Clase o tutorial',
    icono: 'film',
    descripcion: 'Enseñar algo: pasos, errores comunes, cómo se hace.',
    guia: `Estructura de enseñanza:
- Abre con la promesa ("esto vas a aprender") en el primer segundo, no con presentaciones.
- Numera los pasos o errores con titulares grandes; un punto por escena.
- Si hay videos del usuario, cada tramo enseña UN punto, con su titular encima.
- Cierra con la idea que debe recordar y la marca.`
  },
  {
    id: 'explicativo3d',
    grupo: 'ensenar',
    nombre: 'Explicativo 3D',
    icono: 'cubo',
    descripcion: 'Un mundo 3D que la cámara recorre, con tarjetas, titular, personaje y texto palabra por palabra.',
    guia: `Explicativo 3D, como los explicativos de Sloth: un solo mundo 3D que la cámara recorre de principio a fin, cada
cosa entra en la palabra que la nombra (íconos 3D o modelos), lo ya dicho se queda atrás, las tarjetas clavadas encima
(cifras que corren, pruebas con su dato subrayado, fotos reales, botones, versus), el titular del gancho enorme en el
primer segundo, un contador vivo si hay algo que se cuenta, el personaje del usuario como sticker que habla (si trajo sus
imágenes) y el texto palabra por palabra con su caja de selección. Se hace con motor3d/explicativo (las instrucciones
van en «Cómo se hace «Explicativo 3D»»): el guion es lo que más importa, con las reglas de ahí.`
  },
  {
    id: 'cine3d',
    grupo: 'ensenar',
    nombre: 'Cine 3D',
    icono: 'film',
    descripcion: 'Una escena 3D a medida, de calidad de comercial: producto, explicación, tutorial o historia con personajes.',
    guia: `Cine 3D: una escena 3D programada a medida para ESTE video (el objeto, el lugar, los personajes, la cámara y lo
que pasa en cada segundo), con planos de comercial (luz de estudio, corte técnico, recorridos de cámara), y encima el
texto del Explicativo (titular del gancho y palabra por palabra con su caja). Sirve para cualquier tema: un producto, cómo
funciona algo, un tutorial o una historia escena tras escena. Se hace con motor3d/cine (las instrucciones van en «Cómo
se hace «Cine 3D»»): el kit de piezas ayuda, pero la escena es libre. Sin música ni efectos si el usuario no los pide.`
  },
  {
    id: 'lista',
    grupo: 'ensenar',
    nombre: 'Lista o top',
    icono: 'layers',
    descripcion: '«3 errores», «5 tips», «top 7»: conteo con ritmo.',
    guia: `Estructura de conteo:
- El número manda: gigante, con el color de marca, entrando con fuerza.
- Cada ítem es un golpe: titular corto, pausa mínima, siguiente.
- Si hay videos del usuario, alterna el número en pantalla y el tramo que lo demuestra.
- Deja el mejor para el final y cierra con pregunta o invitación.`
  },
  {
    id: 'promo',
    grupo: 'vender',
    nombre: 'Promo o producto',
    icono: 'play',
    descripcion: 'Vender o anunciar: beneficio, prueba, llamada a la acción.',
    guia: `Estructura de venta honesta:
- Abre con el beneficio, no con el producto ("graba mejor en la mitad de tiempo").
- Muestra la prueba: si hay videos o fotos del usuario, son la demostración.
- Una sola llamada a la acción al cierre, clara y con la marca.
- Ritmo ágil: ninguna escena pasa de 3 segundos sin que algo cambie.`
  },
  {
    id: 'historia',
    grupo: 'contar',
    nombre: 'Historia',
    icono: 'clock',
    descripcion: 'Contar algo que pasó: conflicto, tensión, desenlace.',
    guia: `Estructura narrativa:
- Abre en medio del conflicto o con la pregunta que sostiene la historia.
- Sube la tensión por escenas: cada una revela algo y deja una pregunta abierta.
- El texto en pantalla marca los giros ("y entonces…", "pero nadie esperaba esto").
- Desenlace corto y cierre con la lección o la marca.`
  },
  {
    id: 'noticia',
    grupo: 'contar',
    nombre: 'Noticia o análisis',
    icono: 'search',
    descripcion: 'Qué pasó, por qué importa y qué sigue.',
    guia: `Estructura informativa:
- Titular primero: lo que pasó, en una frase grande y clara.
- Después el contexto mínimo para entenderlo y por qué le importa al que mira.
- Los datos se ven: números grandes, una cifra por escena.
- Cierra con qué sigue o qué puede hacer el espectador, con la marca.`
  },
  {
    id: 'receta',
    grupo: 'vender',
    nombre: 'Comida o receta',
    icono: 'palette',
    descripcion: 'Ingredientes, proceso y un resultado que dé hambre.',
    guia: `Estructura de cocina:
- Abre con el plato terminado o la promesa ("la pasta más fácil del mundo").
- Ingredientes como lista visual breve; el proceso en pasos numerados.
- Si hay videos del usuario, cada tramo muestra un paso con su rótulo encima.
- Cierra con el resultado y la marca. Ritmo vivo, cortes cortos.`
  },
  {
    id: 'motivacion',
    grupo: 'inspirar',
    nombre: 'Motivacional',
    icono: 'chevron',
    descripcion: 'Frases con peso, ritmo y un cierre que empuja.',
    guia: `Estructura de impacto:
- Una frase por escena, grande y centrada: el texto ES el video.
- Ritmo de tambor: cada escena golpea más fuerte que la anterior.
- Pausas dramáticas antes de la frase clave.
- Cierra con la frase que se lleva el espectador y la marca.`
  }
]

export function estiloPorId(id: string | undefined): EstiloVideo {
  return ESTILOS.find((e) => e.id === id) ?? registrados.find((e) => e.id === id) ?? ESTILOS[0]
}
