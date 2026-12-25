/**
 * Lo nuevo de cada versión, en palabras del usuario. De aquí salen tres cosas:
 * la ventana «Novedades» que se abre una vez tras actualizar, el aviso de versión
 * nueva y las notas del release en GitHub (scripts/notas-version.mjs).
 * Al sacar una versión, agrega su entrada ARRIBA con el mismo número de package.json.
 *
 * Este archivo no importa nada: Node lo lee tal cual (sin compilar) para las notas.
 */

export interface Novedad {
  /** Un icono de la app (ver Icons.tsx). */
  icono: string
  titulo: string
  texto: string
}

/**
 * Una versión grande se presenta con portada: un mosaico con los videos de los estilos en movimiento, un título y un
 * botón que lleva a probarlo. Las demás versiones se ven como lista.
 */
export interface Portada {
  etiqueta: string
  titulo: string
  texto: string
  /** Los estilos cuyo video sale en el mosaico (el primero, grande). */
  estilos: string[]
  /** Sin videos de estilos: las piezas del collage (un icono y una palabra cada una). */
  piezas?: { icono: string; texto: string }[]
  boton: string
  /** Adónde lleva el botón. */
  destino: 'estilos' | 'agentes'
}

export interface VersionNovedades {
  version: string
  fecha: string
  /** Una frase que resume la versión. */
  resumen: string
  portada?: Portada
  novedades: Novedad[]
}

export const NOVEDADES: VersionNovedades[] = [
  {
    version: '0.9.19',
    fecha: '2026-12-24',
    resumen: 'Música y cientos de sonidos nuevos en el editor, y un Obsicut que se recupera solo cuando algo falla.',
    portada: {
      etiqueta: 'Nuevo en Obsicut',
      titulo: 'Prueba el Modo equipo, y edita tus imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, pone a un director, especialistas y un revisor a armar tu video de principio a fin. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'music',
        titulo: '70 músicas para tus videos, en el editor',
        texto: 'En la pestaña Audio eliges la música libre de Obsicut por su ánimo, la oyes y la pones con un clic. Hay 40 nuevas de estilo lofi: funk, jazz, bossa nova, ambiente y más.'
      },
      {
        icono: 'volumen',
        titulo: '614 efectos de sonido nuevos',
        texto: 'Transiciones, golpes, animales, puertas, pasos, cocina, vehículos, dinero y mucho más, con nombre en español. La lista dice cuáles están hechos con IA o con código.'
      },
      {
        icono: 'repetir',
        titulo: 'Si algo falla, Obsicut se recupera',
        texto: 'Si la ventana se cierra sola, vuelve a abrirse con tu edición guardada. Si se traba, te pregunta si quieres esperar o reiniciarla. Y un proyecto dañado se recupera de su copia anterior.'
      },
      {
        icono: 'enviar',
        titulo: 'Reporta un fallo',
        texto: 'En Ajustes → Acerca de ves el informe completo, sin tus rutas ni tus llaves, y lo mandas por correo o lo guardas. Nada se envía solo.'
      },
      {
        icono: 'trash',
        titulo: 'Libera espacio en tu disco',
        texto: 'En Ajustes ves cuánto ocupan las copias repetidas y las versiones viejas de tus videos, y las quitas cuando quieras. Las versiones viejas van a la papelera.'
      },
      {
        icono: 'velocidad',
        titulo: 'Cuánto suele gastar un video',
        texto: 'Antes de crear, Obsicut te dice cuánto suele tardar un video y cuánto gasta de tu plan con ese agente, según los que ya hiciste.'
      },
      {
        icono: 'check',
        titulo: 'Antigravity abre una sola vez',
        texto: 'Al conectar tu cuenta, a veces se abrían dos procesos a la vez. Ya no.'
      }
    ]
  },
  {
    version: '0.9.18',
    fecha: '2026-12-24',
    resumen: 'Llega Muse, de Meta: úsalo como agente y para crear imágenes y clips. Y puedes desenfocar una zona con el borde suave.',
    portada: {
      etiqueta: 'Nuevo en Obsicut',
      titulo: 'Prueba el Modo equipo, y edita tus imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, pone a un director, especialistas y un revisor a armar tu video de principio a fin. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Muse, de Meta, en tu lista de agentes',
        texto: 'Conecta tu cuenta de Muse Code en Ajustes y elígelo para que haga y edite tus videos, como a los demás agentes. En Uso ves cuánto te queda de tu plan.'
      },
      {
        icono: 'film',
        titulo: 'Imágenes y clips con Muse',
        texto: 'Los modelos de Muse están junto a los de Google Flow: elígelos en Opciones para crear imágenes y clips, o para cambiar algo de un video que ya tienes. Se descuenta del cupo de tu plan de Muse.'
      },
      {
        icono: 'image',
        titulo: 'Desenfoque con borde suave',
        texto: 'Al tapar o desenfocar una zona, el control «Borde suave» la funde con el resto para que no se note dónde empieza. También puedes pedírselo al agente.'
      },
      {
        icono: 'check',
        titulo: 'Colores fieles en videos HD',
        texto: 'Algunos videos en HD que no dicen con qué color se grabaron salían con un tono distinto al exportar. Ahora conservan el suyo.'
      }
    ]
  },
  {
    version: '0.9.17',
    fecha: '2026-12-22',
    resumen: 'El final del video sale limpio, el volumen para redes ya no se pasa y el agente monta clips de varios videos.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Hasta el último cuadro',
        texto: 'Una imagen, un logo o un video puesto encima podía desaparecer un cuadro antes de tiempo y se veía un parpadeo de lo de debajo. Ahora dura exactamente lo que marca la línea de tiempo.'
      },
      {
        icono: 'music',
        titulo: 'Mejor sonido al exportar',
        texto: 'La música de los videos exportados sale con más calidad (el archivo pesa un poco más). Y con el volumen para redes, los golpes fuertes ya no se pasan ni distorsionan.'
      },
      {
        icono: 'image',
        titulo: 'El agente monta varios videos',
        texto: 'Al pedirle una edición, el agente ya puede poner en la pista principal cualquier video o foto de tu biblioteca, o cambiar un clip por otro sin perder su encuadre, su color ni su animación.'
      },
      {
        icono: 'check',
        titulo: 'Recortes que no rompen lo demás',
        texto: 'Cuando el agente recorta y alarga clips en un mismo cambio, las capas, los textos y los sonidos del final siguen enteros. Y si lleva un clip a otra parte de su video, el zoom y el desenfoque animados van con él.'
      }
    ]
  },
  {
    version: '0.9.16',
    fecha: '2026-12-21',
    resumen: 'En los videos 3D, la voz generada llega al editor frase por frase: corriges solo la que salió mal.',
    novedades: [
      {
        icono: 'music',
        titulo: 'La voz de los videos 3D, por frases',
        texto: 'Antes toda la narración de un video 3D llegaba en un solo audio. Ahora cada frase es una pieza: haz clic en la que pronunció mal, escríbela como suena y regenera solo esa. Sale a la misma velocidad que las demás y, si no cabe en su espacio, Obsicut te avisa. Vale para los videos que hagas desde ahora.'
      },
      {
        icono: 'check',
        titulo: 'Regenerar sin cambiar el texto',
        texto: 'El botón Regenerar de una frase ya funciona aunque no cambies nada, para que la voz lo diga otra vez.'
      }
    ]
  },
  {
    version: '0.9.15',
    fecha: '2026-12-21',
    resumen: 'Al cambiar un personaje en un video con Omni, sale igual al de tu foto y sigue igual de un tramo a otro.',
    novedades: [
      {
        icono: 'image',
        titulo: 'Tu personaje, tal cual',
        texto: 'Al editar un video con Omni puedes darle una foto del personaje u objeto, y sale igual: la misma cara, los mismos colores y lo que lleve en la mano. Si editas el video por tramos, cada tramo sigue el último cuadro del anterior, así no cambian la luz ni los detalles de uno a otro. Y Omni ya no deja textos ni marcas de agua.'
      },
      {
        icono: 'check',
        titulo: 'Flow te dice por qué no salió',
        texto: 'Si Flow bloquea un resultado (por ejemplo, porque sale una persona famosa), Obsicut te dice el motivo y que Flow devuelve los puntos, en vez de un error sin explicación. Además ya no se confunde con el video o la foto que subiste al bajar el resultado.'
      },
      {
        icono: 'check',
        titulo: 'El navegador de Flow se cierra contigo',
        texto: 'Al cerrar Obsicut se cierran también los navegadores de Flow y de la voz. Y si quedó uno abierto de antes, Obsicut lo cierra y abre el suyo, en vez de decir que no abrió.'
      }
    ]
  },
  {
    version: '0.9.14',
    fecha: '2026-12-21',
    resumen: 'Cada video del agente tiene un solo proyecto en el editor, aunque lo abras mientras se hace o se rehace.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Sin proyectos duplicados',
        texto: 'Si abrías un video en el editor mientras el agente lo hacía o lo rehacía, al terminar se perdía cuál era su proyecto y la siguiente vez se creaba otro, con la versión vieja. Ahora cada video sigue en su mismo proyecto y la versión nueva entra ahí.'
      }
    ]
  },
  {
    version: '0.9.13',
    fecha: '2026-12-21',
    resumen: 'Los clips de Flow se generan sin pedirte permiso en cada uno, y el navegador de Google vuelve a abrir aunque se haya quedado colgado.',
    novedades: [
      {
        icono: 'video',
        titulo: 'Sin ventanas por cada clip',
        texto: 'Si al crear un video eliges clips y su modelo, ya está decidido: Obsicut los genera sin sacar una ventana por cada uno que dejaba el video parado hasta que la vieras. El gasto sigue limitado por los clips del plan.'
      },
      {
        icono: 'check',
        titulo: 'El costo que avisa es el real',
        texto: 'Al pedir un video por el MCP, el aviso de créditos dice el máximo de clips que de verdad puede hacer (antes decía menos de los que permitía).'
      },
      {
        icono: 'check',
        titulo: 'El navegador de Google ya no se queda colgado',
        texto: 'A veces, al cerrarse el navegador de Flow, una parte se quedaba abierta y la siguiente vez salía «Edge no abrió». Ahora se cierra del todo y, si se cortó a medias, se vuelve a intentar solo.'
      }
    ]
  },
  {
    version: '0.9.12',
    fecha: '2026-12-21',
    resumen: 'Crea en 3D desde el chat, personajes de papel que hablan y gesticulan, y los clips de Google Flow llegan solos aunque se cierre el navegador.',
    novedades: [
      {
        icono: 'cubo',
        titulo: 'Creación 3D sin límites',
        texto: 'Los agentes crean modelos y escenas 3D enteras (con Three.js, sin instalar nada) y las ponen en tu video. En el editor hay un panel «3D» con tus modelos y personajes. Blender es opcional: lo activas tú en Ajustes.'
      },
      {
        icono: 'users',
        titulo: 'Personajes de papel con caras',
        texto: 'Las marionetas 2.5D hablan con el gesto puesto (enfadadas, felices, tristes), giran de perfil sin que les salga otra nariz y la cara ya no cambia de tamaño al abrir la boca. También pueden copiar el movimiento de un video.'
      },
      {
        icono: 'video',
        titulo: 'Los clips de Flow llegan solos',
        texto: 'Los videos de Google Flow se hacen de fondo y se bajan solos, sin que tengas que abrir el navegador ni descargar nada. Si el navegador o Obsicut se cierran a medias, lo que ya se pagó se trae de Flow sin volver a gastar.'
      },
      {
        icono: 'sparkles',
        titulo: 'El conector se llama Obsicut',
        texto: 'Los agentes conectados por MCP ya ven a Obsicut con su nombre (antes salía «recorte»). Si lo tenías conectado en Claude Code se actualiza solo; si copiaste la configuración a mano en otro programa, vuelve a copiarla desde Ajustes.'
      },
      {
        icono: 'check',
        titulo: 'Más arreglos',
        texto: 'Lo que sigue trabajando de fondo (exportar, clips) se recuerda aunque cierres Obsicut, y el agente sabe retomarlo al volver.'
      }
    ]
  },
  {
    version: '0.9.11',
    fecha: '2026-12-19',
    resumen: 'La música que añades ahora se oye bajo la voz, en el editor y en el video exportado.',
    novedades: [
      {
        icono: 'music',
        titulo: 'La música se oye',
        texto: 'La canción que añades entra al 60 % y baja a la mitad mientras hay voz. Antes quedaba casi muda. Si cambias una canción que estaba muy baja, la nueva entra con el volumen normal.'
      },
      {
        icono: 'check',
        titulo: 'También en los videos con la voz incluida',
        texto: 'Al exportar un video de una sola pieza, con la voz ya dentro, la música ya no se apaga. En los proyectos que ya tenían música puedes subirla desde la línea de tiempo.'
      }
    ]
  },
  {
    version: '0.9.10',
    fecha: '2026-12-19',
    resumen: 'Edita curvas y fotogramas clave con más precisión, con un monitor fiel al MP4 y sin avisos al generar imágenes.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Curvas y fotogramas clave',
        texto: 'Ajusta la curva de textos, capas y clips desde su panel. Cambiar un valor ya no mueve ni borra las claves vecinas, y el MP4 sigue exactamente la misma curva que ves en el monitor.'
      },
      {
        icono: 'check',
        titulo: 'Un editor más cómodo',
        texto: 'Cambia el reparto entre el monitor y las pistas, usa el mezclador en el panel derecho, busca en la biblioteca y mueve las piezas con un imán que reconoce todas las pistas. También puedes hacer más con el teclado.'
      },
      {
        icono: 'check',
        titulo: 'El monitor se ve como el MP4',
        texto: 'Los filtros Grano y Trama ya no ponen un velo gris sobre el video en el monitor.'
      },
      {
        icono: 'check',
        titulo: 'Imágenes sin preguntar de nuevo',
        texto: 'Si elegiste un modelo de imágenes, el agente las genera sin pedir permiso cada vez. Los clips de video siguen preguntando, porque gastan créditos.'
      },
      {
        icono: 'check',
        titulo: 'Voz de Google en español',
        texto: 'La voz de Google AI Studio se descarga también cuando tu cuenta está en español.'
      }
    ]
  },
  {
    version: '0.9.9',
    fecha: '2026-12-18',
    resumen: 'Crea tarjetas animadas por capas, títulos con puntos y transiciones de mosaico azul.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Cuatro tarjetas editables',
        texto: 'En Gráficos puedes insertar una comparación, una ficha verificada, una caja de comentarios o una llamada a la acción. La comparación despliega los paneles con una ola de puntos y acerca la cámara a cada lado. Puedes cambiar los textos y ajustar el movimiento.'
      },
      {
        icono: 'check',
        titulo: 'Títulos que se forman con puntos',
        texto: 'En Puntos a tinta, los círculos crecen hasta formar las letras y luego cambia su color. También puedes animar las letras en una ola, combinar dos tipografías y añadir un barrido de luz a una tarjeta.'
      },
      {
        icono: 'check',
        titulo: 'Mosaico azul y cuadrículas',
        texto: 'Prueba la transición Mosaico azul entre dos clips. Para mostrar varias tomas juntas, selecciona sus capas y distribúyelas en una cuadrícula desde la Biblioteca visual.'
      }
    ]
  },
  {
    version: '0.9.8',
    fecha: '2026-12-18',
    resumen: 'Encuentra composiciones de otros proyectos, adapta sus textos y decide qué recursos generar.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Reutiliza tus diseños',
        texto: 'En Efectos, busca por nombre o etiqueta en la biblioteca visual. El agente puede guardar composiciones originales y cambiar sus textos en otro proyecto conservando las capas y las animaciones.'
      },
      {
        icono: 'check',
        titulo: 'Edición con o sin referencia',
        texto: 'El agente puede recuperar efectos de una referencia conocida. Al crear desde cero, recibe tus preferencias si tienes activa la memoria. También puedes ajustar las curvas de animación con valores numéricos.'
      },
      {
        icono: 'check',
        titulo: 'Tú autorizas la generación',
        texto: 'Antes de enviar imágenes o clips desde el kit de creación, revisa el proveedor, la descripción, los archivos y el límite de créditos cuando se conoce. Puedes seguir con edición local y omitir los pedidos pendientes de ese turno.'
      }
    ]
  },
  {
    version: '0.9.7',
    fecha: '2026-12-18',
    resumen: 'Reutiliza textos animados, capas y composiciones entre proyectos y chats del mismo equipo.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Biblioteca visual',
        texto: 'En Efectos, guarda una selección de textos y capas. Insértala en el cabezal de otro proyecto y edita cada elemento por separado. También puedes insertar bandas de cine animadas o recuperar efectos de un proyecto guardado.'
      },
      {
        icono: 'check',
        titulo: 'Textos animados y estilos de capa',
        texto: 'Prueba seis efectos de texto y guarda tus propios estilos. Las curvas de animación se adaptan a la duración del nuevo título. También puedes copiar el encuadre y los efectos de una capa a otra.'
      },
      {
        icono: 'check',
        titulo: 'Recursos para tus agentes',
        texto: 'Los agentes pueden consultar la biblioteca local y reutilizar recursos desde otro chat. Al analizar una referencia, Obsicut puede sugerir estilos de montajes parecidos para que el agente los compruebe antes de elegirlos.'
      }
    ]
  },
  {
    version: '0.9.6',
    fecha: '2026-12-17',
    resumen: 'Reemplaza clips eligiendo el fragmento y exporta sin que se congele la imagen.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Reemplazar clip',
        texto: 'Elige otro archivo, recórrelo y marca la entrada con I o la salida con O. El otro extremo se ajusta para conservar la duración. Usa Ver fragmento antes de confirmar. La pista y los cortes siguientes se mantienen.'
      },
      {
        icono: 'check',
        titulo: 'Exportación rápida con el ritmo correcto',
        texto: 'Obsicut asigna a cada cuadro su tiempo al crear el MP4. Si un video salió congelado, vuelve a exportarlo desde el proyecto con esta versión.'
      },
      {
        icono: 'download',
        titulo: 'Actualizaciones en Mac',
        texto: 'Obsicut vuelve a intentar la descarga si se corta la conexión. Si necesita tu ayuda, explica el motivo y te deja reintentar o abrir la página de descarga.'
      }
    ]
  },
  {
    version: '0.9.5',
    fecha: '2026-12-17',
    resumen: 'Edita títulos con efectos desde el monitor y exporta con cortes más precisos.',
    novedades: [
      {
        icono: 'type',
        titulo: 'Títulos animados que puedes corregir',
        texto: 'Haz doble clic en el texto de una tarjeta editable para corregirlo. Los títulos en la línea de tiempo admiten fondos degradados, entrada de letras en cascada, confeti animado y un barrido de luz. Los subtítulos importados conservan su tipo y pueden ir sin sombra.'
      },
      {
        icono: 'check',
        titulo: 'Retoques puntuales en el mismo chat',
        texto: 'Cambia un texto identificado o ajusta el nivel de audio con una orden concreta. Obsicut puede aplicar el retoque localmente y conservar el resto del montaje. La siguiente revisión evita volver a enviar partes repetidas de la conversación.'
      },
      {
        icono: 'film',
        titulo: 'Cortes y transiciones más precisos',
        texto: 'Corregimos el desfase de los cortes al exportar y un fallo con la transición Aplastar horizontal en Windows. En calidad Alta, las fuentes importadas pueden dibujarse con el motor del monitor. Para adelantar la exportación compatible mientras editas, elige Monitor y exportación en En segundo plano.'
      },
      {
        icono: 'music',
        titulo: 'Audio continuo al exportar un tramo',
        texto: 'Si una voz o un efecto empieza antes del tramo marcado, sigue desde el punto que le corresponde. La exportación mantiene la sincronía con la edición.'
      }
    ]
  },
  {
    version: '0.9.4',
    fecha: '2026-12-16',
    resumen: 'Revisa los cambios del agente antes de reemplazar tu edición, ajusta el audio por pistas y haz retoques rápidos sin consultar al modelo.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Tú decides qué cambios conservar',
        texto: 'Al recibir otra versión puedes mantener tu montaje, combinar los cambios compatibles o reemplazarlo. En Historial puedes recuperar la edición anterior al último cambio del agente incluso después de reabrir el proyecto.'
      },
      {
        icono: 'music',
        titulo: 'Más control del audio por MCP',
        texto: 'Puedes mover y ajustar por separado las voces, la música y los efectos cuando la entrega conserva los originales. Si todo viene mezclado en una sola pista, necesitas las fuentes para editar cada parte.'
      },
      {
        icono: 'type',
        titulo: 'Retoques sin consultar al modelo',
        texto: 'Prueba «Baja solo la música al 20 %» o «Divide en el segundo 4». El chat del editor indica cuándo puede resolver el cambio en tu equipo.'
      },
      {
        icono: 'film',
        titulo: 'Menos trabajo en segundo plano',
        texto: 'El monitor prepara por defecto los tramos cercanos al cabezal. Puedes pausar esa preparación o anticipar también la exportación. Corregimos el color al iniciar un fundido y el espacio de las cifras animadas en las tarjetas 3D.'
      }
    ]
  },
  {
    version: '0.9.2',
    fecha: '2026-12-15',
    resumen: 'El Modo equipo copia mejor una referencia (letra, transiciones, textos editables), no tapa caras y puedes exportar para Premiere y DaVinci.',
    portada: {
      etiqueta: 'Nuevo en Obsicut',
      titulo: 'Prueba el Modo equipo, y edita tus imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, pone a un director, especialistas y un revisor a armar tu video de principio a fin. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'type',
        titulo: 'Copia la letra de una referencia',
        texto: 'El equipo reconoce la tipografía y sus efectos (contorno, sombra, brillo, degradado, giro) de un video de referencia y la deja como texto editable, con su letra en Mis letras. También copia cómo entra, sale y late cada texto, y las transiciones de cada corte.'
      },
      {
        icono: 'check',
        titulo: 'Los textos siguen siendo texto',
        texto: 'Todo el estilo de un texto queda editable a mano, y si algo se pinta dentro de una imagen te avisa. La revisión mira primero lo que el código marca, y el manual del agente se lee por partes: menos gasto por paso.'
      },
      {
        icono: 'film',
        titulo: 'No tapa la cara',
        texto: 'Textos y capas se mueven solos fuera de las caras que detecta en el video, para que nada estorbe a la persona.'
      },
      {
        icono: 'download',
        titulo: 'Exportar editable para Premiere y DaVinci',
        texto: 'Saca tu proyecto como secuencia que se abre en Premiere Pro y DaVinci Resolve, con cortes, capas, velocidad y audio, para seguir editando allá.'
      },
      {
        icono: 'sparkles',
        titulo: 'Cuánto tardó y costó cada video',
        texto: 'Al terminar un video del Modo equipo ves el tiempo y el costo de cada turno y el total.'
      }
    ]
  },
  {
    version: '0.9.1',
    fecha: '2026-12-14',
    resumen: 'El panel Uso muestra cuánto queda de todo con barras: Antigravity, Gemini CLI, la voz y Flow, leídos en silencio.',
    portada: {
      etiqueta: 'Nuevo en Obsicut',
      titulo: 'Prueba el Modo equipo, y edita tus imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, pone a un director, especialistas y un revisor a armar tu video de principio a fin. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'check',
        titulo: 'Antigravity se lee sin abrir su app',
        texto: 'El uso de Antigravity se pide con su propio comando, en silencio: ya no arranca su servidor ni abre su ventana. Se ve con barras por familia de modelos y cuándo se renueva.'
      },
      {
        icono: 'sparkles',
        titulo: 'Gemini CLI con su barra de uso',
        texto: 'Si conectaste Gemini CLI con tu cuenta de Google, el panel Uso muestra cuánto te queda de cada modelo hoy. Y la lista de modelos sale de la que enseña el propio programa.'
      },
      {
        icono: 'music',
        titulo: 'Barras para la voz y para Flow',
        texto: 'La voz de Google muestra cuántas de sus unas 10 frases gratis llevas hoy, y Flow cuánto de tus créditos has gastado. Son un cálculo: Google no dice el total.'
      },
      {
        icono: 'download',
        titulo: 'Los agentes se ponen al día solos',
        texto: 'Cuando Claude Code, Codex, Gemini CLI, Kimi u OpenCode cambian un comando o un nombre de modelo, Obsicut baja el arreglo por su cuenta (firmado, sin mandar nada tuyo) y lo usa al instante, sin esperar una versión nueva. Lo ves en Ajustes, Agentes.'
      }
    ]
  },
  {
    version: '0.9.0',
    fecha: '2026-12-14',
    resumen: 'Recorte ahora es Obsicut: nuevo nombre, nuevo ícono y una imagen más oscura, con acento lima.',
    portada: {
      etiqueta: 'Nuevo en Obsicut',
      titulo: 'Prueba el Modo equipo, y edita tus imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, pone a un director, especialistas y un revisor a armar tu video de principio a fin. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Recorte ahora se llama Obsicut',
        texto: 'Nombre, ventanas, instalador y avisos con la marca nueva. Tus proyectos, ajustes y cuentas conectadas siguen donde estaban: nada se pierde al actualizar.'
      },
      {
        icono: 'palette',
        titulo: 'Ícono y colores nuevos',
        texto: 'El rombo de Obsicut como ícono de la app y en la barra lateral, y una interfaz más oscura y neutra con el acento lima de la marca.'
      }
    ]
  },
  {
    version: '0.8.17',
    fecha: '2026-12-14',
    resumen: 'La voz de Google vuelve a generar en equipos donde AI Studio la rechazaba con el error 403.',
    portada: {
      etiqueta: 'Nuevo en Recorte',
      titulo: 'Prueba el Modo equipo, y edita tus imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, pone a un director, especialistas y un revisor a armar tu video de principio a fin. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'check',
        titulo: 'La voz ya no se rechaza con el 403',
        texto: 'El navegador que genera la voz ahora se presenta como un Chrome normal, y si AI Studio falla, el aviso muestra lo que Google respondió.'
      }
    ]
  },
  {
    version: '0.8.16',
    fecha: '2026-12-13',
    resumen: 'Salir de la cuenta de la voz ya no deja que la sesión regrese sola.',
    portada: {
      etiqueta: 'Nuevo en Recorte',
      titulo: 'Prueba el Modo equipo, y edita tus imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, pone a un director, especialistas y un revisor a armar tu video de principio a fin. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'check',
        titulo: '«Salir» de la voz, ahora sí',
        texto: 'Al salir, Recorte quita su navegador de la voz entero, así que la sesión ya no vuelve sola: la próxima vez entras de cero.'
      }
    ]
  },
  {
    version: '0.8.15',
    fecha: '2026-12-13',
    resumen: 'La voz de Google ya no se queda «agotada» de más, y «Salir» cierra de verdad la sesión.',
    portada: {
      etiqueta: 'Nuevo en Recorte',
      titulo: 'Prueba el Modo equipo, y edita tus imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, pone a un director, especialistas y un revisor a armar tu video de principio a fin. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'check',
        titulo: 'El uso de Antigravity vuelve a consultarse',
        texto: 'Si entraste con la versión anterior, «Actualizar» vuelve a preguntarle cuánto te queda.'
      },
      {
        icono: 'check',
        titulo: 'La voz se reintenta antes',
        texto: 'Si Google rechaza una voz, Recorte la da por agotada solo una hora (antes, hasta la madrugada) y muestra el último error en el panel de Uso.'
      },
      {
        icono: 'check',
        titulo: '«Salir» de la voz funciona',
        texto: 'Al salir de la cuenta de Google de la voz se cierra la sesión de verdad, y se quita el aviso de «agotada».'
      }
    ]
  },
  {
    version: '0.8.14',
    fecha: '2026-12-13',
    resumen: 'Antigravity sigue conectado al actualizar, con su modelo y su uso a la vista.',
    portada: {
      etiqueta: 'Nuevo en Recorte',
      titulo: 'Prueba el Modo equipo, y edita tus imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, pone a un director, especialistas y un revisor a armar tu video de principio a fin. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'check',
        titulo: 'Antigravity sigue conectado',
        texto: 'Al actualizar ya no se desconecta: el botón del modelo y el uso siguen donde estaban. Si Google te pide entrar otra vez, es una sola vez.'
      },
      {
        icono: 'check',
        titulo: 'El agente y el uso siempre a la vista',
        texto: 'Si tu agente necesita iniciar sesión otra vez, la caja de peticiones muestra «Conectar» y el uso en vez de esconderlos.'
      }
    ]
  },
  {
    version: '0.8.13',
    fecha: '2026-12-13',
    resumen: 'Antigravity ya no abre su aplicación mientras trabaja en tu video.',
    portada: {
      etiqueta: 'Nuevo en Recorte',
      titulo: 'Prueba el Modo equipo, y edita tus imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, pone a un director, especialistas y un revisor a armar tu video de principio a fin. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes. Esta versión además evita que Antigravity abra su aplicación mientras trabaja.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'check',
        titulo: 'Sin ventanas inesperadas',
        texto: 'Cuando Antigravity edita tu video dentro de Recorte, ya no puede abrir el IDE de Antigravity ni los visores y editores más comunes de tu computador.'
      },
      {
        icono: 'sparkles',
        titulo: 'Actualización más segura',
        texto: 'Si el cambio al programa nuevo de Antigravity se corta a la mitad, Recorte recupera el anterior solo y no te pide conectar de nuevo.'
      }
    ]
  },
  {
    version: '0.8.12',
    fecha: '2026-12-13',
    resumen: 'Antigravity usa su programa nuevo y ya no se cae al elegir modelo y nivel.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Antigravity con su programa nuevo',
        texto: 'Recorte descarga el programa oficial más reciente de Google, verificado, y actualiza solo el que tenías. Si el cambio falla, el anterior sigue funcionando.'
      },
      {
        icono: 'check',
        titulo: 'Modelos y niveles que sí funcionan',
        texto: 'Cada modelo muestra sus propios niveles de pensamiento, también los nombres con espacios y paréntesis, y elegir uno ya no rompe el chat.'
      },
      {
        icono: 'film',
        titulo: 'Conversaciones que continúan',
        texto: 'El chat con Antigravity sigue donde iba en vez de empezar de cero, y los errores de la cuenta se explican en claro.'
      }
    ]
  },
  {
    version: '0.8.11',
    fecha: '2026-12-12',
    resumen: 'Recorte gasta mucho menos al abrir, y exporta los videos del celular en una fracción del tiempo.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Exportar videos del celular es mucho más rápido',
        texto: 'Los videos verticales y en HDR del celular ahora los lee la tarjeta gráfica: en las pruebas, un reel de 1:22 pasó de casi dos minutos a unos 35 segundos.'
      },
      {
        icono: 'sparkles',
        titulo: 'Abrir Recorte ya no dispara la computadora',
        texto: 'Los programas de IA arrancan cuando los usas, no al abrir. El uso de cada uno se actualiza al abrir su panel.'
      }
    ]
  },
  {
    version: '0.8.10',
    fecha: '2026-12-12',
    resumen: 'El Modo equipo domina toda la edición, y Nano Banana 3 llega a todo el estudio de imagen.',
    portada: {
      etiqueta: 'Nuevo en Recorte',
      titulo: 'Un equipo que sabe de edición, e imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, ahora conoce todo el editor: un director reparte el video entre guion y voz, escenas, textos y sonido, y un revisor lo compara toma por toma con números antes de entregártelo. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'users',
        titulo: 'Un equipo que domina toda la edición',
        texto: 'El director y los especialistas conocen todo el editor (textos y sus animaciones, zoom con curvas, color, capas, sonido, rampas) y lo que sale queda editable en el editor, igual que el video entregado.'
      },
      {
        icono: 'check',
        titulo: 'Un revisor que mide',
        texto: 'Si copias un video, el revisor compara toma por toma con números (zoom, paneo, textos, duración) y devuelve lo que no coincide.'
      },
      {
        icono: 'image',
        titulo: 'Más herramientas para las escenas',
        texto: 'Otros planos de una misma imagen, cambiar solo una parte de una imagen, animarla con movimiento de cámara y aplicar un efecto a un video que ya existe.'
      },
      {
        icono: 'sparkles',
        titulo: 'Nano Banana 3 en todo el estudio',
        texto: 'Editar con IA, Quitar fondo, Tomas cinematográficas y Capas usan Nano Banana 3, con hasta 14 referencias y PNG con fondo transparente.'
      },
      {
        icono: 'film',
        titulo: 'Videos más fiables',
        texto: 'La duración de tu plan aprobado manda sobre un texto largo, un capítulo que no queda se retoma solo, y al retomar un video los clips ya generados se reutilizan sin cobrarse otra vez.'
      },
      {
        icono: 'check',
        titulo: 'Uso real de Antigravity, ahora sí',
        texto: 'El panel Uso muestra las barras con lo que te queda de cada familia de modelos y cuándo se renueva, y ya no aparece el falso «Sin plan» cuando tienes un plan activo.'
      }
    ]
  },
  {
    version: '0.8.9',
    fecha: '2026-12-12',
    resumen: 'El Modo equipo domina toda la edición, y Nano Banana 3 llega a todo el estudio de imagen.',
    portada: {
      etiqueta: 'Nuevo en Recorte',
      titulo: 'Un equipo que sabe de edición, e imágenes con Nano Banana 3',
      texto: 'El Modo equipo, en Beta, ahora conoce todo el editor: un director reparte el video entre guion y voz, escenas, textos y sonido, y un revisor lo compara toma por toma con números antes de entregártelo. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'users',
        titulo: 'Un equipo que domina toda la edición',
        texto: 'El director y los especialistas conocen todo el editor (textos y sus animaciones, zoom con curvas, color, capas, sonido, rampas) y lo que sale queda editable en el editor, igual que el video entregado.'
      },
      {
        icono: 'check',
        titulo: 'Un revisor que mide',
        texto: 'Si copias un video, el revisor compara toma por toma con números (zoom, paneo, textos, duración) y devuelve lo que no coincide.'
      },
      {
        icono: 'image',
        titulo: 'Más herramientas para las escenas',
        texto: 'Otros planos de una misma imagen, cambiar solo una parte de una imagen, animarla con movimiento de cámara y aplicar un efecto a un video que ya existe.'
      },
      {
        icono: 'sparkles',
        titulo: 'Nano Banana 3 en todo el estudio',
        texto: 'Editar con IA, Quitar fondo, Tomas cinematográficas y Capas usan Nano Banana 3, con hasta 14 referencias y PNG con fondo transparente.'
      },
      {
        icono: 'film',
        titulo: 'Videos más fiables',
        texto: 'La duración de tu plan aprobado manda sobre un texto largo, un capítulo que no queda se retoma solo, y al retomar un video los clips ya generados se reutilizan sin cobrarse otra vez.'
      },
      {
        icono: 'check',
        titulo: 'Uso real de Antigravity',
        texto: 'El panel Uso muestra ahora el consumo real de Antigravity y ya no aparece el falso «Sin plan» cuando tienes un plan activo.'
      }
    ]
  },
  {
    version: '0.8.8',
    fecha: '2026-12-12',
    resumen: 'El Modo equipo sabe más de edición y trae más herramientas.',
    novedades: [
      {
        icono: 'users',
        titulo: 'Un equipo que domina toda la edición',
        texto: 'El director y los especialistas conocen todo el editor (textos y sus animaciones, zoom con curvas, color, capas, sonido, rampas) y pueden pedirlo en la receta del video. Lo que sale queda editable en el editor, igual que el video entregado.'
      },
      {
        icono: 'check',
        titulo: 'Un revisor que mide',
        texto: 'Si copias un video, el revisor compara toma por toma con números (zoom, paneo, textos, duración) y devuelve lo que no coincide, en vez de dar por bueno algo «parecido».'
      },
      {
        icono: 'image',
        titulo: 'Más herramientas para las escenas',
        texto: 'El equipo ahora puede sacar otros planos de una misma imagen (Tomas), cambiar solo una parte de una imagen, animar una imagen con movimiento de cámara y aplicar un efecto a un video que ya existe.'
      }
    ]
  },
  {
    version: '0.8.7',
    fecha: '2026-12-12',
    resumen: 'Modo equipo (Beta): un director y especialistas hacen tu video, y Nano Banana 3 llega a todo el estudio de imagen.',
    portada: {
      etiqueta: 'Nuevo en Recorte',
      titulo: 'Un equipo para tu video, e imágenes con Nano Banana 3',
      texto: 'Prueba el Modo equipo, en Beta: un director piensa la idea y reparte el trabajo entre guion y voz, escenas, textos y sonido, y un revisor lo mira antes de entregártelo. Y con Nano Banana 3 editas, recortas, separas en capas y sacas planos de cámara de tus imágenes.',
      estilos: [],
      piezas: [
        { icono: 'users', texto: 'Director' },
        { icono: 'film', texto: 'Escenas' },
        { icono: 'type', texto: 'Textos' },
        { icono: 'music', texto: 'Sonido' },
        { icono: 'sparkles', texto: 'Nano Banana 3' },
        { icono: 'check', texto: 'Revisor' }
      ],
      boton: 'Ir a Ajustes y activarlo',
      destino: 'agentes'
    },
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Modo equipo (Beta)',
        texto: 'Actívalo en Ajustes, en Agentes. Un director reparte el video entre especialistas y un revisor lo comprueba. Funciona con Claude Code y en videos nuevos; si algo falla, sigue el agente de siempre. Cada paso queda apuntado con su tiempo y costo para que compares. Puedes apagarlo cuando quieras.'
      },
      {
        icono: 'image',
        titulo: 'Nano Banana 3 en todo el estudio',
        texto: 'Editar con IA, Quitar fondo, Tomas cinematográficas y Capas usan Nano Banana 3, con hasta 14 referencias y PNG con fondo transparente.'
      },
      {
        icono: 'film',
        titulo: 'Videos más fiables',
        texto: 'La duración de tu plan aprobado manda sobre un texto largo, un capítulo que no queda se retoma solo, y al retomar un video los clips ya generados se reutilizan sin cobrarse otra vez.'
      }
    ]
  },
  {
    version: '0.8.3',
    fecha: '2026-12-11',
    resumen: 'Nuevas «Tomas» en «Editar con IA» y el brillo ya no se corta mientras trabaja.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Brillo continuo al crear',
        texto: 'Mientras Nano Banana trabaja, el brillo sobre la imagen se desliza sin cortes ni reinicios, y la ventana avisa que puede tardar uno o dos minutos.'
      },
      {
        icono: 'film',
        titulo: 'Tomas cinematográficas',
        texto: 'De una sola imagen, «Tomas» saca varios planos de cámara de la misma escena (general, primer plano, contrapicado, cenital, gran angular…), con las mismas personas y el mismo lugar. Eliges los planos o escribes el encuadre que quieras. Con tu cuenta de Flow, sin gastar créditos. También se lo puedes pedir al agente.'
      }
    ]
  },
  {
    version: '0.8.2',
    fecha: '2026-12-10',
    resumen: 'En «Editar con IA»: selecciona zonas, recorta y lleva la imagen a la línea de tiempo.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Selecciona y cambia solo esa parte',
        texto: 'Marca hasta 5 zonas sobre la imagen y pide en cada una cambiar algo, ponerle un color o borrarlo, todo de una vez. «Extraer» deja solo lo marcado, sin fondo.'
      },
      {
        icono: 'check',
        titulo: 'Recortar y a la línea de tiempo',
        texto: 'Recorta libre o en 9:16, 4:5, 1:1 y 16:9, y pon la imagen encima del video con un botón.'
      },
      {
        icono: 'image',
        titulo: 'Letras limpias al quitar el fondo en tu equipo',
        texto: 'El quitafondos del equipo ya vacía también el interior de las letras y los números.'
      }
    ]
  },
  {
    version: '0.8.1',
    fecha: '2026-12-10',
    resumen: 'Quitar fondo con Nano Banana 3 y deshacer en el estudio de imagen.',
    novedades: [
      {
        icono: 'image',
        titulo: 'Quitar fondo con Nano Banana 3',
        texto: 'En Editar con IA, «Quitar fondo» usa tu cuenta de Flow y quita también el interior de letras y círculos (la A, la O, los aros), que el quitafondos del equipo dejaba con color. Si Flow no puede, se hace en tu equipo como antes.'
      },
      {
        icono: 'undo',
        titulo: 'Deshacer y rehacer en Editar con IA',
        texto: 'Botones de deshacer, rehacer y volver a la original (también Ctrl+Z y Ctrl+Y). Tu historial de cada imagen se guarda: al volver a abrir la ventana siguen tus versiones.'
      }
    ]
  },
  {
    version: '0.8.0',
    fecha: '2026-12-10',
    resumen: 'Un estudio para tus imágenes: edítalas con palabras y sepáralas en capas.',
    novedades: [
      {
        icono: 'image',
        titulo: 'Separar en capas',
        texto: 'Una imagen de la biblioteca se separa en capas transparentes (el fondo, las personas, los objetos y los textos), cada una en su sitio, y se apilan en la línea de tiempo para moverlas por separado. Con tu cuenta de Flow, sin gastar créditos. También se lo puedes pedir al agente.'
      },
      {
        icono: 'sparkles',
        titulo: 'Editar con IA, renovado',
        texto: 'Imagen grande, herramientas al lado (Editar, Capas, Borrar, Color, Texto, Estilo y Quitar fondo), una barra para escribir lo que quieres y tus versiones para volver atrás.'
      },
      {
        icono: 'check',
        titulo: 'Las imágenes de Flow vuelven a funcionar',
        texto: 'Google cambió el selector de proporción de Flow y la generación de imágenes fallaba; ya está arreglado.'
      }
    ]
  },
  {
    version: '0.7.7',
    fecha: '2026-12-10',
    resumen: 'Exportar es mucho más rápido: la tarjeta gráfica hace todo el video.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Exportación rápida',
        texto: 'La tarjeta gráfica lee, pinta y codifica el video. Va sola, sin marcar nada; si una edición usa algo que todavía no sabe pintar, se exporta como antes.'
      },
      {
        icono: 'check',
        titulo: 'Se va preparando mientras editas',
        texto: 'Al soltar un cambio, Recorte prepara solo el pedazo que cambió. Cuando pulsas Exportar, muchas veces solo falta unir las partes.'
      },
      {
        icono: 'check',
        titulo: 'Interlineado y flechas',
        texto: 'Ajusta el espacio entre líneas de un texto, y mueve textos e imágenes sobre el video con las flechas del teclado (con Mayús, de a pasos más grandes).'
      }
    ]
  },
  {
    version: '0.7.6',
    fecha: '2026-12-09',
    resumen: 'Nano Banana 3 de Google Flow en Recorte: edita tus imágenes con palabras.',
    novedades: [
      {
        icono: 'image',
        titulo: 'Editar con IA',
        texto: 'Clic derecho a una imagen de la biblioteca y «Editar con IA…»: escribes qué cambiar (el color de un vestido, quitar un objeto, el texto de un cartel) y se crea una imagen nueva. La original no se toca. Puedes elegir imágenes de guía y dejarla sin fondo.'
      },
      {
        icono: 'sparkles',
        titulo: 'Los modelos nuevos de Flow salen solos',
        texto: 'Recorte lee los modelos de imagen que Flow tiene (como Nano Banana 3) cada vez que generas o lees tus saldos, y los ofrece sin esperar una actualización.'
      },
      {
        icono: 'check',
        titulo: 'Más control para el agente',
        texto: 'Un agente conectado por MCP puede crear imágenes con hasta 14 imágenes de referencia para mantener el mismo personaje o producto, y pedir un fondo transparente.'
      }
    ]
  },
  {
    version: '0.7.5',
    fecha: '2026-12-07',
    resumen: 'El chat ya no pierde tus pedidos ni tu material, y se maneja mejor.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Tus pedidos no se pierden',
        texto: '«Seguir donde iba» recuerda el cambio que pediste y no te entrega como nueva una versión idéntica. Si solo dices que no te gusta, te pregunta qué cambiar.'
      },
      {
        icono: 'sparkles',
        titulo: 'Un chat más cómodo',
        texto: 'Los archivos esperan en la caja hasta que envías (también en «Otro video así»), los pasos son los del cambio que pides, puedes hacer scroll también por los lados y la caja crece al escribir.'
      }
    ]
  },
  {
    version: '0.7.3',
    fecha: '2026-12-06',
    resumen: 'El agente maneja casi todo el editor: chroma key, tapar zonas, rampas, audio fino, estabilizar y exportar con todas las opciones.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'El agente llega a más del editor',
        texto: 'Ahora puede poner chroma key, difuminar o tapar zonas (y hacer que sigan lo que tapan), hacer rampas de velocidad, ajustar el audio (voz, ecualizador, compresor y volumen con claves), usar color por zonas, capas de ajuste y marcadores, pasar un clip a Encima, congelar un cuadro, estabilizar y cargar un LUT.'
      },
      {
        icono: 'check',
        titulo: 'Exportar completo desde el agente',
        texto: 'Al pedirle que exporte, elige resolución, calidad, volumen para redes, solo un tramo o solo el audio, igual que en el panel de exportar.'
      }
    ]
  },
  {
    version: '0.7.1',
    fecha: '2026-12-05',
    resumen: 'Separar el audio también funciona en los videos de las pistas Encima y Debajo.',
    novedades: [
      {
        icono: 'music',
        titulo: 'Separar audio en Encima y Debajo',
        texto: 'Clic derecho en un video de Encima o Debajo: «Separar audio». Su sonido pasa a la pista de sonidos, en el mismo lugar, y lo mueves o recortas aparte de la imagen.'
      }
    ]
  },
  {
    version: '0.7.0',
    fecha: '2026-12-05',
    resumen: 'Más sonidos, con botón para oírlos antes de usarlos, y el agente puede crear y elegir sonidos a medida.',
    novedades: [
      {
        icono: 'play',
        titulo: 'Oír antes de usar',
        texto: 'Cada sonido de la biblioteca tiene un botón de reproducir, para escucharlo antes de ponerlo en la línea de tiempo.'
      },
      {
        icono: 'music',
        titulo: '24 sonidos nuevos',
        texto: 'La biblioteca trae 24 sonidos más: golpes, transiciones, avisos y ambientes.'
      },
      {
        icono: 'sparkles',
        titulo: 'Sonidos con IA (opcional)',
        texto: 'En Ajustes puedes activar «Sonidos con IA». Cuando pidas sonidos, el agente decide qué momento clave los necesita, usa los de tu biblioteca y crea uno nuevo solo cuando ninguno encaja; los que crea se quedan guardados en tu biblioteca.'
      }
    ]
  },
  {
    version: '0.6.8',
    fecha: '2026-12-05',
    resumen: 'El panel Medios se maneja como en CapCut: tarjetas limpias y arrastrar a la pista que quieras.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Medios más limpios',
        texto: 'Las tarjetas muestran solo la miniatura, la duración y el nombre. Al pasar el mouse sale un «+» para ponerlo en el cabezal; lo demás está en el clic derecho.'
      },
      {
        icono: 'layers',
        titulo: 'Arrastrar con vista previa',
        texto: 'Arrastra un video o una imagen a la pista de video o a «Encima»: la pista se resalta y ves un fantasma con el largo del medio y el lugar exacto donde va a caer.'
      }
    ]
  },
  {
    version: '0.6.7',
    fecha: '2026-12-04',
    resumen: 'Fundidos de audio, chroma key con gotero, pistas libres para los textos y clips que pasan de la pista de video a «Encima».',
    novedades: [
      {
        icono: 'music',
        titulo: 'Fundidos de audio',
        texto: 'Los sonidos sueltos y las frases de voz entran y salen fundiéndose: arrastra la esquina en la línea de tiempo o ajústalo en el inspector. Suena igual en el monitor y en el MP4.'
      },
      {
        icono: 'sparkles',
        titulo: 'Chroma key con gotero',
        texto: 'En una capa con pantalla verde, toca el gotero, haz clic en el color del monitor y se quita al instante. Puedes ajustar la tolerancia, el suavizado del borde y el derrame.'
      },
      {
        icono: 'layers',
        titulo: 'Pistas libres para los textos',
        texto: 'Arrastra un texto hacia arriba o abajo y cambia de pista (hasta cuatro): ya no se tapan cuando coinciden en el tiempo.'
      },
      {
        icono: 'film',
        titulo: 'Del video a «Encima» y de vuelta',
        texto: 'Arrastra un clip de la pista de video a «Encima» y queda como capa; arrastra una capa a la pista de video y entra como clip en el corte más cercano.'
      }
    ]
  },
  {
    version: '0.6.6',
    fecha: '2026-12-03',
    resumen: '«Igual que el monitor» exporta más rápido, y exportar un tramo ya no falla si hay que volver al camino de siempre.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'El motor, más rápido',
        texto: 'Con «Igual que el monitor» marcado, la tarjeta gráfica trabaja en varios cuadros a la vez, las fotos y logos se mandan una sola vez y los rótulos van dentro de cada cuadro, sin un video aparte. Con muchos rótulos, la memoria ya no crece.'
      },
      {
        icono: 'check',
        titulo: 'Exportar un tramo, sin sorpresas',
        texto: 'Si el motor falla a mitad de un tramo, el reintento con FFmpeg exporta el tramo correcto.'
      },
      {
        icono: 'film',
        titulo: 'FFmpeg sigue por defecto',
        texto: 'Si no marcas la casilla, el MP4 se arma con FFmpeg como siempre.'
      }
    ]
  },
  {
    version: '0.6.5',
    fecha: '2026-12-02',
    resumen: 'Exportar vuelve a ser rápido: el MP4 sale con FFmpeg como antes. Si quieres que salga idéntico al monitor, marca «Igual que el monitor», que ahora también tarda menos.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Exportar rápido otra vez',
        texto: 'El MP4 se arma con FFmpeg por defecto, como antes de la 0.6.4.'
      },
      {
        icono: 'sparkles',
        titulo: '«Igual que el monitor», cuando lo quieras',
        texto: 'En el panel de exportar, la casilla «Igual que el monitor (más lento)» usa el motor de la tarjeta gráfica: rótulos, capas y transiciones salen idénticos a lo que ves al editar.'
      },
      {
        icono: 'check',
        titulo: 'El motor, más ágil',
        texto: 'Con esa casilla marcada, los cuadros van directo al MP4 sin un video intermedio y la tarjeta gráfica se encarga del color. Si algo falla a mitad, se exporta solo por el camino de siempre.'
      }
    ]
  },
  {
    version: '0.6.4',
    fecha: '2026-12-01',
    resumen: 'Un solo motor: el monitor y el MP4 se pintan con la tarjeta gráfica, así que lo que ves al editar es lo que sale. Y el video del agente llega al editor listo para retocar.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Lo que ves es lo que sale',
        texto: 'El monitor y la exportación usan el mismo motor con la tarjeta gráfica: color, LUT, zonas, zoom, cámara, capas y transiciones se ven igual al editar que en el MP4. Si tu equipo no puede, se usa el camino de siempre.'
      },
      {
        icono: 'layers',
        titulo: 'Capas con todos sus efectos',
        texto: 'Esquinas redondeadas, borde, sombra, desenfoque, modos de fusión, la escena 2.5D y los textos «detrás» salen en el MP4 tal como en el monitor.'
      },
      {
        icono: 'film',
        titulo: 'Transiciones fieles',
        texto: 'Las 38 transiciones (barridos, círculos, reloj, nube, zoom…) se ven en el monitor como en el video final.'
      },
      {
        icono: 'type',
        titulo: 'Rótulos idénticos',
        texto: 'Los rótulos del MP4 se dibujan con lo mismo que el monitor: misma letra, mismo tamaño y misma animación.'
      },
      {
        icono: 'wand',
        titulo: 'El video del agente, editable',
        texto: 'Lo que arma el agente (también los videos 3D) llega al editor con el titular, los textos, la voz, la música y el cierre en sus pistas, listo para retocar. Y «Llenar el cuadro» en cada clip.'
      }
    ]
  },
  {
    version: '0.6.3',
    fecha: '2026-11-30',
    resumen: 'Un editor más ordenado: un solo menú, el inspector por pestañas, «Modo Pro» para las herramientas avanzadas y un monitor más grande. Y estabilizar y exportar funcionan con el FFmpeg más nuevo.',
    novedades: [
      {
        icono: 'pantalla',
        titulo: 'Más espacio para editar',
        texto: 'Un solo menú a la izquierda, angosto mientras editas. El chat se pliega cuando editas a mano y el monitor crece. Los nombres de las herramientas, sin jerga.'
      },
      {
        icono: 'sliders',
        titulo: 'Inspector por pestañas',
        texto: 'Al elegir un clip, sus ajustes salen ordenados en Básico, Audio, Velocidad, Animación, Color e IA. Solo ves las pestañas que sirven para ese clip.'
      },
      {
        icono: 'settings',
        titulo: 'Modo Pro',
        texto: 'Un interruptor arriba a la derecha muestra las herramientas avanzadas: marcas, entrada y salida, «Extraer», borrar a un lado del cabezal y el monitor de origen. Viene apagado.'
      },
      {
        icono: 'trash',
        titulo: 'Fuera lo que sobraba',
        texto: 'Se quitaron el recortador de reels de las primeras versiones y el modo paso a paso (Guion, Voz, Video). Las creaciones viejas con video se abren directo en el editor.'
      },
      {
        icono: 'check',
        titulo: 'Estabilizar y exportar, arreglados',
        texto: 'Estabilizar vuelve a quitar bien el temblor y las capas con fundido se exportan sin error con el FFmpeg más nuevo, el que baja la app en Windows.'
      }
    ]
  },
  {
    version: '0.6.2',
    fecha: '2026-11-30',
    resumen: 'Filtros de película por clip, la transición Nube, letras que se juntan y subtítulos palabra por palabra en los videos del agente.',
    novedades: [
      {
        icono: 'sliders',
        titulo: 'Filtros por clip',
        texto: 'Cada clip puede llevar su propio grano, polvo, trama, viñeta o parpadeo: un recuerdo con grano entre tomas limpias. Elige el clip y abre «Película (solo el clip)» en Efectos.'
      },
      {
        icono: 'film',
        titulo: 'Transición Nube',
        texto: 'El siguiente clip entra a manchas suaves, como humo o un recuerdo. Se ve igual en el monitor y en el MP4 (tarda un poco más en exportar).'
      },
      {
        icono: 'type',
        titulo: 'Letras que se juntan',
        texto: 'Una entrada nueva para los textos: las letras llegan separadas y se juntan en el título, también con caja.'
      },
      {
        icono: 'sparkles',
        titulo: 'Copiar un estilo, más fiel',
        texto: 'El porcentaje ya cuenta que Recorte recorta a la persona y trae música, y los subtítulos palabra por palabra llegan al editor pintándose al ritmo de la voz.'
      },
      {
        icono: 'image',
        titulo: 'Personajes que se mueven, por MCP',
        texto: 'Tu agente externo ya puede pedir a Flow un clip sobre verde y recibirlo sin fondo, listo para usar como capa.'
      }
    ]
  },
  {
    version: '0.6.1',
    fecha: '2026-11-30',
    resumen: 'Atajos que se pueden cambiar, punto de anclaje y curvas libres en los fotogramas, marca global y un monitor más fiel al MP4.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Punto de anclaje y curvas libres',
        texto: 'Las capas giran y crecen desde el punto que elijas, y lo arrastras en el monitor. Los fotogramas clave aceptan curvas libres (bézier).'
      },
      {
        icono: 'film',
        titulo: 'Atajos que puedes cambiar',
        texto: 'Los atajos de la línea de tiempo se editan en Ajustes → Atajos.'
      },
      {
        icono: 'image',
        titulo: 'Marca global y guía de primer uso',
        texto: 'Tus colores, letra y logo valen para todos los proyectos nuevos. Y hay una guía para tu primer uso.'
      },
      {
        icono: 'clock',
        titulo: 'Modo «Mi equipo es lento»',
        texto: 'En Ajustes → Rendimiento, el monitor usa copias de 720p de los videos grandes. El MP4 siempre sale del original.'
      },
      {
        icono: 'film',
        titulo: 'Monitor y MP4, igual',
        texto: 'Los rótulos usan Arial y el mismo borde en ambos, y los degradados y la viñeta ya no hacen bandas. El collage y el antes/después llegan al editor como capas editables.'
      }
    ]
  },
  {
    version: '0.6.0',
    fecha: '2026-11-29',
    resumen: 'Nueva tarjeta Cine 3D: escenas 3D a medida, con calidad de comercial. Y la música ya no se pone sola.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Tarjeta Cine 3D',
        texto: 'El agente arma una escena 3D a medida para tu video: un producto por dentro con su corte técnico, cómo funciona algo, un tutorial o una historia con personajes. Lleva luces y cámaras de comercial, y encima el texto del Explicativo, palabra por palabra.'
      },
      {
        icono: 'music',
        titulo: 'Sin música si no la pides',
        texto: 'Los videos ya no llevan música por su cuenta. Si quieres música, pídela o sube la tuya.'
      },
      {
        icono: 'cubo',
        titulo: 'Explicativo 3D, mejorado',
        texto: 'Las escenas tienen su propia luz y su fondo. Los íconos salen sólidos en 3D. Hay un modelo nuevo de sonrisa y, si subes tu logo, sale al final, cuando termina la voz.'
      }
    ]
  },
  {
    version: '0.5.6',
    fecha: '2026-11-28',
    resumen: 'La tarjeta Motivacional vuelve a enseñar su vista previa.',
    novedades: [
      {
        icono: 'image',
        titulo: 'La vista de Motivacional, arreglada',
        texto: 'En el inicio, la tarjeta Motivacional salía con la imagen rota. Ahora enseña su vista previa como las demás, y al pasar el ratón se reproduce.'
      }
    ]
  },
  {
    version: '0.5.5',
    fecha: '2026-11-28',
    resumen: 'El Explicativo 3D, rehecho: una pieza que cambia con la historia, clips, música y texto palabra por palabra. Y los efectos de sonido ahora son grabaciones reales.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Explicativo 3D, rehecho',
        texto: 'Un solo mundo 3D que la cámara recorre: cada cosa entra en la palabra que la nombra, con tarjetas, titular, contador y el texto palabra por palabra. El agente modela la pieza central de la historia (la muela, la pierna) y la hace cambiar en cada momento; queda guardada para los siguientes videos.'
      },
      {
        icono: 'film',
        titulo: 'Combina clips, imágenes y música',
        texto: 'En el Explicativo 3D caben tus clips o los de Google Flow (en una ventana, a pantalla completa o sin fondo encima del mundo), imágenes recortadas que se paran en la escena y música que baja sola cuando habla la voz.'
      },
      {
        icono: 'volumen',
        titulo: 'Efectos de sonido reales, y solo si hacen falta',
        texto: 'Se acabaron los «pop» y «whoosh» inventados en cada corte. El agente ya no pone efectos por costumbre: solo si los pides o si lo que se ve hace ese ruido. Y los que pone son grabaciones reales (una campanilla, un corcho, unas monedas), también en los estilos 3D.'
      },
      {
        icono: 'clock',
        titulo: 'Más rápido y a la medida',
        texto: 'La voz del Explicativo va al ritmo de los videos para redes, el guion respeta la duración que pides y el agente revisa una vez y entrega, sin dar vueltas.'
      }
    ]
  },
  {
    version: '0.5.4',
    fecha: '2026-11-28',
    resumen: 'La línea de tiempo ya no salta al reproducir y la edición con Omni se baja bien.',
    novedades: [
      {
        icono: 'film',
        titulo: 'La línea de tiempo quieta al reproducir',
        texto: 'Al reproducir, la línea de tiempo subía y bajaba sin parar: el medidor de sonoridad (LUFS) aparecía y desaparecía y la barra de herramientas pasaba a dos líneas. Ahora la barra se queda en su sitio.'
      },
      {
        icono: 'sparkles',
        titulo: 'Editar con Omni, más fiable',
        texto: 'Recorte baja el video que editó Omni y no otro de los del proyecto de Flow. Avisa si el trozo dura menos de 3 s (Flow no los edita) en vez de dejar la cuenta descansando.'
      }
    ]
  },
  {
    version: '0.5.3',
    fecha: '2026-11-28',
    resumen: 'Pídele al agente que edite un clip con Omni de Google Flow: otro fondo, otra persona, otra luz.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Editar un clip con Omni 1.2 Flash',
        texto: 'Dile al agente (o a Claude por el conector) qué cambiar en un clip: «ponle otro paisaje», «cámbiale la persona». Corta ese tramo (hasta 10 s), te dice cuántos puntos de Flow cuesta y, si aceptas, lo edita con Omni y lo pone encima del tramo con el sonido original. Se quita con Ctrl+Z.'
      }
    ]
  },
  {
    version: '0.5.2',
    fecha: '2026-11-28',
    resumen: 'Los textos se animan y se pintan como en CapCut, las voces se eligen escuchándolas y la línea de tiempo se maneja más rápido.',
    novedades: [
      {
        icono: 'efectos',
        titulo: 'Animaciones de texto: entrada, salida y en bucle',
        texto: 'En el texto elegido, tres pestañas con tarjetas que muestran cada animación moviéndose. Toca una y se ve al momento en el monitor. Hay entradas nuevas (desde grande, desde un lado), una salida que se agranda y bucles para que el texto lata, respire o se balancee mientras está.'
      },
      {
        icono: 'type',
        titulo: 'Estilos de texto listos y los tuyos',
        texto: 'Tarjetas «Aa» con estilos listos (con borde, con sombra, con caja, neón…). Arregla un texto como te guste y guárdalo con «Guardar este estilo como mío» para usarlo en cualquier proyecto.'
      },
      {
        icono: 'sparkles',
        titulo: 'Brillo, y letra y color más fáciles',
        texto: 'Los textos sin caja pueden llevar un brillo de color alrededor. La letra se elige viendo cada una escrita con su forma, y el color con gotero, los colores que ya usa el proyecto o la paleta.'
      },
      {
        icono: 'music',
        titulo: 'Voces que se escuchan antes',
        texto: 'Al poner una frase de voz en el editor, las voces son tarjetas con ▶ para oírlas. Mientras se genera aparece un aviso en el centro con lo que va a decir, los segundos que lleva y Cancelar.'
      },
      {
        icono: 'scissors',
        titulo: 'La línea de tiempo, más rápida',
        texto: 'Q y W borran lo que queda a la izquierda o a la derecha del cabezal en el clip y cierran el hueco. La barra cambia según lo que elijas, los textos muestran cuánto dura su animación y la música puede subir al empezar y bajar al terminar.'
      },
      {
        icono: 'girar',
        titulo: 'Cada ajuste con ↺ y ◆',
        texto: 'Tamaño, opacidad, giro y sitio de un texto tienen su fotograma clave al lado, con flechas para ir de una clave a otra. Cada número tiene ↺ para volver a su valor de siempre.'
      }
    ]
  },
  {
    version: '0.5.1',
    fecha: '2026-11-27',
    resumen: 'Buscar actualizaciones ya no falla cuando GitHub anda lento.',
    novedades: [
      {
        icono: 'download',
        titulo: 'Las actualizaciones, sin errores raros',
        texto: 'Si GitHub no responde un momento, Recorte lo vuelve a intentar solo y te lo dice en palabras claras, en vez de mostrar un error largo en inglés.'
      }
    ]
  },
  {
    version: '0.5.0',
    fecha: '2026-11-27',
    resumen: 'La portada se diseña como en CapCut: eliges la imagen y luego la editas a pantalla completa, con el título directo sobre ella.',
    novedades: [
      {
        icono: 'image',
        titulo: 'La portada, en dos pasos',
        texto: 'Primero eliges la imagen: un momento del video en su tira de cuadros, una imagen de tu equipo o una foto de la biblioteca. Luego la diseñas a pantalla completa. Si el video ya tiene portada, se abre directo en el diseño.'
      },
      {
        icono: 'type',
        titulo: 'El título, sobre la portada',
        texto: 'Tócalo para elegirlo: arrástralo (se queda en el centro solo), agrándalo desde las esquinas, ensánchalo desde los lados y gíralo con el tirador de arriba. Haz doble clic para escribir encima.'
      },
      {
        icono: 'palette',
        titulo: 'Letra y color, a la vista',
        texto: 'Una barra encima del título cambia la letra (cada una se ve con su forma), el tamaño, la negrita, la cursiva, las mayúsculas, el color, el contorno y la caja. El color se toma con el gotero, de los colores del cuadro o de la paleta.'
      },
      {
        icono: 'lapiz',
        titulo: 'La portada en la línea de tiempo',
        texto: 'El botón de la portada muestra su miniatura. Pasa el mouse encima y toca la × para quitarla sin abrir nada.'
      }
    ]
  },
  {
    version: '0.4.4',
    fecha: '2026-11-27',
    resumen: 'La portada, como en CapCut; los videos del agente se ven igual de bien en el editor, y el equipo ya no se congela al exportar.',
    novedades: [
      {
        icono: 'image',
        titulo: 'La portada, como en CapCut',
        texto: 'Elige el momento en la tira de cuadros del video o sube una imagen de cualquier carpeta de tu equipo. Escribe el título, toca uno de sus estilos y arrástralo encima. La vista tiene la forma de tu video, sea vertical u horizontal.'
      },
      {
        icono: 'palette',
        titulo: 'El color, sin manchas',
        texto: 'El oscurecido de los títulos del agente, las capas de ajuste y el color de cada clip se calculan con más precisión: lo oscuro y las texturas ya no salen a manchas ni a escalones, ni en el MP4 ni al reproducir en el monitor.'
      },
      {
        icono: 'type',
        titulo: 'Las letras del agente, iguales en el editor',
        texto: 'Al pasar un video del agente al editor, cada título conserva su letra y su sombra suave, sin el borde grueso.'
      },
      {
        icono: 'clock',
        titulo: 'El equipo ya no se congela al exportar',
        texto: 'Con muchos subtítulos o capas, la exportación usa la mitad de memoria y muchos menos recursos, con prioridad baja: puedes seguir usando el equipo mientras tanto.'
      },
      {
        icono: 'settings',
        titulo: 'Tu navegador para las cuentas',
        texto: 'La voz de Google y Flow se abren en tu navegador predeterminado (Chrome, Edge, Brave, Vivaldi u Opera). Si es Firefox o Safari, se usa Edge o Chrome, y Ajustes te lo dice.'
      }
    ]
  },
  {
    version: '0.4.3',
    fecha: '2026-11-26',
    resumen: 'Portada para tus videos, como en CapCut, y dos arreglos: exportar con cientos de capas y volver a conectar tu cuenta de Google.',
    novedades: [
      {
        icono: 'image',
        titulo: 'Portada para tu video',
        texto: 'Toca «Portada», al lado de la pista de video, y elige un momento del video o una foto, con un título si quieres. El MP4 la lleva como su miniatura y, si lo dejas marcado, también en su primer cuadro: Instagram, TikTok y WhatsApp toman ese.'
      },
      {
        icono: 'download',
        titulo: 'Exporta aunque tenga cientos de capas',
        texto: 'Un video con muchos subtítulos o gráficos ya no falla al exportar con «ENAMETOOLONG».'
      },
      {
        icono: 'volumen',
        titulo: 'Vuelve a conectar tu cuenta de Google',
        texto: 'Si cambiaste la contraseña o cerraste la sesión en otro lado, «Conectar cuenta» ya no se queda a medias: borra la sesión vieja y te deja entrar de nuevo, con esa cuenta o con otra. «Salir» también la cierra, y si algo falla, Ajustes te dice qué.'
      }
    ]
  },
  {
    version: '0.4.2',
    fecha: '2026-11-23',
    resumen: 'El editor se maneja como uno serio: números que se arrastran, la línea de cada fotograma clave, 37 transiciones y el volumen en LUFS.',
    novedades: [
      {
        icono: 'sliders',
        titulo: 'Ajustes que se arrastran',
        texto: 'En el panel de la derecha, cada ajuste es una fila con su número: arrástralo a los lados para cambiarlo (con Mayús, fino), haz clic para escribirlo o muévelo con las flechas. La ↺ lo devuelve a como venía.'
      },
      {
        icono: 'key',
        titulo: 'La línea de cada fotograma clave',
        texto: 'Debajo de un ajuste animado ves sus rombos y cómo cambia el valor. Arrastra un rombo para moverlo en el tiempo, haz doble clic para quitarlo y clic en la línea para llevar el cabezal ahí.'
      },
      {
        icono: 'film',
        titulo: '37 transiciones',
        texto: 'Pasar por negro, tapar y destapar, cortinas, barridos suaves, reloj, puertas, persianas, iris, aplastar y más, en cinco familias y con una muestra que se mueve. Se ven como un bloque en el corte que estiras desde su borde, y en el editor se ven igual que en el MP4.'
      },
      {
        icono: 'volumen',
        titulo: 'Escuchar una pista sola y medir en LUFS',
        texto: 'La «S» de cada pista de audio deja sonar solo esa mientras editas (el MP4 suena entero). El mezclador mide la sonoridad en LUFS, como las redes, que dejan los videos en −14.'
      },
      {
        icono: 'clock',
        titulo: 'Barra de zoom y código de tiempo',
        texto: 'Debajo de la línea de tiempo, una barra que recorres arrastrando y que acerca o aleja desde sus bordes. Y un clic en el código de tiempo deja escribir a qué momento ir.'
      }
    ]
  },
  {
    version: '0.4.1',
    fecha: '2026-11-23',
    resumen: 'El editor corta el audio como uno serio, la foto de encima alarga el video y llegan los gráficos con texto editable.',
    novedades: [
      {
        icono: 'scissors',
        titulo: 'Cortar el audio',
        texto: 'Divide con S una frase de la narración, un sonido o la música (no el video), recórtalos por los bordes, muévelos y borra un trozo. Un pedazo recortado se vuelve a estirar hasta donde llegaba su audio. Lo que oyes en el editor es lo que suena en el MP4.'
      },
      {
        icono: 'image',
        titulo: 'Una foto que alarga el video',
        texto: 'Estira una imagen de encima más allá del final y el video dura hasta donde acaba ella, con negro detrás. Si la acortas, el negro se va con ella. Sirve para que el video llegue hasta que termine la música.'
      },
      {
        icono: 'layers',
        titulo: 'Gráficos con texto editable',
        texto: 'Tarjetas, rótulos con su caja y botones hechos de textos que cambias cuando quieras, con tus propias letras. Se ven igual en el editor y en el video.'
      },
      {
        icono: 'type',
        titulo: 'Subtítulos solo si los pides',
        texto: 'El agente ya no pone subtítulos a todo lo que lleva voz: los pone cuando los pides, y aprende en qué tipo de videos los quieres.'
      }
    ]
  },
  {
    version: '0.4.0',
    fecha: '2026-11-22',
    resumen: 'El editor ya anima como un estudio: entradas y salidas, fotogramas clave en los textos con curvas, esquinas, borde y sombra en las capas, y varias a la vez.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Entradas y salidas',
        texto: 'Las capas se van fundiéndose, encogiéndose o por un lado, y los textos se funden, se encogen o se desenfocan. Tú eliges cuánto dura cada una. Dos entradas nuevas para textos: de borroso a nítido, entero o palabra a palabra.'
      },
      {
        icono: 'type',
        titulo: 'Textos con fotogramas clave',
        texto: 'Anima el sitio, el tamaño, el giro y la opacidad de un texto con ◆, como en las capas: un título que cruza la pantalla, crece mientras se lee o se desvanece. Cada tramo con su curva: suave, lineal, acelera, frena o se pasa y vuelve.'
      },
      {
        icono: 'image',
        titulo: 'Esquinas, borde y sombra',
        texto: 'Redondea una foto hasta hacerla un círculo, ponle un borde de color o una sombra debajo. Se ve igual en el editor y en el video.'
      },
      {
        icono: 'layers',
        titulo: 'Orden, ocultar, bloquear y copiar el estilo',
        texto: 'Trae una capa al frente o mándala al fondo, oculta o bloquea una sola capa o un texto, duplícalo con Ctrl+D y pasa el estilo de uno a otro con Ctrl+Alt+C y Ctrl+Alt+V.'
      },
      {
        icono: 'seleccion',
        titulo: 'Varias a la vez',
        texto: 'Con Ctrl + clic en el monitor eliges varias capas y textos: muévelos juntos, alinéalos o repártelos con el mismo espacio.'
      }
    ]
  },
  {
    version: '0.3.0',
    fecha: '2026-11-22',
    resumen: 'El editor gana las herramientas de capas y textos: estilo completo de la letra, tiradores para agrandar, girar y recortar, y guías con zona segura.',
    novedades: [
      {
        icono: 'type',
        titulo: 'Textos con todo su estilo',
        texto: 'Contorno y sombra con su color, alinear a la izquierda o a la derecha, espaciado entre letras, MAYÚSCULAS, opacidad y giro. Lo que ves en el editor sale igual en el video.'
      },
      {
        icono: 'layers',
        titulo: 'Agranda, gira y recorta en el monitor',
        texto: 'Elige una capa: las esquinas cambian su tamaño, el tirador redondo la gira (con Mayús, de 15 en 15°) y los de los lados la recortan. También se voltea. A un texto lo agrandas y lo giras igual. Alt + flechas lo mueve un poco.'
      },
      {
        icono: 'zonaSegura',
        titulo: 'Guías y zona segura',
        texto: 'Con el botón del monitor ves la zona segura (lo que siempre se ve y dónde van los textos). Al arrastrar, todo se pega a los bordes, al centro, a los tercios y a las otras capas. Alt lo suelta.'
      },
      {
        icono: 'download',
        titulo: 'Python, listo de una vez',
        texto: 'Al bajar Python desde Ajustes se instalan también sus paquetes: separar a la persona, animar una imagen y transcribir funcionan sin otro paso.'
      }
    ]
  },
  {
    version: '0.2.2',
    fecha: '2026-11-21',
    resumen: 'En Mac, FFmpeg se baja en una versión probada: la más nueva fallaba al exportar capas con fundido.',
    novedades: [
      {
        icono: 'download',
        titulo: 'Exportar en Mac, sin sorpresas',
        texto: 'Recorte baja FFmpeg 9.0.2 en Mac en vez de la última versión que salga: la 9.1 fallaba al exportar videos con capas que entran con fundido.'
      }
    ]
  },
  {
    version: '0.2.1',
    fecha: '2026-11-20',
    resumen: '«Abrir en el editor» siempre te deja entrar, también después de pedir un cambio en el chat.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Al editor, siempre',
        texto: 'Después de pedir un cambio en la conversación, el botón a veces no hacía nada mientras preparaba la versión nueva. Ahora avisa al instante, y si tarda o falla te abre tu proyecto igual: la versión nueva entra en cuanto está lista, como un paso que se deshace con Ctrl+Z.'
      }
    ]
  },
  {
    version: '0.2.0',
    fecha: '2026-11-20',
    resumen: 'Recorte 0.2: la sección «Estilos». Eliges cómo se ve tu video y el agente lo hace en 3D en tu equipo, sin gastar créditos.',
    portada: {
      etiqueta: 'Nuevo en Recorte',
      titulo: 'Tu video, en el estilo que elijas',
      texto: 'Plastilina, papel, neón, un teatrito, una maqueta… Elige un estilo y el agente cuenta tu tema con ese aspecto, en 3D y en tu equipo. Sin gastar créditos.',
      estilos: ['escenario-con-foco', 'plastilina', 'diorama-miniatura', 'neon', 'papel-desplegable', 'inflado', 'low-poly'],
      boton: 'Ver los estilos',
      destino: 'estilos'
    },
    novedades: [
      {
        icono: 'palette',
        titulo: 'Estilos para tus videos',
        texto: 'Siete estilos en 3D con su vista previa, en «Estilos». Añade los que te gusten como tarjetas debajo de la caja o pruébalos con «Probar ya».'
      },
      {
        icono: 'cubo',
        titulo: 'Hechos en 3D en tu equipo',
        texto: 'Luz de verdad, sombras suaves, desenfoque y sonido a la medida. El agente cuenta tu tema con ese aspecto y no gasta créditos.'
      },
      {
        icono: 'sparkles',
        titulo: 'Personajes que hablan',
        texto: 'Si tu video tiene protagonista, el agente lo hace del material del estilo y le mueve la boca al ritmo de la voz.'
      },
      {
        icono: 'layers',
        titulo: 'Las tarjetas, en una fila',
        texto: 'Debajo de la caja, en una sola fila con flechas: la caja queda con más espacio.'
      }
    ]
  },
  {
    version: '0.1.100',
    fecha: '2026-11-20',
    resumen: 'Quien instala Recorte por primera vez ve la presentación de los estilos.',
    novedades: [
      {
        icono: 'gift',
        titulo: 'Bienvenida con los estilos',
        texto: 'Quien instala Recorte por primera vez ve la presentación de los estilos con sus videos, en vez de solo la última nota.'
      },
      {
        icono: 'sparkles',
        titulo: 'El aviso de actualización cuenta lo importante',
        texto: 'Si todavía no tienes los estilos, el aviso de versión nueva te dice que llegaron, aunque la última versión traiga un cambio chico.'
      }
    ]
  },
  {
    version: '0.1.99',
    fecha: '2026-11-20',
    resumen: 'Los estilos salen en un orden pensado, con Plastilina primero.',
    novedades: [
      {
        icono: 'palette',
        titulo: 'Los estilos, en vitrina',
        texto: 'En «Estilos» salen primero los que añadiste y después el resto en un orden pensado, empezando por Plastilina, en vez de por orden alfabético.'
      }
    ]
  },
  {
    version: '0.1.98',
    fecha: '2026-11-20',
    resumen: 'Tú eliges qué estilos salen como tarjetas: ya no viene ninguno añadido.',
    novedades: [
      {
        icono: 'palette',
        titulo: 'Tus tarjetas, las que tú añadas',
        texto: 'Debajo de la caja salen solo los estilos que añadas desde «Estilos». Ya no aparecen tres añadidos por su cuenta.'
      }
    ]
  },
  {
    version: '0.1.97',
    fecha: '2026-11-20',
    resumen: 'Nueva sección «Estilos»: eliges cómo se ve tu video y el agente lo hace en 3D en tu equipo, sin gastar créditos.',
    novedades: [
      {
        icono: 'palette',
        titulo: 'Estilos para tus videos',
        texto: 'Siete estilos en 3D con su vista previa, en «Estilos». Añádelos como tarjetas debajo de la caja o pruébalos con «Probar ya».'
      },
      {
        icono: 'cubo',
        titulo: 'Hechos en 3D en tu equipo',
        texto: 'Luz de verdad, sombras suaves, desenfoque y sonido a la medida. El agente cuenta tu tema con ese aspecto y no gasta créditos.'
      },
      {
        icono: 'sparkles',
        titulo: 'Personajes que hablan',
        texto: 'Si tu video tiene protagonista, el agente lo hace del material del estilo y le mueve la boca al ritmo de la voz.'
      },
      {
        icono: 'layers',
        titulo: 'Las tarjetas, en una fila',
        texto: 'Debajo de la caja, en una sola fila con flechas: la caja queda con más espacio.'
      }
    ]
  },
  {
    version: '0.1.96',
    fecha: '2026-11-19',
    resumen: 'Al copiar un video, el agente mira de cerca su texto, cómo entra cada cosa y cómo termina.',
    novedades: [
      {
        icono: 'search',
        titulo: 'Copia la letra y su animación',
        texto:
          'El análisis de una referencia ahora le muestra al agente el texto de cerca y cuadro a cuadro: su letra, sus colores, si lleva sombra y si parpadea, se escribe o se mueve. Así lo copia, en vez de poner su letra de siempre con sombra.'
      },
      {
        icono: 'film',
        titulo: 'Ve todo el video y su cierre',
        texto:
          'Ve el video entero en una hoja, lo que pasa dentro de cada toma (de dónde entra cada producto) y cómo termina. Si la referencia cierra con un logo o tu Instagram, lo copia con tus datos o te los pregunta; ya no lo quita por su cuenta.'
      }
    ]
  },
  {
    version: '0.1.95',
    fecha: '2026-11-19',
    resumen: 'El chat de los videos hechos por el agente usa el agente que eliges en la caja.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'El agente que eliges es el que responde',
        texto:
          'En los videos que hizo el agente, el «Cambio rápido» del editor iba al agente de siempre aunque eligieras otro en la caja. Ahora responde el agente y modelo que elegiste, con tu voz, Flow y «Pregúntame antes», y además sabe dónde estás en el editor.'
      }
    ]
  },
  {
    version: '0.1.94',
    fecha: '2026-11-19',
    resumen: 'El agente sabe solo dónde estás en el editor: «cambia esto» o «corta aquí» se entienden sin explicarlo.',
    novedades: [
      {
        icono: 'search',
        titulo: 'El agente ve dónde estás',
        texto: 'Sabe en qué segundo está el cabezal y qué tienes elegido (un clip, un texto, una capa, un sonido…), sin que actives nada. Pídele «cambia esto» o «corta aquí» y lo entiende. Funciona en el chat de cualquier proyecto y desde Claude Code o Codex por MCP.'
      },
      {
        icono: 'check',
        titulo: 'Un chat más limpio',
        texto: 'Se fueron la pastilla del cabezal y la fila «Automático»: la edición completa se pide en el chat, y «Proponer clips» es «Generar lote», arriba.'
      }
    ]
  },
  {
    version: '0.1.93',
    fecha: '2026-11-19',
    resumen: 'El chat de cualquier proyecto trae la caja completa: eliges agente, modelo, imágenes, clips y voz.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'La caja completa en todos los proyectos',
        texto: 'El chat de un proyecto que editas a mano trae ahora lo mismo que el de una conversación: el agente, el modelo y cuánto piensa, imágenes y clips de Flow, la voz y «Pregúntame antes». El «+» añade fotos, videos o una carpeta a tu biblioteca.'
      },
      {
        icono: 'check',
        titulo: 'Cada proyecto recuerda lo que eliges',
        texto: 'Lo que eliges en la caja se guarda en el proyecto y el agente lo respeta: edita con ese agente y modelo, no genera imágenes, clips ni voz si no lo permites, y te pide permiso antes de gastar créditos.'
      },
      {
        icono: 'layers',
        titulo: 'Menús que caben en el chat',
        texto: 'El menú de modelos del chat del editor ya no se corta: se abre completo, con los agentes arriba.'
      }
    ]
  },
  {
    version: '0.1.92',
    fecha: '2026-11-19',
    resumen: 'Una puesta a punto del diseño: el editor más limpio, conversaciones más fáciles de leer y Ajustes por secciones.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Un editor más limpio',
        texto: 'Las pistas muestran su nombre entero, las capas se leen sin puntos encima, las palabras resaltadas de tus textos salen en color (sin asteriscos) y los atajos quedan alineados. El agente del chat se ve completo, en una barra compacta.'
      },
      {
        icono: 'check',
        titulo: 'Conversaciones más fáciles de leer',
        texto: 'Lo que el agente comprobó antes de entregar sale en una lista, y los puntos de su plan, cada uno en su renglón. La tarjeta del video ya no se corta y trae «Abrir carpeta».'
      },
      {
        icono: 'settings',
        titulo: 'Ajustes por secciones',
        texto: 'Ajustes ahora tiene un menú a la izquierda (General, Agentes, Voz, Imágenes y clips, Aprendizaje, Conexiones, Equipo y Acerca de) y un buscador para llegar a cualquier ajuste.'
      },
      {
        icono: 'image',
        titulo: 'Portadas sin franjas negras',
        texto: 'La miniatura de un video nuevo salta los cuadros con una franja negra arriba o abajo, como un fundido desde negro.'
      }
    ]
  },
  {
    version: '0.1.91',
    fecha: '2026-11-19',
    resumen: 'El chat del editor ahora trabaja con herramientas: mira, edita y comprueba, con cualquier agente.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Un chat que mira y comprueba',
        texto: 'Cuando le pides algo en el chat del editor, el agente mira tu proyecto, hace el cambio y lo comprueba viendo el cuadro. Si algo quedó mal, lo corrige en el mismo mensaje. Ves al momento lo que cambia, y lo deshaces con Ctrl+Z.'
      },
      {
        icono: 'layers',
        titulo: 'Con todos tus agentes',
        texto: 'Funciona con Claude Code, Codex, OpenCode, Kimi Code, Gemini CLI y Antigravity. Cada uno trae lo suyo (sus skills, internet, sus conexiones) y recuerda la conversación. Con una llave de API, el chat sigue como antes.'
      },
      {
        icono: 'clock',
        titulo: 'Ves lo que va haciendo',
        texto: 'Mientras trabaja, el chat te dice en qué va: «mirando un cuadro», «editando la línea de tiempo», «analizando las tomas»… Con herramientas tarda un poco más que antes, porque comprueba lo que hace.'
      },
      {
        icono: 'check',
        titulo: 'Kimi Code vuelve a funcionar',
        texto: 'La versión nueva de Kimi Code no arrancaba desde Recorte. Ya funciona, en el chat y al crear videos.'
      }
    ]
  },
  {
    version: '0.1.90',
    fecha: '2026-11-19',
    resumen: 'El agente entiende tus videos toma por toma, tiene habilidades que aprenden de ti y trabaja con todo lo suyo.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Tus videos, toma por toma',
        texto: 'El agente separa cada video en tomas y sabe cómo es cada una: el movimiento de cámara, el encuadre, si es grabada, un gráfico o una foto con zoom, la luz y el color, si lleva texto y si está oscura, borrosa o movida. También sabe si la música corta en el golpe. Lo hace en tu equipo, en segundos y sin gastar.'
      },
      {
        icono: 'wand',
        titulo: '«Edítalo como este video»',
        texto: 'Trae una referencia, un TikTok o un anuncio, y pídele que edite así. El agente la analiza toma por toma y te dice qué copia tal cual y qué adapta: su ritmo, la cámara, los textos y la música. Copia la forma, nunca su contenido.'
      },
      {
        icono: 'sparkles',
        titulo: 'Habilidades que aprenden de ti',
        texto: 'El agente tiene habilidades, formas probadas de hacer algo, y usa la que encaja con lo que pides. Al entregar apunta lo que aprendió, sobre todo lo que le corriges, y la próxima vez lo tiene en cuenta. Lo que pides en el momento siempre manda. En Ajustes → Habilidades ves lo que aprendió y añades las tuyas (las skills de Claude Code sirven tal cual).'
      },
      {
        icono: 'layers',
        titulo: 'Tu agente, con todo lo suyo',
        texto: 'Claude Code ya trabaja en Recorte con sus skills, la búsqueda en internet y tus conexiones (Blender, Canva, Figma…). Recorte le pone el taller y él pone su oficio. En Mac, Codex también puede usar internet.'
      },
      {
        icono: 'check',
        titulo: 'Escoge tus mejores tomas',
        texto: 'Con mucho material, el agente deja fuera las tomas oscuras, borrosas o movidas, abre con la más llamativa y te cuenta cuántas usó. Si quieres tu clip tal cual, no lo toca.'
      }
    ]
  },
  {
    version: '0.1.89',
    fecha: '2026-11-18',
    resumen: 'Color y composición de editor profesional: LUT, curvas a mano, modos de fusión y capas que siguen lo que se mueve.',
    novedades: [
      {
        icono: 'palette',
        titulo: 'LUT 3D (.cube)',
        texto: 'Carga en un clip el look de cine o el de tu cámara en formato .cube, el de Premiere y DaVinci, y ajusta su intensidad. Lo ves en el monitor mientras reproduces y sale igual en el MP4. Con un clic lo pones en todos los clips.'
      },
      {
        icono: 'sliders',
        titulo: 'Curvas de color a mano',
        texto: 'Dibuja las curvas de luz, rojo, verde y azul del clip, como en Lumetri: clic añade un punto, arrastrarlo lo mueve y doble clic lo quita. Una S suave da contraste de cine.'
      },
      {
        icono: 'layers',
        titulo: 'Modos de fusión',
        texto: 'Multiplicar, Trama, Superponer, Aclarar, Oscurecer, Diferencia y Sumar en las capas encima: una textura de papel, luz, fuego o polvo sobre negro se funden con el video sin recortarlos.'
      },
      {
        icono: 'film',
        titulo: 'Capas que siguen lo que se mueve',
        texto: 'Pon un logo, una flecha o un texto encima de algo del video y toca «Seguir lo que tiene debajo»: irá pegado a eso aunque se mueva.'
      },
      {
        icono: 'sparkles',
        titulo: 'Efectos animados',
        texto: 'El desenfoque, la sepia y el tono de un clip ya tienen fotogramas clave: una imagen que se va desenfocando o que pasa a sepia poco a poco.'
      }
    ]
  },
  {
    version: '0.1.88',
    fecha: '2026-11-18',
    resumen: 'Recorte distingue una canción de una narración: tu música se usa como banda sonora, sin subtítulos.',
    novedades: [
      {
        icono: 'music',
        titulo: 'Tu música no es una narración',
        texto:
          'Antes, cualquier audio que subías se trataba como tu voz: el agente le ponía subtítulos y, si no cubrían toda la canción, Recorte no entregaba el video. Ahora Recorte escucha el audio y, si casi no se habla (una canción, una base con un «You ready?»), lo usa como banda sonora: los cortes siguen su ritmo y no lleva subtítulos salvo que los pidas.'
      },
      {
        icono: 'check',
        titulo: 'Subtítulos hasta donde se habla',
        texto:
          'Con tu narración grabada, los subtítulos tienen que llegar hasta donde terminas de hablar, no hasta el último segundo del video: un cierre con logo o música al final ya no impide la entrega.'
      }
    ]
  },
  {
    version: '0.1.87',
    fecha: '2026-11-18',
    resumen: 'Las imágenes de referencia vuelven a funcionar en Flow, y Recorte avisa si a tu cuenta no le quedan puntos.',
    novedades: [
      {
        icono: 'image',
        titulo: 'Referencias en Flow otra vez',
        texto:
          'Flow cambió su pantalla de subir imágenes y Recorte creía que tus fotos de referencia no se subían, así que los clips e imágenes con referencia fallaban. Ya se suben y se ponen en el pedido como antes.'
      },
      {
        icono: 'alerta',
        titulo: 'Sin puntos, te lo dice',
        texto:
          'Si a tu cuenta de Flow no le quedan puntos para un clip, Recorte no lo intenta y lo dice claro, sin gastar nada.'
      },
      {
        icono: 'check',
        titulo: 'Un fallo ya no tumba los siguientes',
        texto:
          'Si un pedido a Flow fallaba, el panel de referencias se quedaba abierto y los siguientes también fallaban. Ahora se cierra y el resto del video sigue generándose.'
      }
    ]
  },
  {
    version: '0.1.86',
    fecha: '2026-11-18',
    resumen: 'Antigravity responde mucho antes a partir del segundo turno y ya no deja programas abiertos en segundo plano.',
    novedades: [
      {
        icono: 'clock',
        titulo: 'Antigravity sin esperas al arrancar',
        texto:
          'Antigravity tardaba unos 30 segundos en arrancar en cada turno (el plan, «Hazlo», cada cambio). Ahora se queda encendido entre turnos: el siguiente empieza en unos segundos. Si los videos los hace Antigravity, se arranca al abrir Recorte. Se cierra solo tras 15 minutos sin usarlo y al cerrar Recorte.'
      },
      {
        icono: 'check',
        titulo: 'Sin Antigravity abierto en segundo plano',
        texto:
          'En Windows, cada turno de Antigravity dejaba su programa abierto en segundo plano, gastando memoria. Ya se cierra del todo.'
      }
    ]
  },
  {
    version: '0.1.85',
    fecha: '2026-11-18',
    resumen: 'Las imágenes de Flow se hacen todas a la vez: los videos con muchas escenas tardan mucho menos, con la misma calidad.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Imágenes de Flow a la vez',
        texto:
          'Antes Recorte esperaba a que Flow terminara una imagen para pedir la siguiente. Ahora las manda seguidas en la misma pestaña y Flow las genera juntas: 8 imágenes tardan casi lo mismo que una. Mismos modelos, misma calidad y los mismos créditos.'
      },
      {
        icono: 'clock',
        titulo: 'El agente pide todo junto y sigue trabajando',
        texto:
          'El agente puede pedir todas las imágenes y clips de un video de una vez y seguir con la voz y el montaje mientras se generan, en vez de quedarse esperando cada una.'
      },
      {
        icono: 'check',
        titulo: 'Voz y Flow sin esperarse',
        texto:
          'El navegador de tu cuenta de Google se queda abierto mientras hay trabajo (ya no se abre y cierra por cada imagen o frase), y la voz y Flow trabajan a la vez, cada uno en su pestaña. Se cierra solo al terminar o al cerrar Recorte.'
      }
    ]
  },
  {
    version: '0.1.84',
    fecha: '2026-11-18',
    resumen: 'ChatGPT (Codex) ya no se traba si su configuración se daña.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Codex se arregla solo si su configuración se daña',
        texto:
          'Si el archivo de configuración de Codex se daña (por ejemplo, tras un apagón o un reinicio a la fuerza), Recorte lo aparta sin borrarlo y sigue: al conectar, al hacer un video o una imagen. Ya no sale «Error loading configuration» y te avisa de lo que hizo.'
      }
    ]
  },
  {
    version: '0.1.83',
    fecha: '2026-11-18',
    resumen: 'Antigravity termina los videos largos y muestra sus pasos, y Recorte acepta audios y videos en más formatos.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Antigravity: sus pasos se marcan',
        texto:
          'Lo que va escribiendo Antigravity ahora se ve en el chat, y los pasos del plan se marcan mientras avanza, como con los demás agentes.'
      },
      {
        icono: 'clock',
        titulo: 'Antigravity ya no se corta al final',
        texto:
          'Antes se detenía a los 40 minutos aunque estuviera por terminar. Ahora sigue mientras avance (solo se detiene si pasa 20 minutos sin hacer nada) y, si ya entregó el video, lo da por terminado.'
      },
      {
        icono: 'music',
        titulo: 'Más formatos de audio y video',
        texto:
          'Un audio .mpeg (como «mi audio.mp3.mpeg»), .wma, .amr o un video .mpg, .avi, .wmv o .3gp ya no se rechazan: Recorte los convierte al subirlos.'
      },
      {
        icono: 'alerta',
        titulo: 'Errores que se entienden',
        texto: 'Si un agente falla, el mensaje muestra sus últimas líneas útiles en vez de un símbolo suelto.'
      }
    ]
  },
  {
    version: '0.1.82',
    fecha: '2026-11-17',
    resumen: 'Una conversación puede tener varios videos con el mismo estilo, y «Mis videos» los reúne todos.',
    novedades: [
      {
        icono: 'plus',
        titulo: 'Otro video así, en la misma conversación',
        texto:
          'Cuando un video te gusta, elige «Otro video así» encima de la caja y cuenta de qué trata el siguiente. El agente lo hace con el mismo estilo y sabe lo que ya hablaron; el video anterior queda intacto, arriba, con su tarjeta.'
      },
      {
        icono: 'enviar',
        titulo: 'Entras a la conversación, no al editor',
        texto:
          'Al abrir una conversación la ves entera, con cada video como una tarjeta para verlo o abrirlo en el editor cuando quieras.'
      },
      {
        icono: 'layers',
        titulo: 'Mis videos',
        texto: 'A la izquierda, «Mis videos» reúne todos tus videos, de las conversaciones y los editados a mano, con buscador.'
      },
      {
        icono: 'sliders',
        titulo: 'El uso, en una línea',
        texto: 'El uso de tu agente ocupa una sola línea abajo a la izquierda; el detalle, al pasar el ratón.'
      }
    ]
  },
  {
    version: '0.1.81',
    fecha: '2026-11-17',
    resumen: 'Si cambias de cuenta en Claude, el uso que ves es el de tu cuenta nueva.',
    novedades: [
      {
        icono: 'key',
        titulo: 'El uso de la cuenta correcta',
        texto:
          'Si sales de una cuenta de Claude y entras con otra, Recorte deja de mostrar los números de la anterior y lee los de la nueva al momento.'
      }
    ]
  },
  {
    version: '0.1.80',
    fecha: '2026-11-17',
    resumen: 'El uso de tu agente se ve como en su propia app: sus dos límites, cuándo se restablecen y con qué cuenta trabaja.',
    novedades: [
      {
        icono: 'sliders',
        titulo: 'El uso, claro y al día',
        texto:
          'Abajo a la izquierda ves el agente con el que trabajas, con su límite de 5 horas y el semanal, y cuándo se restablece cada uno. La voz de Google va aparte. Claude se lee solo al abrir Recorte.'
      },
      {
        icono: 'key',
        titulo: 'Con qué cuenta trabaja',
        texto:
          'Si tu agente está conectado con otra cuenta que la que usas en su app, ahora lo ves: aparece el correo de la cuenta debajo de su nombre.'
      }
    ]
  },
  {
    version: '0.1.79',
    fecha: '2026-11-17',
    resumen: 'Recorte se ve como un chat con tu agente: tus conversaciones a la izquierda y la caja para pedir el video al centro.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Un inicio más limpio',
        texto:
          'Al abrir Recorte ves «¿Qué video hacemos hoy?» y la caja para pedirlo, con el «+» para tu material, los tipos de video y tus últimos videos. Todo lo que hacía la caja sigue igual.'
      },
      {
        icono: 'enviar',
        titulo: 'Cada video es una conversación',
        texto:
          'A la izquierda están tus conversaciones por fecha, con cómo va cada una (esperando tu respuesta, haciendo el video, video listo). Al abrir una, la ves al centro con su plan y sus pasos, y con el video hecho entras al editor con el mismo chat al lado.'
      },
      {
        icono: 'film',
        titulo: 'Editar a mano, a un clic',
        texto: '«Editar un video a mano» está siempre a la izquierda, y tus proyectos editados a mano aparecen debajo de las conversaciones.'
      }
    ]
  },
  {
    version: '0.1.78',
    fecha: '2026-11-17',
    resumen: 'Recorte te dice cuánto le queda a cada agente y a la voz, y te avisa antes de que algo se quede a medias.',
    novedades: [
      {
        icono: 'sliders',
        titulo: 'Cuánto te queda de cada cosa',
        texto:
          'En Ajustes › Uso ves cuánto llevas de Claude (en estas 5 horas y en la semana), de tu plan de ChatGPT, de la voz de Google de hoy y de los créditos de Flow, con cuándo se renueva cada uno.'
      },
      {
        icono: 'alerta',
        titulo: 'Aviso antes de hacer el video',
        texto:
          'Si al agente le queda poco de su plan, o la voz de Google ya se acabó por hoy, Recorte te lo dice en el plan, antes de empezar, y no a mitad del video.'
      },
      {
        icono: 'volumen',
        titulo: 'Si la voz se acaba, sabes por qué',
        texto:
          'Si se acaba la cuota diaria de voz a mitad del video, el video se entrega igual, y Recorte te dice cuántas frases quedaron sin voz, por qué y cómo completarlas.'
      }
    ]
  },
  {
    version: '0.1.77',
    fecha: '2026-11-17',
    resumen: 'Los títulos se ven igual en el monitor, en el MP4 y en el video del agente: mismo tamaño, con grano y sin manchas.',
    novedades: [
      {
        icono: 'type',
        titulo: 'Las letras salen del mismo tamaño en el MP4',
        texto:
          'Algunas letras (como la Titular, la de los títulos grandes) salían más chicas en el MP4 que en el monitor. Ahora cada letra sale igual en los dos.'
      },
      {
        icono: 'sliders',
        titulo: 'El grano y el polvo también gastan los títulos',
        texto:
          'Los filtros (grano, polvo, viñeta) ahora pasan por encima de los títulos, como en los videos del agente, y los subtítulos de la voz siguen limpios encima.'
      },
      {
        icono: 'sparkles',
        titulo: 'Tinta limpia sobre papel',
        texto:
          'Un texto oscuro sin caja (una carta, un telegrama) ya no lleva el halo negro que lo emborronaba: se ve como tinta sobre el papel.'
      },
      {
        icono: 'film',
        titulo: 'Del agente al editor, igual que se veía',
        texto:
          'Al pasar un video del agente al editor, el fondo oscurecido debajo de un título y el tamaño de sus letras llegan como estaban, y los subtítulos quedan marcados como subtítulos.'
      }
    ]
  },
  {
    version: '0.1.76',
    fecha: '2026-11-17',
    resumen: 'Los personajes animados mueven los brazos sin cortar la ropa, y los textos letra a letra ya no desaparecen en el monitor.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Brazos que se mueven sin cortar la ropa',
        texto:
          'Cuando un personaje recortado abre los brazos (explicar, saludar, señalar), lo que tapaban sus manos, como el borde de una falda o de un saco, ahora se rellena con la tela de alrededor. Ya no queda un hueco ni unas rayas que se van con el brazo.'
      },
      {
        icono: 'type',
        titulo: 'Los textos letra a letra no se borran en el monitor',
        texto:
          'Un texto que se escribe letra a letra (una carta, un telegrama) podía verse en blanco en la vista previa o al mirar un cuadro suelto, porque volvía a escribirse desde cero. Ahora, si ya se escribió, se ve entero.'
      },
      {
        icono: 'check',
        titulo: 'Claude Code sigue conectado al actualizar',
        texto:
          'Al actualizar Recorte, su conexión con Claude Code (MCP) espera a que la versión anterior suelte su puerto y se queda en el mismo. Si tiene que cambiarlo, se vuelve a registrar sola en Claude Code.'
      }
    ]
  },
  {
    version: '0.1.75',
    fecha: '2026-11-16',
    resumen: 'Los videos largos con IA ya no se cortan a los 40 minutos, y la voz espera el límite de Google en vez de rendirse.',
    novedades: [
      {
        icono: 'clock',
        titulo: 'Videos largos sin cortes',
        texto:
          'Antes Recorte paraba al agente a los 40 minutos aunque siguiera trabajando. Ahora solo lo para si lleva 20 minutos sin avanzar (sin decir nada ni crear archivos), con un tope de 2 horas por seguridad.'
      },
      {
        icono: 'volumen',
        titulo: 'La voz espera el límite de Google',
        texto:
          'Cuando Google pide esperar por el límite de voces por minuto, Recorte espera y sigue con la misma frase. Si es la cuota del día, prueba con el modelo ligero o te lo dice claro.'
      }
    ]
  },
  {
    version: '0.1.74',
    fecha: '2026-11-16',
    resumen: 'Los modelos de Gemini aparecen al día y los niveles siguen solos a los modelos nuevos.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Modelos de Gemini al día',
        texto:
          'La lista de modelos de Gemini se lee del Gemini CLI instalado (antes, cuando lo instalaba Recorte, solo salían Gemini 2.5 Flash y 2.5 Pro). Ahora aparecen los nuevos, como Gemini 3.1 Pro y 3.8 Flash.'
      },
      {
        icono: 'sparkles',
        titulo: 'Niveles que siguen a los modelos nuevos',
        texto:
          'Rápido, equilibrado y máximo ya no apuntan a modelos fijos: en Kimi salen de los modelos de tu cuenta y en Gemini usan «pro» y «flash», que Google mantiene en el mejor al que llega tu cuenta. Cuando sale un modelo nuevo, el nivel lo usa solo.'
      }
    ]
  },
  {
    version: '0.1.73',
    fecha: '2026-11-16',
    resumen: 'Los modelos de ChatGPT aparecen desde el primer momento, también en una instalación nueva.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Modelos de ChatGPT en una instalación nueva',
        texto:
          'Antes, la lista de modelos de ChatGPT (Codex) salía vacía hasta haber usado Codex una vez. Ahora Recorte se la pide a Codex sin gastar nada, y en cuanto lo usas aparecen los de tu cuenta.'
      }
    ]
  },
  {
    version: '0.1.72',
    fecha: '2026-11-16',
    resumen: 'En Mac, las versiones nuevas se bajan solas y se instalan con «Reiniciar y actualizar», como en Windows.',
    novedades: [
      {
        icono: 'download',
        titulo: 'Actualizaciones automáticas en Mac',
        texto:
          'Recorte baja solo la versión nueva y, cuando está lista, te avisa: «Reiniciar y actualizar» cambia la app en Aplicaciones y la vuelve a abrir. Ya no hay que ir a la página a bajarla. Si la app está en una carpeta donde no se puede escribir, sigue el aviso de bajarla a mano.'
      }
    ]
  },
  {
    version: '0.1.71',
    fecha: '2026-11-16',
    resumen: 'Flow y las voces de Google ya se conectan en Mac, con Edge o con Chrome.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Flow y las voces de Google en Mac',
        texto:
          'Para entrar con tu cuenta de Google, Recorte abre Microsoft Edge o, si no lo tienes, Google Chrome. Antes solo buscaba Edge en Windows, y en Mac los botones de Flow salían desactivados.'
      }
    ]
  },
  {
    version: '0.1.70',
    fecha: '2026-11-16',
    resumen: 'En Mac, Antigravity ya se instala y la búsqueda de actualizaciones funciona.',
    novedades: [
      {
        icono: 'download',
        titulo: 'Antigravity en Mac',
        texto: 'Al conectar el agente de Google en Mac salía «No pude descomprimir Antigravity (código 127)». Ya se instala y queda listo.'
      },
      {
        icono: 'check',
        titulo: 'Buscar actualizaciones en Mac',
        texto: 'En Ajustes → Versión ya no sale el error de «latest-mac.yml»: Recorte mira la última versión publicada y, si hay una nueva, te avisa con el botón «Descargar».'
      }
    ]
  },
  {
    version: '0.1.69',
    fecha: '2026-11-16',
    resumen: 'Conectar un agente ya no pide instalar Node.js a mano, también en Mac.',
    novedades: [
      {
        icono: 'download',
        titulo: 'Conectar agentes sin instalar nada a mano',
        texto:
          'Si al pulsar «Instalar y conectar» falta Node.js, Recorte lo baja solo a su carpeta y sigue con el agente. En Mac, la ventana de la Terminal para iniciar sesión ya encuentra Node.js y el agente que bajó Recorte.'
      }
    ]
  },
  {
    version: '0.1.68',
    fecha: '2026-11-16',
    resumen: 'El monitor reproduce sin trabarse los tramos pesados, y llegan los medidores de color, el color por zonas, el ecualizador y el borrado de objetos grandes.',
    novedades: [
      {
        icono: 'play',
        titulo: 'Vista previa renderizada',
        texto:
          'Los tramos con capas, piezas animadas o efectos se preparan solos en segundo plano mientras no reproduces, y el monitor los reproduce sin trabarse. En la regla de la línea de tiempo, una franja verde marca lo que ya está listo y una ámbar lo que se está preparando.'
      },
      {
        icono: 'sliders',
        titulo: 'Medidores de color',
        texto:
          'Con el botón de arriba a la derecha del monitor: forma de onda, vectorscopio (con la línea del tono de piel) e histograma, del cuadro que ves y con tu color aplicado.'
      },
      {
        icono: 'palette',
        titulo: 'Color por zonas',
        texto:
          'En el panel del clip: elige un color (los rojos, la piel, el cielo…) y cámbiale el tono, la saturación o la luz sin tocar el resto. En pausa el monitor te enseña el cuadro ya pintado.'
      },
      {
        icono: 'volumen',
        titulo: 'Ecualizador y compresor',
        texto:
          'En el sonido de cada clip: graves, medios y agudos, y un compresor que empareja lo fuerte y lo suave. Se oyen igual en el monitor y en el video exportado, y «Mejorar voz» ahora también se oye en el monitor.'
      },
      {
        icono: 'seleccion',
        titulo: 'Borrar objetos grandes',
        texto:
          'Al borrar un objeto grande, Recorte lo rellena con LaMa (se baja una vez, 208 MB): continúa lo que hay alrededor en vez de dejar una mancha. Con la cámara quieta va rápido; con la cámara en movimiento tarda unos segundos por cuadro.'
      },
      {
        icono: 'check',
        titulo: 'Arreglos',
        texto:
          'Exportar solo un tramo ya no repite las entradas de las capas ni reinicia los textos animados o los videos de encima, y sacar un cuadro en un proyecto de 60 fps ya no exporta la timeline entera.'
      }
    ]
  },
  {
    version: '0.1.67',
    fecha: '2026-11-16',
    resumen: 'Arregla el monitor que se veía negro en un clip sí y otro no, y llega Recorte para Mac.',
    novedades: [
      {
        icono: 'video',
        titulo: 'El monitor ya no se ve negro en los cortes',
        texto:
          'En la 0.1.66, al reproducir, un clip sí y otro no se veía negro (solo con los subtítulos encima): el segundo video del monitor quedaba fuera del cuadro. Ahora los dos ocupan el mismo lugar y se ven todos los clips.'
      },
      {
        icono: 'download',
        titulo: 'Recorte para Mac',
        texto:
          'Hay un .dmg para Mac con chip Apple (M1 y siguientes) y otro para Intel, en la página de versiones. En Ajustes → Herramientas de video, «Instalar todo lo que falta» baja FFmpeg, Python y Node.js también en Mac. La primera vez, macOS pide confirmar en Ajustes del Sistema → Privacidad y seguridad → «Abrir igualmente», porque la app aún no está firmada por Apple; por eso en Mac las versiones nuevas se avisan y se bajan a mano.'
      }
    ]
  },
  {
    version: '0.1.66',
    fecha: '2026-11-16',
    resumen: 'Arregla el monitor que se veía negro con los subtítulos animados y quita la pausa en los cortes al reproducir.',
    novedades: [
      {
        icono: 'video',
        titulo: 'El monitor vuelve a mostrar el video con las piezas animadas',
        texto:
          'En la 0.1.65 las piezas con transparencia (subtítulos «píldora», íconos) recibían una copia liviana sin transparencia y tapaban el video con un fondo negro. Ahora esos archivos no reciben copia, y las copias malas que ya se habían hecho se borran solas al abrir el proyecto.'
      },
      {
        icono: 'video',
        titulo: 'Cortes sin pausa al reproducir',
        texto:
          'Al llegar al corte entre dos clips, el monitor se detenía un instante y la voz podía desfasarse. Ahora tiene un segundo video listo en el siguiente clip y solo cambia de uno a otro, así que la reproducción sigue sin tropiezos.'
      }
    ]
  },
  {
    version: '0.1.65',
    fecha: '2026-11-16',
    resumen: 'El monitor va más fluido con videos 4K o pesados: Recorte les hace una copia liviana por su cuenta.',
    novedades: [
      {
        icono: 'video',
        titulo: 'Copias livianas de tus videos',
        texto:
          'Cuando agregas un video más grande que 1080p (o de un formato que el monitor lee mal, como HEVC o ProRes), Recorte hace en segundo plano una copia de 720p y el monitor la usa. Al exportar, y en los efectos como persona, borrar o cielo, se sigue usando el video original: la calidad final no cambia. Los videos chicos no se tocan.'
      }
    ]
  },
  {
    version: '0.1.64',
    fecha: '2026-11-16',
    resumen: 'Recorta cualquier objeto con un clic, borra objetos con su forma exacta, cambia el cielo y aguanta videos largos.',
    novedades: [
      {
        icono: 'seleccion',
        titulo: 'Recortar un objeto (rotoscopia)',
        texto:
          'En «Tapar una zona» elige el modo «Recortar (rotoscopia)», pon la zona sobre el objeto al empezar el clip y pulsa «Recortar lo marcado»: Recorte lo recorta con bordes finos (modelo SAM 2, se baja una vez, 156 MB) y lo sigue por todo el clip. Queda encima con transparencia: un texto «detrás» o lo que pongas debajo se ve por detrás de él.'
      },
      {
        icono: 'seleccion',
        titulo: 'Borrar objetos, ahora con su forma',
        texto:
          'El modo «Borrar» ya no rellena toda la caja: saca la forma exacta del objeto y lo sigue solo aunque se mueva, sin trazar su recorrido. Si no lo encuentra en el primer cuadro, te dice que ajustes la caja.'
      },
      {
        icono: 'seleccion',
        titulo: 'Cambiar el cielo',
        texto:
          'Elige un cielo (atardecer, azul, amanecer, nublado o noche) y pulsa «Cambiar el cielo» en un clip de exterior. Funciona mejor con el cielo bien visible arriba; con ramas finas el borde queda imperfecto.'
      },
      {
        icono: 'scissors',
        titulo: 'Videos largos',
        texto:
          'Separar a la persona, borrar objetos, recortar y cambiar el cielo ahora trabajan por tramos de 30 s que se guardan: si se corta o lo paras, al repetirlo sigue desde el último tramo.'
      }
    ]
  },
  {
    version: '0.1.63',
    fecha: '2026-11-16',
    resumen: 'Borra objetos de un video y quita las tomas repetidas cuando te equivocas al hablar.',
    novedades: [
      {
        icono: 'seleccion',
        titulo: 'Borrar un objeto del video',
        texto:
          'En «Tapar una zona» elige el modo «Borrar (rellenar)», pon la zona sobre un logo, una marca de agua o un cartel y pulsa «Borrar lo marcado»: Recorte lo rellena con lo que lo rodea. Si el objeto se mueve, usa «Seguir». También se lo puedes pedir al agente. Va bien con objetos chicos sobre fondos parejos.'
      },
      {
        icono: 'scissors',
        titulo: 'Tomas repetidas en la limpieza',
        texto:
          'Si te equivocas y repites la frase desde el principio, la Limpieza automática quita el intento fallido y deja la última toma. Se activa con la casilla «Tomas repetidas».'
      }
    ]
  },
  {
    version: '0.1.62',
    fecha: '2026-11-15',
    resumen: 'Separa a la persona del fondo en un video: textos y títulos por detrás de ella, o cámbiale el fondo.',
    novedades: [
      {
        icono: 'seleccion',
        titulo: 'Separar a la persona',
        texto:
          'Elige un clip y pulsa «Separar a la persona»: Recorte la recorta cuadro a cuadro (tal como se ve el clip, con su zoom y su color) y la pone encima. Tarda unos 10 segundos por cada segundo de clip y no gasta créditos.'
      },
      {
        icono: 'type',
        titulo: 'Texto detrás de la persona',
        texto:
          'Marca «Detrás de la persona» en un texto y queda por detrás de su cabeza y su cuerpo, como en los reels. Lo que pongas en las pistas 1 y 2 (títulos animados, logos) también queda detrás.'
      },
      {
        icono: 'image',
        titulo: 'Cambiar o desenfocar el fondo',
        texto: 'Con la persona separada, desenfoca el clip o pon una imagen a pantalla completa debajo: ella sigue nítida encima.'
      },
      {
        icono: 'enviar',
        titulo: 'También desde el chat',
        texto: 'Pídele «pon el título detrás de ella en el clip 3» y el agente separa a la persona y coloca el texto.'
      }
    ]
  },
  {
    version: '0.1.61',
    fecha: '2026-11-15',
    resumen: 'Los videos con muchos clips ya no agotan la memoria al armarse.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Armado sin quedarse sin memoria',
        texto:
          'Con muchos clips, el armado abría todos a la vez en cada núcleo y el equipo se quedaba sin memoria (el video se trababa sin avisar). Ahora cada clip se abre cuando le toca y se cierra al terminar: un promo de 12 clips se arma en minuto y medio. Y si algo se traba, el armado se corta y dice por qué.'
      }
    ]
  },
  {
    version: '0.1.60',
    fecha: '2026-11-15',
    resumen: 'Los videos que hace tu agente desde una tarjeta ya no se quedan colgados al armarse.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Videos con efectos de sonido que no terminaban',
        texto:
          'Si el video llevaba efectos de sonido (un pop, un confeti), el armado se quedaba trabado para siempre y la tarjeta acababa en «No dejaste un archivo nuevo». Ya arma normal: un promo de 17 s, en unos 2 minutos.'
      },
      {
        icono: 'sparkles',
        titulo: 'Recorte espera a tu agente',
        texto:
          'Si tu agente sigue trabajando después de decir que terminó (esperando un render), Recorte ya no lo corta a los 10 segundos: espera a que acabe.'
      }
    ]
  },
  {
    version: '0.1.59',
    fecha: '2026-11-14',
    resumen: 'Arreglos de los subtítulos animados y de las animaciones que se ponen juntas.',
    novedades: [
      {
        icono: 'type',
        titulo: 'Rótulo más ancho',
        texto: 'Los subtítulos estilo Rótulo usan el ancho del cuadro: una frase corta va en uno o dos renglones, no en cuatro.'
      },
      {
        icono: 'sparkles',
        titulo: 'Varias animaciones en un pedido',
        texto: 'Si el chat o un agente pone varias animaciones de una vez, quedan todas (antes solo se quedaba la última).'
      }
    ]
  },
  {
    version: '0.1.58',
    fecha: '2026-11-14',
    resumen: 'Los textos que ya tenías pueden volverse subtítulos animados.',
    novedades: [
      {
        icono: 'type',
        titulo: '«Es un subtítulo»',
        texto:
          'Al elegir un texto, marca «Es un subtítulo» y entra en los subtítulos animados con HyperFrames. Sirve para proyectos que hiciste antes, sin borrar y rehacer los textos; el chat y los agentes también pueden marcarlos.'
      }
    ]
  },
  {
    version: '0.1.57',
    fecha: '2026-11-14',
    resumen: 'Los subtítulos ahora los anima HyperFrames: estilos con movimiento de verdad, y si corriges una palabra se vuelven a animar.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Subtítulos animados con HyperFrames',
        texto:
          'En Texto › Subtítulos elige un estilo animado (Rótulo, Píldora o Palabra gigante), cambia sus colores y anímalos. Los textos siguen en la timeline: corriges una palabra o un tiempo a mano y se vuelven a animar con el cambio (al exportar, solos).'
      },
      {
        icono: 'type',
        titulo: 'Tus propios estilos de subtítulos',
        texto: 'Descríbele a tu agente cómo quieres que se muevan tus subtítulos y lo crea con HyperFrames; queda entre tus estilos para cualquier video.'
      },
      {
        icono: 'enviar',
        titulo: 'El chat también los pone',
        texto: 'Pídele «subtítulos tipo rótulo con las palabras clave en turquesa» y quedan animados; si después corrige un texto, se rehacen solos.'
      }
    ]
  },
  {
    version: '0.1.56',
    fecha: '2026-11-14',
    resumen: 'Subtítulos tipo rótulo con palabras clave en color, y una animación nueva de íconos para ilustrar lo que dices.',
    novedades: [
      {
        icono: 'type',
        titulo: 'Subtítulos «Rótulo» y palabras resaltadas',
        texto: 'Un estilo de subtítulos limpio y profesional: letra negra blanca en una caja oscura, que aparece y crece un poco. Escribe una palabra entre *asteriscos* y sale en el color que elijas. Y una letra nueva: «Negra».'
      },
      {
        icono: 'sparkles',
        titulo: 'Ícono animado',
        texto: 'En «Animadas»: un regalo, un anillo, globos, un osito, una bolsa, un corazón, una estrella o un lazo de fiesta que entra con un rebote, flota con brillitos y sale. Con tus colores, donde no tape a nadie.'
      }
    ]
  },
  {
    version: '0.1.55',
    fecha: '2026-11-14',
    resumen: 'Tu agente crea animaciones nuevas a tu medida: las diseña, las mira, las corrige y quedan en «Mis animaciones».',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Crea una animación nueva',
        texto: 'En «Animadas»: descríbela como a un diseñador (y si quieres, pásale un video o una imagen de referencia). Tu agente la hace con HyperFrames en unos minutos, la revisa cuadro a cuadro y la corrige. Queda en «Mis animaciones» para cualquier video, con tus colores y tu logo.'
      },
      {
        icono: 'undo',
        titulo: 'Pedir cambios y hacer tu versión',
        texto: '«Pedir cambios» en una animación tuya («más lenta», «sin confeti») y tu agente la corrige recordando lo que hizo. En las de la app, «Hacer mi versión» crea una copia tuya cambiada. En el chat del editor, si pides algo que ninguna hace, tu agente la crea y la pone.'
      }
    ]
  },
  {
    version: '0.1.54',
    fecha: '2026-11-14',
    resumen: 'Animaciones de diseño en movimiento con tu marca: títulos, rótulos, llamados a la acción, datos, transiciones y cierres con logo.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Pestaña «Animadas»',
        texto: 'Diez animaciones listas con tus colores y tu logo: título que golpea, rótulo inferior, frase con píldora, lista con checks, dato que cuenta, sello de oferta, llamado a la acción, barrido de marca, destellos y cierre con logo. Escribes tu texto, le das «Poner en el cabezal» y entra como una capa transparente. Para cambiarla, elígela y «Volver a animar».'
      },
      {
        icono: 'wand',
        titulo: 'Acabado profesional con el agente',
        texto: 'En el chat del editor: «Dale un acabado profesional» y el agente pone el título, los rótulos, la frase clave, el llamado a la acción y el cierre con tu logo, con criterio y efectos de sonido suaves. También lo puede hacer un agente conectado por MCP.'
      }
    ]
  },
  {
    version: '0.1.53',
    fecha: '2026-11-14',
    resumen: 'Las palabras pintadas se ven bien en cualquier cuadro.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Pintar palabras, pulido',
        texto: 'Al mirar un cuadro suelto (o exportar solo un tramo) a mitad de una frase, las palabras ya dichas salen pintadas y la que se está diciendo sigue pintándose: ya no vuelve a empezar desde cero.'
      }
    ]
  },
  {
    version: '0.1.52',
    fecha: '2026-11-14',
    resumen: 'Las palabras se pintan cuando se dicen: subtítulos tipo karaoke al ritmo exacto de la voz.',
    novedades: [
      {
        icono: 'type',
        titulo: 'Pintar palabras',
        texto: 'Una animación nueva para los textos: la frase entera se ve y cada palabra se rellena de color justo cuando se dice. Eliges el color en el texto. Y el estilo de subtítulos «Pintadas» lo pone en todos de una vez.'
      },
      {
        icono: 'volumen',
        titulo: 'Al ritmo de tu voz',
        texto: 'Al crear los subtítulos, Recorte escucha tu voz (también la que pones en la pista de voz) y sabe cuándo dices cada palabra: «Palabra a palabra» y «Pintar palabras» van con lo que dices, no a un ritmo fijo. Las frases se cortan en las comas y no dejan una palabra sola.'
      }
    ]
  },
  {
    version: '0.1.51',
    fecha: '2026-11-14',
    resumen: 'Revisar el audio encuentra y arregla lo que suena mal, separar el audio de un video está completo y los tiempos de la voz son más exactos.',
    novedades: [
      {
        icono: 'volumen',
        titulo: 'Revisar el audio',
        texto: 'En la pestaña IA: escucha tu edición y te dice dónde un corte se come una palabra (suena a que la persona se ahoga), los cortes secos, las respiraciones fuertes, el ruido de fondo y los silencios largos. Cada cosa con «Ir» y «Arreglar», o «Arreglar todo» de una vez (Ctrl+Z lo deshace).'
      },
      {
        icono: 'music',
        titulo: 'Separar audio, completo',
        texto: 'Clic derecho en un video con sonido: «Separar audio» siempre está, aunque el clip esté silenciado o con otra velocidad. Separa varios clips a la vez, vuelve a unirlo al video, y en el audio separado: dividir aquí (o la tecla S) y volumen rápido.'
      },
      {
        icono: 'type',
        titulo: 'Subtítulos y cortes justo a tiempo',
        texto: 'La transcripción pega cada frase a donde de verdad empieza y termina la voz: los subtítulos, «quitar pausas» y los cortes ya no se adelantan ni se atrasan.'
      },
      {
        icono: 'check',
        titulo: 'Arreglos',
        texto: 'Rehacer los cortes con el agente ya no borra la música, la voz ni las capas, y la vista de un cuadro muestra las capas animadas donde van. Los agentes conectados ahora pueden poner música y tu voz grabada (limpia) y elegir modelo y esfuerzo al crear un video.'
      }
    ]
  },
  {
    version: '0.1.50',
    fecha: '2026-11-13',
    resumen: 'El monitor a pantalla completa, una barra de controles que siempre cabe y los modelos de tus agentes al día solos.',
    novedades: [
      {
        icono: 'play',
        titulo: 'Monitor a pantalla completa',
        texto: 'Con el botón nuevo de la barra del monitor, la tecla F o el clic derecho, el video llena la pantalla con sus controles abajo. Sales con F o Esc.'
      },
      {
        icono: 'sliders',
        titulo: 'Controles que siempre caben',
        texto: 'En una ventana angosta la barra del monitor se acomoda sola en vez de cortarse, y las rutas largas del chat ya no se salen del panel.'
      },
      {
        icono: 'sparkles',
        titulo: 'Los modelos de tus agentes, al día',
        texto: 'Si tu cuenta de Kimi, Claude, ChatGPT (Codex), Gemini, OpenCode o Antigravity suma o quita un modelo, Recorte lo muestra solo: revisa al abrir y cada hora, sin gastar nada. Kimi ahora muestra todos los de tu cuenta, y si un modelo que elegiste ya no está, se usa el de siempre en vez de fallar.'
      }
    ]
  },
  {
    version: '0.1.49',
    fecha: '2026-11-13',
    resumen: 'Arrastra archivos a donde los quieras, usa el clic derecho en todo el editor y la app se ve bien en cualquier pantalla, también en monitores grandes.',
    novedades: [
      {
        icono: 'download',
        titulo: 'Arrastra tus archivos',
        texto: 'Suelta videos, fotos o audios desde Windows en el editor: en la pista de video entran en ese punto, sobre el monitor quedan encima y en Sonidos o Música suenan donde los dejas. También puedes pegarlos con Ctrl+V, y en la caja de Crear con IA se adjuntan solos.'
      },
      {
        icono: 'scissors',
        titulo: 'Clic derecho en todo el editor',
        texto: 'En un clip, un texto, una capa, un sonido, un hueco de la línea de tiempo, una marca, un medio o el monitor: dividir, duplicar, copiar, pegar, velocidad, estabilizar, añadir un texto aquí y más, a un clic. En los campos de texto, corregir la ortografía, copiar y pegar.'
      },
      {
        icono: 'sliders',
        titulo: 'Se adapta a tu pantalla',
        texto: 'En un monitor grande todo crece en proporción y ya no se ve diminuto. Ajústalo con Ctrl + y Ctrl − (Ctrl 0 vuelve a automático) o en Ajustes › Tamaño de la interfaz.'
      }
    ]
  },
  {
    version: '0.1.48',
    fecha: '2026-11-13',
    resumen: 'El editor completa sus herramientas: multicámara, rampas de velocidad, seguimiento, capas de ajuste, subtítulos editables, limpieza automática y mucho más.',
    novedades: [
      {
        icono: 'scissors',
        titulo: 'Limpieza automática',
        texto: 'En la pestaña IA: quita los silencios, las muletillas («eh», «mmm») y las palabras repetidas de una toma hablada con un clic. Te dice cuánto va a quitar antes, y se deshace todo junto.'
      },
      {
        icono: 'type',
        titulo: 'Subtítulos editables y plantillas',
        texto: 'En la pestaña Texto: los subtítulos de la voz como textos que corriges uno por uno, con estilos (Redes, Clásico, Limpio, Titular), y plantillas listas: rótulo inferior, título, cita, llamado a la acción y dato.'
      },
      {
        icono: 'film',
        titulo: 'Multicámara',
        texto: 'Varias tomas de la misma escena se sincronizan por el sonido; las ves a la vez y cortas entre ellas con un clic o con 1, 2, 3… También puedes dejar el sonido de una sola toma.'
      },
      {
        icono: 'velocidad',
        titulo: 'Velocidad, estabilizar y congelar',
        texto: 'Rampas de velocidad con ◆, Estabilizar un clip tembloroso, Congelar el cuadro del cabezal y Anidar varios clips en uno.'
      },
      {
        icono: 'ojo',
        titulo: 'Tapar zonas que siguen a alguien',
        texto: 'Difumina o tapa en negro una cara o una placa; la mueves en el monitor y con «Seguir lo que tapa» acompaña a lo que se mueve.'
      },
      {
        icono: 'palette',
        titulo: 'Capas de ajuste y más claves',
        texto: 'Una pista «Ajuste» que cambia el color o desenfoca todo lo de abajo en un tramo. Y fotogramas clave para Transformar, el color nuevo y el volumen.'
      },
      {
        icono: 'volumen',
        titulo: 'Sonido',
        texto: 'Separar el audio de un clip (cortes en J y L), recortar sonidos sueltos, hasta 3 pistas de sonidos, onda en los clips, Mejorar voz y Volumen para redes al exportar.'
      },
      {
        icono: 'layers',
        titulo: 'Monitor de origen, historial y más',
        texto: 'Abre un video con «Ver», marca su tramo e Insertar (,) o Sobrescribir (.). Historial para volver a cualquier paso, exportar entre entrada y salida, un cuadro como imagen o solo el sonido.'
      }
    ]
  },
  {
    version: '0.1.47',
    fecha: '2026-11-13',
    resumen: 'El editor da un salto hacia Premiere: transporte con código de tiempo, herramientas de edición, color tipo Lumetri, transformar y un mezclador de audio.',
    novedades: [
      {
        icono: 'clock',
        titulo: 'Transporte y código de tiempo',
        texto: 'Código de tiempo con cuadros (00:00:04:03), cuadro a cuadro, entrada y salida (I/O), «Extraer» lo que hay entre ellas (tecla \'), repetir, J/K/L, marcas en la regla (M) y saltos entre cortes con ↑ ↓.'
      },
      {
        icono: 'scissors',
        titulo: 'Herramientas de edición',
        texto: 'Paleta como la de Premiere: Selección (V), Recorte rodado (N), Deslizar (Y), Desplazar (U), Cuchilla (C) y Mano (H), con imán. Arrastra el divisor para agrandar la línea de tiempo.'
      },
      {
        icono: 'palette',
        titulo: 'Color, transformar y recortar',
        texto: 'Por clip: exposición, altas luces, sombras, blancos, negros, temperatura y tinte; escala, posición y rotación; y recortar los bordes. El monitor y el MP4 salen iguales.'
      },
      {
        icono: 'volumen',
        titulo: 'Mezclador de audio',
        texto: 'Un fader por pista (video, voz, sonidos y música) con su medidor de nivel, y el medidor general siempre a la vista en la barra de la línea de tiempo.'
      }
    ]
  },
  {
    version: '0.1.46',
    fecha: '2026-11-13',
    resumen: '«Explicativo 3D» trae piezas afinadas: la voz con ritmo natural, el texto palabra por palabra al segundo, el sonido y modelos 3D que se guardan.',
    novedades: [
      {
        icono: 'velocidad',
        titulo: 'Tu voz, con ritmo de video',
        texto: 'Con tu narración grabada, el agente acorta las pausas largas sin tocar tus palabras ni tu tono, y cada palabra en pantalla sale justo cuando la dices, escrita como en tu guion (los nombres y las marcas, bien escritos).'
      },
      {
        icono: 'music',
        titulo: 'El sonido del video 3D',
        texto: 'La música baja sola cuando hablas y entran los efectos de Recorte en su momento: un «pop» cuando aparece un ícono, un «whoosh» al cambiar de ambiente.'
      },
      {
        icono: 'cubo',
        titulo: 'Modelos 3D que se guardan',
        texto: 'Lo que el agente modela (una sonrisa, una muela, un frasco) queda guardado y el siguiente video lo reutiliza. Ya viene una sonrisa 3D que abre la boca y muestra un diente manchado, roto o que falta, y el brillo blanco del después.'
      }
    ]
  },
  {
    version: '0.1.45',
    fecha: '2026-11-13',
    resumen: 'El editor suma varias pistas de video, el sonido de cada clip y el desenfoque animado de las capas.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Varias pistas de video',
        texto: '«Encima» ahora tiene hasta tres pistas: arrastra una capa arriba o abajo para cambiarla de pista, o suelta un medio en la fila que quieras. La de arriba tapa a las demás, en el monitor y en el video exportado.'
      },
      {
        icono: 'volumen',
        titulo: 'El sonido de cada clip',
        texto: 'Con un clip de video elegido: su volumen, que entre y salga fundiéndose, y quitar el ruido de fondo (el zumbido, el aire, el siseo). El ruido y el volumen por encima de 100 % se oyen en el video exportado.'
      },
      {
        icono: 'film',
        titulo: 'Desenfoque animado y exportación más rápida',
        texto: 'El desenfoque de una capa ya tiene su rombo ◆ de fotograma clave: que algo empiece nítido y se vaya de foco, o al revés. Y los videos con capas de opacidad animada se exportan varias veces más rápido.'
      }
    ]
  },
  {
    version: '0.1.44',
    fecha: '2026-11-13',
    resumen: 'Fotogramas clave: anima a mano el encuadre, el color y el movimiento de tus clips y capas.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Fotogramas clave en los clips',
        texto: 'Toca el rombo ◆ junto al zoom, el encuadre o el color de un clip, pon el cabezal en otro momento, cambia el valor y se anima solo, acelerando y frenando suave. Un zoom que entra y sale, un fundido a oscuro, el color que se apaga.'
      },
      {
        icono: 'layers',
        titulo: 'Fotogramas clave en las capas',
        texto: 'Los logos, personajes y fotos encima pueden animar su sitio, tamaño, giro y opacidad: entrar volando, crecer, girar, aparecer y desvanecerse. Mover la capa en el monitor pone la clave en el cabezal.'
      },
      {
        icono: 'check',
        titulo: 'Igual en el monitor y en el MP4',
        texto: 'Las claves van pegadas al material (se conservan al dividir y recortar) y el video exportado se mueve exactamente como lo ves en el monitor.'
      },
      {
        icono: 'wand',
        titulo: 'El agente también las usa',
        texto: 'El agente y la conexión por MCP pueden poner fotogramas clave en clips y capas para hacer animaciones a medida.'
      }
    ]
  },
  {
    version: '0.1.43',
    fecha: '2026-11-12',
    resumen: 'Un panel de efectos como el de los editores profesionales, y colores correctos al exportar con tarjeta AMD.',
    novedades: [
      {
        icono: 'sliders',
        titulo: 'Panel de efectos',
        texto: 'Con buscador y carpetas: looks de color (Cine, Vivo, Vintage, Noche, Blanco y negro…), efectos de video, transiciones, movimientos de cámara y aspectos de película. Cada uno muestra su vista previa sobre tu clip.'
      },
      {
        icono: 'sparkles',
        titulo: 'Aplícalos con un clic o arrastrando',
        texto: 'Toca un efecto para ponérselo al clip elegido, o arrástralo sobre cualquier clip de la línea de tiempo. En el inspector ajustas cada uno y lo quitas.'
      },
      {
        icono: 'image',
        titulo: 'Efectos nuevos de clip',
        texto: 'Desenfoque, sepia, giro de tono y negativo. Salen en el MP4 exactamente como los ves en el monitor.'
      },
      {
        icono: 'wand',
        titulo: 'Más herramientas para el agente',
        texto: 'El agente y la conexión por MCP ya pueden poner looks y efectos, cambiar la velocidad de un clip y ocultar o silenciar pistas.'
      },
      {
        icono: 'check',
        titulo: 'Colores correctos con tarjeta AMD',
        texto: 'Con una tarjeta AMD, los colores vivos salían ligeramente cambiados al exportar. Ya salen como en el monitor.'
      }
    ]
  },
  {
    version: '0.1.42',
    fecha: '2026-11-12',
    resumen: 'Un editor nuevo, ordenado como los editores profesionales, con velocidad, ondas de audio y más atajos.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Editor reorganizado',
        texto: 'La biblioteca a la izquierda (Medios, Texto, Audio, Efectos, IA), el monitor al centro, los ajustes de lo que elijas a la derecha y la línea de tiempo abajo. El chat del agente se pliega para dejar más sitio.'
      },
      {
        icono: 'film',
        titulo: 'Miniaturas y ondas',
        texto: 'Cada clip muestra su imagen en la línea de tiempo, y la voz, los sonidos y la música dibujan su onda.'
      },
      {
        icono: 'velocidad',
        titulo: 'Cámara lenta y rápida',
        texto: 'Cambia la velocidad de un clip de video, de 0,25× a 4×. Se ve en el monitor y sale igual en el MP4.'
      },
      {
        icono: 'ojo',
        titulo: 'Pistas con control',
        texto: 'Oculta o silencia una pista entera, o bloquéala para no moverla sin querer.'
      },
      {
        icono: 'copy',
        titulo: 'Copiar, pegar y elegir varios',
        texto: 'Ctrl+C, Ctrl+X y Ctrl+V sobre clips, textos, capas y sonidos. Con Ctrl + clic eliges varios y los borras de una vez. Ctrl+B divide.'
      },
      {
        icono: 'check',
        titulo: 'Arreglos',
        texto: 'El agente ya puede usar caminar, correr y los demás movimientos al componer una escena, y avisa si un texto queda donde el personaje salta o patea.'
      }
    ]
  },
  {
    version: '0.1.41',
    fecha: '2026-11-12',
    resumen: 'Sigue trabajando tus videos como en una charla: aprueba una versión, vuelve a otra y haz más videos con el mismo estilo.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Así está bien',
        texto: 'Debajo del video ves todas sus versiones. Marca la buena: los cambios que pidas después parten de ella y conservan lo demás.'
      },
      {
        icono: 'undo',
        titulo: 'Volver a una versión',
        texto: 'Si un cambio empeoró el video, vuelve a una versión anterior con un clic. El agente sigue desde ahí, sin rehacer nada.'
      },
      {
        icono: 'sparkles',
        titulo: 'Otro video así',
        texto: 'Cuenta de qué trata el siguiente y el agente lo hace con el mismo estilo: letras, colores, ritmo, cámara, música, personajes y todo lo que corregiste.'
      },
      {
        icono: 'layers',
        titulo: 'Mis estilos',
        texto: 'Guarda el estilo de un video que te gustó con un nombre y elígelo en «Crear con IA» cuando quieras.'
      }
    ]
  },
  {
    version: '0.1.40',
    fecha: '2026-11-12',
    resumen: 'Personajes que se mueven enteros: caminan, corren, saltan y se sientan, como muñecos articulados.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Muñeco por piezas',
        texto: 'El agente corta al personaje en cabeza, torso, brazos, manos, piernas y pies, y cada pieza gira sobre su bisagra sin estirarse. Ideal para juguetes, figuras y dibujos.'
      },
      {
        icono: 'play',
        titulo: 'Camina, corre, salta y se sienta',
        texto: 'Movimientos nuevos para los personajes de cuerpo entero: caminar, correr, saltar, agacharse, sentarse, patear y bailar. Los pies siguen en el suelo. En el editor están en el menú de animar de cada capa.'
      },
      {
        icono: 'image',
        titulo: 'Escenarios por planos',
        texto: 'El agente arma cada lugar con su fondo y, por separado, lo que va delante (una mesa, una valla, plantas). El personaje queda entre ellos y la cámara 3D da sensación de espacio.'
      },
      {
        icono: 'check',
        titulo: 'Duración exacta',
        texto: 'Con tarjetas AMD, los videos del agente ya no duran medio segundo de más al final.'
      }
    ]
  },
  {
    version: '0.1.39',
    fecha: '2026-11-12',
    resumen: 'Música y efectos de sonido incluidos, videos más rápidos con tu tarjeta gráfica y una voz que ya no falla.',
    novedades: [
      {
        icono: 'music',
        titulo: 'Música libre incluida',
        texto: '30 pistas para tus videos, de seis ánimos: tensa, épica, emotiva, alegre, calma y misterio. Clásica de orquesta y piano, y moderna. Se pueden usar en cualquier video, también para vender, sin pagar ni dar crédito. El agente elige la que va con tu historia.'
      },
      {
        icono: 'sparkles',
        titulo: '34 efectos de sonido',
        texto: 'Además de whoosh, pop y ding: impacto de cine, subida de tensión, glitch, máquina de escribir, cámara de fotos, reloj, pasos, monedas y ambientes de lluvia, ciudad, fábrica o multitud. En el editor, el botón «Sonido» los muestra por grupos, y el agente los pone donde los pondría un editor.'
      },
      {
        icono: 'film',
        titulo: 'Usa tu tarjeta gráfica',
        texto: 'Si tu equipo tiene una tarjeta NVIDIA, AMD o Intel, los videos se codifican con ella y el recorte de personas y la profundidad van más rápido.'
      },
      {
        icono: 'clock',
        titulo: 'Mide tu equipo',
        texto: 'En Ajustes, «Medir velocidad» te dice cuánto tardaría tu equipo en hacer un documental y si usa la tarjeta gráfica.'
      },
      {
        icono: 'check',
        titulo: 'Voz sin fallos y mejor criterio',
        texto: 'La narración ya no falla al descargarse. Con Claude Code, el video lo hace Opus, el modelo más capaz, y también lo revisa con ojos frescos antes de entregártelo.'
      }
    ]
  },
  {
    version: '0.1.38',
    fecha: '2026-11-11',
    resumen: 'El agente arma los documentales por piezas: personajes, decorados y objetos sueltos, compuestos de forma creíble.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Por piezas',
        texto: 'En vez de pedir escenas enteras, el agente pide cada personaje sobre verde, los lugares vacíos y los objetos sueltos, y compone cada escena: el personaje animado delante de su escenario en 3D.'
      },
      {
        icono: 'image',
        titulo: 'Personajes que encajan',
        texto: 'El personaje queda de pie en el suelo del decorado, con su luz y su color, y con una sombra: ya no parece pegado encima.'
      },
      {
        icono: 'sparkles',
        titulo: 'Más variedad',
        texto: 'El mismo personaje hace cosas distintas en cada escena, con su misma cara, y cambia de plano. Si repite la misma pose demasiadas veces, el agente se entera y lo corrige.'
      }
    ]
  },
  {
    version: '0.1.37',
    fecha: '2026-11-11',
    resumen: 'Los videos del agente se renderizan varias veces más rápido, con el mismo resultado.',
    novedades: [
      {
        icono: 'clock',
        titulo: 'Render mucho más rápido',
        texto: 'El agente dibuja varios cuadros a la vez con todos los núcleos de tu equipo y cada cuadro tarda la mitad. Un documental de 50 s con escenas 3D y personajes animados pasó de unos 45 minutos a unos 10.'
      },
      {
        icono: 'check',
        titulo: 'Sabes cuánto falta',
        texto: 'Mientras renderiza, el agente ve cuánto le falta y, al terminar, cuánto tardó.'
      },
      {
        icono: 'sparkles',
        titulo: 'Al pasar al editor, sin repetir',
        texto: 'Si el mismo personaje con el mismo movimiento sale en varias escenas, se anima una sola vez.'
      }
    ]
  },
  {
    version: '0.1.36',
    fecha: '2026-11-11',
    resumen: 'Escenas vivas: el agente separa a las personas de su escenario y las anima, en vez de entregar fotos con zoom.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Escenas vivas',
        texto: 'De cada imagen con una persona, el agente la recorta, consigue el escenario sin ella, lo parte en planos y la pone delante animada como marioneta: una escena con distancia y movimiento, sin gastar créditos.'
      },
      {
        icono: 'image',
        titulo: 'El mismo personaje, la misma cara',
        texto: 'Genera primero al protagonista y lo usa de referencia en cada escena donde vuelve a salir.'
      },
      {
        icono: 'sparkles',
        titulo: 'Avisa si queda plano o lento',
        texto: 'Antes de entregar avisa si el video es casi todo fotos planas o si la imagen cambia demasiado despacio para redes.'
      },
      {
        icono: 'check',
        titulo: 'Tus ajustes se respetan',
        texto: 'Al abrir una creación, la caja del chat ya no le quita las imágenes si tu cuenta de Flow tarda en cargar.'
      }
    ]
  },
  {
    version: '0.1.35',
    fecha: '2026-11-11',
    resumen: 'Las correcciones ya son rápidas desde el segundo cambio, y el permiso de voz se pide una sola vez.',
    novedades: [
      {
        icono: 'scissors',
        titulo: 'Correcciones rápidas de verdad',
        texto: 'Al pedir un cambio, el agente solo vuelve a dibujar los segundos que cambian. Antes, la copia para el editor le hacía perder esa memoria y el video se rehacía entero.'
      },
      {
        icono: 'key',
        titulo: 'El permiso de voz, una vez',
        texto: 'Lo que aceptas gastar en una creación (la voz) queda guardado con ella: ya no se te pregunta en cada versión, aunque reinicies Recorte. Solo se vuelve a preguntar si el gasto cambia.'
      }
    ]
  },
  {
    version: '0.1.34',
    fecha: '2026-11-11',
    resumen: 'Correcciones quirúrgicas: el agente cambia solo lo que pides, sin rehacer ni gastar de más, y revisa como un editor.',
    novedades: [
      {
        icono: 'scissors',
        titulo: 'Cambios quirúrgicos',
        texto: 'Cuando pides un cambio, el agente ubica de qué hablas, cambia solo esa parte y solo vuelve a dibujar esos segundos: una corrección tarda minutos, no media hora. Te contesta punto por punto qué hizo con cada cosa.'
      },
      {
        icono: 'check',
        titulo: 'No gasta dos veces',
        texto: 'Las imágenes, clips y frases de voz que ya se generaron se reutilizan: en un cambio solo se pide lo nuevo.'
      },
      {
        icono: 'sparkles',
        titulo: 'Revisa como un editor',
        texto: 'Antes de entregar mira el ritmo, el movimiento en cada corte y el video al lado de la referencia, y un segundo agente lo revisa con ojos frescos. Avisa si algo tapa un texto, si un brazo sale del cuadro o si una imagen parpadea.'
      },
      {
        icono: 'wand',
        titulo: 'Gestos seguidos',
        texto: 'Un personaje marioneta puede hablar y luego señalar o saludar en la misma capa, pasando de un gesto a otro sin cortes.'
      }
    ]
  },
  {
    version: '0.1.33',
    fecha: '2026-11-11',
    resumen: 'Escenas 2.5D más limpias y personajes que gesticulan de verdad.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Una escena, varias tomas',
        texto: 'Si cortas a otro encuadre de la misma imagen, las capas con profundidad lo siguen calzadas: ya no se descuadran ni asoma lo que hay detrás.'
      },
      {
        icono: 'image',
        titulo: 'Fotos partidas en planos más limpias',
        texto: 'Al partir una foto en planos ya no queda la silueta fantasma de lo que tapaba, y cada plano trae margen para que su borde no entre al moverse.'
      },
      {
        icono: 'sparkles',
        titulo: '«Habla» se nota',
        texto: 'La marioneta que habla mueve más la cabeza, el tronco y las manos, como alguien que cuenta algo.'
      },
      {
        icono: 'wand',
        titulo: 'El agente revisa más',
        texto: 'Avisa si un texto cae donde se mueven los brazos de un personaje o si un fondo vacío se queda sin nada encima.'
      }
    ]
  },
  {
    version: '0.1.32',
    fecha: '2026-11-11',
    resumen: 'Escenas con distancia, personajes que gesticulan y una cámara 3D: todo sin gastar créditos.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Escena 2.5D',
        texto: 'Dale «Profundidad» a una capa y seguirá a la cámara del clip: lo lejano se mueve poco y lo cercano mucho, como un paisaje hecho de capas. También tiene «Desenfoque» para lo que está fuera de foco.'
      },
      {
        icono: 'sparkles',
        titulo: 'Personajes marioneta',
        texto: 'En el menú de movimiento de una persona recortada: «Marioneta: habla, asiente, ladea la cabeza, cambia el peso», y con los brazos separados del cuerpo «saluda, señala, explica». Recorte encuentra su esqueleto y la mueve por huesos (la primera vez baja un modelo de 134 MB).'
      },
      {
        icono: 'film',
        titulo: 'Cámara 3D',
        texto: 'En cada clip: «Toma de cámara» (acercarse, alejarse, travelling, grúa, empuje), paneo, cámara en mano y profundidad de campo con su foco. Con capas con profundidad encima, se ve en 3D.'
      },
      {
        icono: 'wand',
        titulo: 'El agente lo usa',
        texto: 'El agente arma escenas por capas, parte una foto en planos por distancia, mueve a los personajes y elige una toma por momento.'
      }
    ]
  },
  {
    version: '0.1.31',
    fecha: '2026-11-11',
    resumen: 'Anima tus imágenes recortadas sin gastar créditos: respiran, se balancean, ondean, flotan o echan humo.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Imágenes que se mueven',
        texto: 'Elige una capa de imagen y, en su menú de movimiento: «Respira», «Se balancea», «Ondea», «Flota» o «Humo». Se anima en bucle como en After Effects, sin clips ni créditos. Vuelve a «Imagen quieta» cuando quieras.'
      },
      {
        icono: 'layers',
        titulo: 'Mejor con la imagen sin fondo',
        texto: 'Quítale el fondo primero: así la bandera ondea sola y el personaje respira sin arrastrar el fondo.'
      },
      {
        icono: 'film',
        titulo: 'También el agente',
        texto: 'El agente de Recorte anima las piezas recortadas de sus videos (la bandera, el personaje, el humo) y te llegan animadas al editor.'
      }
    ]
  },
  {
    version: '0.1.30',
    fecha: '2026-11-11',
    resumen: 'Acabado de documental: movimientos sin temblor, recortes sin borde verde, letras de revista y personajes que se mueven.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Movimientos como de cámara',
        texto: 'Los acercamientos, paneos y capas que se mueven ya no tiemblan, y los barridos llevan desenfoque de movimiento.'
      },
      {
        icono: 'image',
        titulo: 'Recortes limpios',
        texto: 'Al quitar un fondo verde ya no queda borde verde, y el humo o el pelo se quedan semitransparentes.'
      },
      {
        icono: 'type',
        titulo: 'Letras de revista',
        texto: 'Playfair Display (la serif cursiva de los títulos elegantes) y Anton (la condensada de los titulares enormes), en el editor y en el video final. Nueva letra «Titular».'
      },
      {
        icono: 'sparkles',
        titulo: 'Personajes que se mueven',
        texto: 'El agente puede animar un personaje recortado (un clip sin fondo encima del video), como en los documentales de redes.'
      },
      {
        icono: 'check',
        titulo: 'Sin textos dobles ni tapados',
        texto: 'El agente revisa que los títulos no repitan los subtítulos ni los tapen, y los subtítulos quedan a su altura en el editor.'
      }
    ]
  },
  {
    version: '0.1.29',
    fecha: '2026-11-11',
    resumen: 'El monitor ya reproduce sin saltos y el botón Exportar vuelve a estar a la vista.',
    novedades: [
      {
        icono: 'play',
        titulo: 'Reproducir sin saltos',
        texto: 'Las transiciones se ven como en el video final: la imagen anterior sale empujada o se funde, sin parpadeos a negro ni imágenes que se salen del cuadro.'
      },
      {
        icono: 'type',
        titulo: 'Subtítulos enteros',
        texto: 'Los rótulos y subtítulos del monitor usan su ancho y ya no se parten en dos líneas cortas.'
      },
      {
        icono: 'download',
        titulo: 'Exportar siempre a la vista',
        texto: 'Si la barra de la timeline no cabe, el zoom y Exportar pasan a una segunda línea en vez de esconderse.'
      }
    ]
  },
  {
    version: '0.1.28',
    fecha: '2026-11-10',
    resumen: 'Videos mucho más vivos: capas que se mueven, fondos que se quitan solos, filtros de película y transiciones con movimiento.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Capas que se mueven',
        texto: 'Una capa puede entrar desde un lado, cruzar volando, subir, acercarse o girar mientras está. En pausa ves dónde empieza y una silueta de dónde termina: arrastra cualquiera de las dos. Así se arman escenas por capas con efecto 3D.'
      },
      {
        icono: 'image',
        titulo: 'Quitar fondo',
        texto: 'Elige una capa de imagen y dale a «Quitar fondo»: queda solo la persona o el objeto. Un fondo liso sale al momento; cualquier otra foto la resuelve un modelo que se baja la primera vez (178 MB).'
      },
      {
        icono: 'sliders',
        titulo: 'Filtros de película',
        texto: 'En «Filtros»: grano, polvo y rayas, trama de puntos de revista, viñeta y parpadeo, para todo el video. Los rótulos siguen nítidos.'
      },
      {
        icono: 'film',
        titulo: 'Transiciones y texto que se arma',
        texto: 'Cada corte puede entrar con un barrido, zoom, desenfoque, destello o círculo. Los rótulos pueden aparecer palabra a palabra, letra a letra, con rebote o subiendo.'
      },
      {
        icono: 'sparkles',
        titulo: 'También para el agente',
        texto: 'El agente de Recorte y Claude Code usan todo esto: piden imágenes ya recortadas, mueven capas, ponen filtros y transiciones, y te lo dejan editable.'
      }
    ]
  },
  {
    version: '0.1.27',
    fecha: '2026-11-10',
    resumen: 'El agente ya hace mini documentales con títulos de revista, objetos de museo en 3D y fotos de archivo, y los puedes retocar en el editor.',
    novedades: [
      {
        icono: 'type',
        titulo: 'Títulos de revista',
        texto: 'Preguntas de gancho con una palabra enorme en serif cursiva roja, años subrayados, la etiqueta amarilla con un nombre, palabras que flotan y una palabra final que llena la pantalla. En el editor llegan como rótulos sueltos, con la nueva letra Cursiva.'
      },
      {
        icono: 'cubo',
        titulo: 'Objetos de museo y fotos de archivo',
        texto: 'Una obra, un cohete o un producto con su marco, bajo un foco de luz, entrando con un giro 3D. Y fotos en blanco y negro que caen una sobre otra.'
      },
      {
        icono: 'film',
        titulo: 'Copia el estilo de un video',
        texto: 'Pásale al agente un video de referencia: lista sus efectos, usa la pieza que hace cada uno y respeta su ritmo. Si algo no lo puede hacer, te lo dice.'
      },
      {
        icono: 'clock',
        titulo: 'Render más rápido',
        texto: 'Los videos con muchos textos se arman cerca de un tercio más rápido.'
      }
    ]
  },
  {
    version: '0.1.26',
    fecha: '2026-11-10',
    resumen: 'Oye cada voz antes de elegirla, graba tu voz frase por frase y tus retoques ya no se pierden al rehacer un video.',
    novedades: [
      {
        icono: 'play',
        titulo: 'Oye la voz antes de elegirla',
        texto: 'En el menú Voz de la caja, cada voz tiene su botón para oírla. La primera vez se genera una muestra corta y después suena al momento.'
      },
      {
        icono: 'music',
        titulo: 'Narra con tu voz',
        texto: 'En el editor, elige una frase de la narración y dale a «Grabar» para decirla tú, o graba una nueva donde está el cabezal. El silencio del principio y del final se quita solo.'
      },
      {
        icono: 'undo',
        titulo: 'Tus retoques se quedan',
        texto: 'Si le pides al agente otra versión, sabe lo que cambiaste a mano en el editor (rótulos, voz, logos, sonidos, música) y lo conserva.'
      },
      {
        icono: 'layers',
        titulo: 'Logos y sonidos sueltos',
        texto: 'El agente ya pone logos e íconos encima y efectos de sonido (whoosh, pop, ding…). En el editor llegan en sus pistas, para moverlos o quitarlos.'
      },
      {
        icono: 'sparkles',
        titulo: 'Crear desde tu agente',
        texto: 'Claude Code (u otro agente conectado) ya puede pedirle un video nuevo al agente de Recorte, conversar el plan y darle a «Hazlo». Antes de gastar en voz o clips te pregunta.'
      }
    ]
  },
  {
    version: '0.1.25',
    fecha: '2026-11-10',
    resumen: 'Claude Code (u otro agente) ya puede ver y editar tus proyectos de Recorte mientras la app está abierta.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Recorte desde tu agente',
        texto:
          'En Ajustes › «Recorte desde tu agente», un botón conecta Claude Code. Desde ahí puede ver tus proyectos, mirar cómo queda un momento, poner rótulos, logos y sonidos, cortar, transcribir y exportar. Solo funciona en tu equipo y con una contraseña propia.'
      },
      {
        icono: 'undo',
        titulo: 'Lo ves y lo deshaces',
        texto: 'Lo que cambia el agente aparece al momento en tu editor y se deshace con Ctrl+Z, como cualquier retoque tuyo.'
      },
      {
        icono: 'type',
        titulo: 'El chat sabe qué dice la narración',
        texto: 'Los videos que hace el agente se transcriben solos al abrirlos en el editor, así el cambio rápido entiende lo que se dice.'
      }
    ]
  },
  {
    version: '0.1.24',
    fecha: '2026-11-10',
    resumen: 'Logos encima del video, rótulos donde quieras y efectos de sonido, todo editable en la timeline. Y los agentes funcionan mejor.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Encima del video',
        texto:
          'Pon un logo, un ícono o una toma de apoyo encima del video con «Encima» o arrastrándolo desde la biblioteca. Muévelo en el monitor, cámbiale el tamaño por la esquina y elige si entra con pop o fundiéndose.'
      },
      {
        icono: 'type',
        titulo: 'Rótulos donde quieras',
        texto: 'Arrastra cualquier rótulo en el monitor para ponerlo en su sitio; se pega al centro con una guía.'
      },
      {
        icono: 'sparkles',
        titulo: 'Efectos de sonido',
        texto: 'Una pista nueva con whoosh, pop, ding y caja registradora, o un sonido de tu equipo, cada uno con su volumen.'
      },
      {
        icono: 'check',
        titulo: 'Subtítulos y agentes más fiables',
        texto:
          'Los subtítulos ya no salen duplicados en el editor. «Hazlo directo» arranca sin preguntar, Codex funciona en Windows, OpenCode y Gemini CLI se entienden mejor y los archivos con BOM ya no fallan.'
      }
    ]
  },
  {
    version: '0.1.23',
    fecha: '2026-11-10',
    resumen: 'El agente ve todo lo que tienes conectado y te propone usarlo cuando mejora el video, con un botón para activarlo.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Te propone tus herramientas',
        texto:
          'Si tienes la voz, Flow o ChatGPT conectados y no los elegiste, el agente te dice en la charla para qué servirían y cuánto cuestan. Un botón «Activar» los pone en la caja; nunca usa nada que no actives.'
      },
      {
        icono: 'layers',
        titulo: 'Las tarjetas se combinan con todo',
        texto: 'Ninguna tarjeta apaga herramientas: «Explicativo 3D» mezcla el 3D con tu voz, tus imágenes y clips generados y tu material.'
      }
    ]
  },
  {
    version: '0.1.22',
    fecha: '2026-11-10',
    resumen: 'Nueva tarjeta «Explicativo 3D»: un mundo 3D animado con personaje, íconos y texto palabra por palabra, que se guarda como plantilla para que cada video salga igual.',
    novedades: [
      {
        icono: 'cubo',
        titulo: 'Explicativo 3D',
        texto:
          'En «Enseñar». El agente arma un mundo 3D animado (un personaje del tema, dos ambientes, íconos 3D, texto palabra por palabra y tarjetitas) con tu guion o tu audio, sin fotos ni clips generados.'
      },
      {
        icono: 'layers',
        titulo: 'Su plantilla se reutiliza',
        texto: 'Cuando el primer video sale bien, Recorte guarda su diseño: los siguientes de ese tipo parten de él, se ven igual y gastan menos.'
      }
    ]
  },
  {
    version: '0.1.21',
    fecha: '2026-11-10',
    resumen: 'Subtítulos de principio a fin y editables uno a uno, las tarjetas de tipo de video vuelven a guiar al agente y más clips cuando los pides.',
    novedades: [
      {
        icono: 'type',
        titulo: 'Subtítulos editables',
        texto:
          'El agente pone los subtítulos y los rótulos en su receta, no pegados al video: en el editor cada frase es un texto suelto que cambias a mano (texto, letra, color y color de la caja) o con el chat. Y si hay voz, van de principio a fin.'
      },
      {
        icono: 'layers',
        titulo: 'Las tarjetas de tipo de video funcionan',
        texto: 'Clase, Lista, Promo, Historia… vuelven a darle al agente su estructura, su ritmo y su cierre. La creación muestra el tipo elegido.'
      },
      {
        icono: 'film',
        titulo: 'Anima lo que le pidas',
        texto: 'En un cambio sobre un video ya hecho, el agente puede generar los clips que le pidas (hasta 12) y te dice cuánto costaron. Antes se quedaba en los del primer plan.'
      }
    ]
  },
  {
    version: '0.1.20',
    fecha: '2026-11-10',
    resumen: 'Sube tu audio y el agente arma el video sobre él, con un guion gráfico que te dice cuántos clips de Flow usará y cuánto cuestan antes de gastar.',
    novedades: [
      {
        icono: 'music',
        titulo: 'Un video sobre tu audio',
        texto:
          'Con el «+» de la caja ya puedes subir audios (mp3, wav, m4a y los de WhatsApp). Recorte lo transcribe con sus tiempos y esa es la voz del video: cada escena calza con su frase.'
      },
      {
        icono: 'film',
        titulo: 'Guion gráfico con el costo',
        texto:
          'Antes de generar, el agente te muestra una escena por frase: sus segundos, qué se ve y si es clip o imagen, con el total de clips y créditos. Lo ajustan en el chat y solo se genera al decir «Hazlo».'
      },
      {
        icono: 'sparkles',
        titulo: 'Los clips que pida el guion',
        texto:
          'Ya no hay tope de 3 clips: se generan los del guion que apruebes (hasta 12). Primero hace la imagen de cada escena y la usa de referencia para que todo se vea coherente.'
      }
    ]
  },
  {
    version: '0.1.19',
    fecha: '2026-11-10',
    resumen: 'Todo pasa en el editor: conversas el plan con el agente, le pides cambios en vivo y, si se acaba el uso de tu plan, sigue solo donde iba.',
    novedades: [
      {
        icono: 'layers',
        titulo: 'Todo en el editor, con el chat al lado',
        texto:
          'Ya no hay pantalla de pasos: ves tu material y, al terminar, el editor ocupa ese lugar con el mismo chat. La caja del chat trae todo: material, agente y modelo, voz, imágenes, clips y «Pregúntame antes / Hazlo directo». Puedes parar al agente cuando quieras.'
      },
      {
        icono: 'sparkles',
        titulo: 'Conversa el plan',
        texto:
          'Con «Pregúntame antes» el agente te propone ideas y te pregunta con opciones hasta tener el plan; tú dices «Hazlo». También puede generarte imágenes o clips en plena charla (antes de un clip te dice cuánto cuesta).'
      },
      {
        icono: 'scissors',
        titulo: 'Cambios en el mismo video',
        texto:
          '«Cambio rápido» toca la timeline al momento, sin rehacer el video. Si el agente lo rehace, la versión nueva entra en el mismo editor y Ctrl+Z vuelve a la anterior con tus retoques.'
      },
      {
        icono: 'clock',
        titulo: 'Si se acaba el uso, no se pierde nada',
        texto:
          'Si tu plan se queda sin uso a mitad del video, queda en pausa y sigue solo cuando se renueva (con la app abierta), desde donde iba. O elige otro agente y dale a «Seguir donde iba». Si el render ya había terminado, te lo entrega igual.'
      },
      {
        icono: 'film',
        titulo: 'Mejor criterio de edición',
        texto:
          'La duración la decide el material (ya no 30 s por defecto), el agente ordena las tomas por lo que cuenta, pone los logos cuando se nombran, no tapa caras, no monta subtítulos y no deja renders a medias.'
      }
    ]
  },
  {
    version: '0.1.18',
    fecha: '2026-11-10',
    resumen: 'El agente genera imágenes y clips con tus cuentas, recibe carpetas enteras de material y eliges su modelo en un menú nuevo.',
    novedades: [
      {
        icono: 'image',
        titulo: 'Imágenes y clips para el agente',
        texto:
          'Elige en la caja imágenes de Google Flow (Nano Banana) o de ChatGPT y clips de Flow (Veo u Omni). El agente los pide cuando el video los necesita, con tus fotos de referencia si hace falta; los clips, hasta 3 y con tope de costo.'
      },
      {
        icono: 'carpeta',
        titulo: 'Una carpeta entera de material',
        texto: 'El botón «+» añade archivos o una carpeta: el agente recibe todas sus fotos y videos, también los de subcarpetas.'
      },
      {
        icono: 'sliders',
        titulo: 'Elegir modelo, más claro',
        texto:
          'Los agentes a un lado y sus modelos al otro, con para qué sirve cada uno, el recomendado y el esfuerzo. Aparecen los modelos nuevos (Fable 5.2) y los nombres exactos de ChatGPT (GPT-6-Luna, GPT-5.6-Terra…).'
      },
      {
        icono: 'check',
        titulo: 'Caja más simple',
        texto: 'Empieza sin voz, ya no pide la duración (dila en tu pedido si la quieres) y enviar es una flecha.'
      }
    ]
  },
  {
    version: '0.1.17',
    fecha: '2026-11-10',
    resumen: 'Crear es un solo agente con voz desde el principio, y el video que hace se abre en el editor con cada cosa suelta para retocarla a mano.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Un solo modo para crear',
        texto:
          'La caja de crear ya no tiene «Agente» y «Guiado»: eliges quién lo hace, el formato, la duración y la voz, y ves sus pasos marcándose en el chat. Con «Hazlo directo» empieza solo si no tiene dudas.'
      },
      {
        icono: 'music',
        titulo: 'Voz elegida desde el principio',
        texto:
          'Elige una de las 30 voces de Gemini en la caja. El agente escribe lo que dice y Recorte lo narra frase a frase; en el editor cambias el texto de una frase y la regeneras, o pasas toda la narración a otra voz.'
      },
      {
        icono: 'layers',
        titulo: 'El video del agente, editable',
        texto:
          'Al terminar se abre el editor con cada foto, clip, rótulo, frase de voz y la música en su pista. Cambia una imagen, el tamaño, color o letra de un rótulo, el encuadre, el acercamiento o los fundidos sin pedirle nada al agente.'
      },
      {
        icono: 'type',
        titulo: 'El chat del editor hace más',
        texto:
          'Pídele «cambia lo que dice la frase 2», «pon el título en amarillo y más grande» o «quítale el sonido al clip 3»: lo hace en el mismo proyecto y se deshace con Ctrl+Z.'
      },
      {
        icono: 'log-out',
        titulo: 'Cambiar de cuenta del agente',
        texto:
          'Después de «Desconectar», «Conectar» abre siempre la autorización del agente: puedes entrar con otra cuenta. Tu sesión fuera de Recorte no se toca.'
      },
      {
        icono: 'check',
        titulo: 'Agentes más fiables',
        texto:
          'Claude y Codex recuerdan la conversación entre el plan y cada cambio (gastan menos), Recorte sabe cuándo terminaron aunque dejen algo abierto, y un retoque pequeño ya no rehace el guion ni la voz.'
      }
    ]
  },
  {
    version: '0.1.15',
    fecha: '2026-11-09',
    resumen: 'Desconexión voluntaria de agentes y corrección de bloqueos al entregar o editar videos.',
    novedades: [
      {
        icono: 'log-out',
        titulo: 'Desconectar agentes',
        texto:
          'Ahora puedes desconectar tu cuenta o dejar de usar un agente activo en cualquier momento desde Inicio, sin necesidad de reiniciar la app ni borrar archivos a mano.'
      },
      {
        icono: 'sparkles',
        titulo: 'Entrega de video sin bloqueos',
        texto:
          'Se solucionó el problema donde la entrega del video se quedaba atascada en amarillo. Ahora el render y las comprobaciones entregan el video de inmediato al terminar.'
      }
    ]
  },
  {
    version: '0.1.13',
    fecha: '2026-11-08',
    resumen: 'Eliges el modelo y el esfuerzo de cada agente, el modo agente hace los videos con un kit más rápido y ya no se queda atascado.',
    novedades: [
      {
        icono: 'sliders',
        titulo: 'Modelo y esfuerzo de cada agente',
        texto:
          'En «Por paso» ves los modelos que tiene de verdad cada agente conectado (Claude Code, OpenCode, Antigravity…) y eliges cuánto piensa: bajo, medio, alto, muy alto o máximo, si el modelo lo admite. Cuando sale un modelo nuevo, aparece solo.'
      },
      {
        icono: 'sparkles',
        titulo: 'El kit del modo agente',
        texto:
          'El agente ya no programa el video desde cero: escribe una receta corta (qué foto, cuándo, con qué rótulo y efecto) y el kit de Recorte la hace en una sola pasada, con la música en su golpe. Fotos a pantalla completa, antes y después, collage, frases con brillo y más.'
      },
      {
        icono: 'check',
        titulo: 'Pasa solo al siguiente paso',
        texto:
          'Si el agente dejaba algo corriendo de fondo (un render, por ejemplo), Recorte seguía esperando aunque ya hubiera terminado, y la barra se ponía en amarillo. Ahora en cuanto el agente responde, pasa al siguiente paso.'
      },
      {
        icono: 'clock',
        titulo: 'El progreso sigue donde iba',
        texto:
          'Si sales del estudio y vuelves mientras el agente trabaja, el reloj y la barra siguen donde iban, y la lista de lo que hace se actualiza en vivo. Cada video lleva su propio progreso.'
      }
    ]
  },
  {
    version: '0.1.12',
    fecha: '2026-11-07',
    resumen: 'Recorte sabe de verdad si tu agente tiene la sesión iniciada.',
    novedades: [
      {
        icono: 'key',
        titulo: 'Sesión al día',
        texto:
          'Si cerraste sesión o caducó, Inicio vuelve a mostrar «Conectar» (antes Claude Code podía seguir apareciendo como listo). Y si se cae mientras trabaja, te avisa al momento para que lo reconectes.'
      }
    ]
  },
  {
    version: '0.1.11',
    fecha: '2026-11-07',
    resumen: 'Si el agente no puede trabajar, te dice por qué en claro.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Avisos que se entienden',
        texto:
          'Cuando el filtro de contenido de tu agente (por ejemplo Antigravity) rechaza el pedido, Recorte te lo explica y te dice qué probar, en vez de mostrar un error técnico. Y si el agente responde sin plan, ves lo que dijo.'
      }
    ]
  },
  {
    version: '0.1.10',
    fecha: '2026-11-07',
    resumen: 'La licencia del instalador ya se lee bien.',
    novedades: [
      {
        icono: 'check',
        titulo: 'Licencia legible',
        texto: 'Al instalar Recorte, el acuerdo de licencia se ve con sus tildes, eñes y comillas, en vez de caracteres raros.'
      }
    ]
  },
  {
    version: '0.1.9',
    fecha: '2026-11-07',
    resumen: 'El modo agente trabaja mucho más rápido: mira un vistazo de tus archivos en vez de abrirlos enteros.',
    novedades: [
      {
        icono: 'clock',
        titulo: 'Plan en pocos minutos',
        texto:
          'Recorte prepara un vistazo de tus archivos (miniaturas de las fotos, fotogramas y audio de los videos) y el agente lo mira en segundos. El plan es solo un vistazo; lo pesado se hace al darle a «Hazlo», sin repetir lo que ya vio.'
      },
      {
        icono: 'sparkles',
        titulo: 'Sabes cuánto lleva',
        texto: 'La barra ya no inventa un porcentaje: muestra el tiempo que lleva frente a lo que suele tardar ese paso, te avisa si se pasa, y debajo ves lo último que hizo el agente.'
      }
    ]
  },
  {
    version: '0.1.8',
    fecha: '2026-11-07',
    resumen: 'Sube tus fotos del iPhone (HEIC) y carpetas comprimidas (.zip) directamente.',
    novedades: [
      {
        icono: 'paperclip',
        titulo: 'Zip y fotos HEIC',
        texto:
          'En Crear con IA ya puedes adjuntar un .zip (se abre y se usan sus fotos y videos) y fotos HEIC/HEIF del iPhone (se pasan a JPG solas). Si algo no se puede usar, te lo dice en el chat.'
      }
    ]
  },
  {
    version: '0.1.7',
    fecha: '2026-11-07',
    resumen: 'Antigravity también trabaja en modo agente, y las imágenes generadas ya no vienen elegidas por defecto.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Antigravity en modo agente',
        texto:
          'Con tu cuenta de Google, Antigravity ahora puede hacer videos en modo agente: mira tus fotos, escribe sus archivos y ejecuta FFmpeg o Python, siempre dentro de la carpeta del video.'
      },
      {
        icono: 'image',
        titulo: 'Sin imágenes por defecto',
        texto: 'En Crear con IA, «Imágenes» empieza en «Sin imágenes»: tú eliges si quieres que se generen y con qué.'
      }
    ]
  },
  {
    version: '0.1.6',
    fecha: '2026-11-07',
    resumen: 'Al día con los modelos nuevos de Google Flow.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Omni 1.2 Flash en los clips',
        texto:
          'El modelo nuevo de Flow ya se puede elegir en Crear con IA → Clips. Omni 1.1 Flash, Veo 3.1 Fast y Veo 3.1 Quality avisan que Flow los retira el 5 de diciembre, y desde ese día dejan de ofrecerse. Los costos ahora se muestran en puntos, como en Flow.'
      }
    ]
  },
  {
    version: '0.1.5',
    fecha: '2026-11-07',
    resumen: 'Modo agente: tu agente trabaja como un editor de verdad, con herramientas, y comprueba antes de entregarte.',
    novedades: [
      {
        icono: 'sparkles',
        titulo: 'Modo agente en Crear con IA',
        texto:
          'Elige «Agente» en la caja: mira tus archivos de verdad, te propone un plan corto y, cuando le dices «Hazlo», lo hace con FFmpeg, Python o HyperFrames. Sirve para cualquier cosa: un reel, un recurso con croma, una comparativa.'
      },
      {
        icono: 'check',
        titulo: 'Se comprueba antes de entregar',
        texto: 'Saca fotogramas de lo que hizo, los mira y corrige. Recorte también lo revisa y te enseña esos fotogramas junto al video.'
      },
      {
        icono: 'undo',
        titulo: 'Cambios sobre lo mismo',
        texto: '«Haz el brillo más fino»: el agente parte de su trabajo y cambia solo eso, conservando lo que te gustó.'
      },
      {
        icono: 'key',
        titulo: 'Avisos claros del agente',
        texto: 'Si la sesión de tu agente caducó o llegó al límite de su plan, ahora te lo dice en claro y te indica qué hacer.'
      }
    ]
  },
  {
    version: '0.1.4',
    fecha: '2026-11-07',
    resumen: 'Copia el estilo de edición de un video de referencia: Recorte lo mide, tu agente lo estudia y te dice qué se puede copiar con lo que tienes conectado.',
    novedades: [
      {
        icono: 'film',
        titulo: 'Video de referencia en Crear con IA',
        texto:
          'Junto al clip de adjuntos hay un botón nuevo para subir un video cuyo estilo quieres copiar. Se analiza para copiar su edición; no entra en tu video.'
      },
      {
        icono: 'sparkles',
        titulo: 'Fase Estilo: ficha e informe de viabilidad',
        texto:
          'Recorte mide la referencia en tu equipo (planos, ritmo, voz, color) y tu agente estudia los fotogramas. Ves la ficha de estilo —editable en ritmo y subtítulos— y qué porcentaje se puede copiar con lo conectado hoy, con atajos para conectar lo que falta.'
      },
      {
        icono: 'layers',
        titulo: 'Tus videos entran completos y el agente sabe qué dicen',
        texto:
          'Antes solo se usaban los primeros 20 s de cada video tuyo; ahora entran completos. Al escribir el guion, el agente recibe qué se dice en cada segundo y elige los mejores trozos, y si hay referencia, también su ficha de estilo.'
      }
    ]
  },
  {
    version: '0.1.3',
    fecha: '2026-11-07',
    resumen: 'Las herramientas de video se bajan con un botón: ya no hay que instalar nada a mano.',
    novedades: [
      {
        icono: 'download',
        titulo: 'FFmpeg, Python y Node.js con un botón',
        texto:
          'En Ajustes → Herramientas de video, «Descargar» baja cada una de su página oficial a la carpeta de Recorte y comprueba que llegó bien. No se instala nada en Windows ni se tocan las que ya tengas.'
      },
      {
        icono: 'check',
        titulo: 'Instalar todo lo que falta',
        texto: 'Un solo botón baja e instala, en orden, lo que le falte a tu equipo: FFmpeg, Python con sus paquetes, Node.js y HyperFrames.'
      }
    ]
  },
  {
    version: '0.1.2',
    fecha: '2026-11-07',
    resumen: 'Imágenes con tu cuenta de ChatGPT, iconos nuevos y esta ventana para contarte lo nuevo.',
    novedades: [
      {
        icono: 'image',
        titulo: 'Imágenes con ChatGPT',
        texto:
          'Si conectas «ChatGPT (Codex)» en Ajustes → Agentes, en Crear con IA → Imágenes aparece «ChatGPT Imágenes», junto a los modelos de Google Flow. Usa el modelo de imágenes de tu plan de ChatGPT.'
      },
      {
        icono: 'sparkles',
        titulo: 'Iconos nuevos',
        texto: 'Todos los iconos de la app se rehicieron con un mismo estilo: más limpios y más fáciles de reconocer.'
      },
      {
        icono: 'gift',
        titulo: 'Novedades en cada versión',
        texto: 'Cuando Recorte se actualice, te contará aquí qué cambió. Las puedes volver a ver en Ajustes → Versión.'
      }
    ]
  },
  {
    version: '0.1.1',
    fecha: '2026-11-07',
    resumen: 'Botón de descarga, licencia y actualizaciones automáticas.',
    novedades: [
      {
        icono: 'download',
        titulo: 'Actualizaciones automáticas',
        texto: 'Recorte busca versiones nuevas al abrirse y cada cuatro horas, las baja solo y te avisa para reiniciar.'
      }
    ]
  },
  {
    version: '0.1.0',
    fecha: '2026-11-07',
    resumen: 'La primera versión publicada.',
    novedades: [
      {
        icono: 'scissors',
        titulo: 'Editor con timeline',
        texto: 'Clips, textos, música, zoom y color, con deshacer, varios medios por proyecto y exportación a MP4.'
      },
      {
        icono: 'sparkles',
        titulo: 'Un agente que edita, propone y aprende',
        texto: 'Le pides cambios con tus palabras, te propone los siguientes pasos y aprende tu criterio. Lo puedes parar, editar y reenviar.'
      },
      {
        icono: 'film',
        titulo: 'Crear con IA',
        texto: 'Del pedido al guion, la voz, las imágenes y clips de Google Flow, y el video terminado.'
      }
    ]
  }
]

/** Compara versiones x.y.z: negativo si a < b. */
export function compararVersion(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}

/**
 * Las versiones que el usuario aún no vio, de la más nueva a la más vieja (hasta la actual). Quien instala Recorte por
 * primera vez (no vio ninguna) ve la presentación más reciente con portada, si es de las últimas versiones; si no, la
 * última versión.
 */
export function novedadesPendientes(actual: string, vista?: string): VersionNovedades[] {
  const hasta = NOVEDADES.filter((v) => compararVersion(v.version, actual) <= 0)
  if (!vista) {
    const portada = hasta.slice(0, 10).find((v) => v.portada)
    return portada ? [portada] : hasta.slice(0, 1)
  }
  return hasta.filter((v) => compararVersion(v.version, vista) > 0)
}

/** Las notas del release en GitHub (Markdown). */
export function notasMarkdown(version: string): string {
  const v = NOVEDADES.find((x) => x.version === version)
  if (!v) return `${nombreDe(version)} ${version}.`
  // La app instalada muestra la primera frase. El resumen de la última versión grande va al final.
  const i = NOVEDADES.indexOf(v), grande = v.portada ? undefined : NOVEDADES.slice(i + 1, i + 6).find((x) => x.portada)
  return [
    v.resumen,
    '',
    ...v.novedades.map((n) => `- **${n.titulo}.** ${n.texto}`),
    ...(grande ? ['', `${grande.resumen.replace(/\.$/, '')} (desde la ${grande.version}).`] : []),
    '',
    ...instalar(version)
  ].join('\n')
}

/** Recorte hasta la 0.8.x; Obsicut desde la 0.9.0. */
function nombreDe(version: string): string {
  return compararVersion(version, '0.9.0') < 0 ? 'Recorte' : 'Obsicut'
}

/** Qué archivo bajar en cada equipo, con su enlace a esta versión, y cómo abrirlo la primera vez. */
function instalar(version: string): string[] {
  const antes = compararVersion(version, '0.9.0') < 0, app = antes ? 'Recorte' : 'Obsicut'
  const base = `https://github.com/reninn34-arch/recorte/releases/download/v${version}`
  return [
    `## Descargar ${app} ${version}`,
    '',
    '| Tu equipo | Archivo |',
    '| --- | --- |',
    `| Windows 10 u 11 | [${app}-Setup.exe](${base}/${app}-Setup.exe) |`,
    `| Mac con chip Apple (M1, M2, M3, M4…) | [${app}-Mac-arm64.dmg](${base}/${app}-Mac-arm64.dmg) |`,
    `| Mac con procesador Intel | [${app}-Mac-x64.dmg](${base}/${app}-Mac-x64.dmg) |`,
    '',
    '**Windows:** abre el instalador. Si ya tienes Recorte (así se llamaba antes), se actualiza solo y te avisa para reiniciar.',
    'Si Windows dice «Windows protegió tu PC»: *Más información* → *Ejecutar de todas formas*.',
    '',
    '**Mac:** ¿cuál es tu Mac? Menú Apple → *Acerca de esta Mac*: si dice «Chip Apple M…», baja el de chip Apple; si dice',
    '«Procesador Intel», el de Intel. Abre el .dmg y arrastra Obsicut a *Aplicaciones* (si ya tenías Recorte, bórralo de *Aplicaciones* para no tener las dos abiertas a la vez). La primera vez, macOS dice que no',
    'puede comprobar la app (aún no está firmada por Apple): ve a *Ajustes del Sistema → Privacidad y seguridad* y da clic en',
    '*Abrir igualmente*. Para las siguientes versiones, usa «Reiniciar y actualizar» en Obsicut. Si la actualización automática falla, puedes descargar el instalador desde esta página.'
  ]
}
