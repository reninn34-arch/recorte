import type { Creacion } from '../shared/creacion'

/**
 * La tarjeta Explicativo 3D, como el explicativo de Sloth (traído con permiso de su creador y rehecho para Recorte en
 * `python/motor3d/explicativo`): el agente escribe el guion, la voz, `subtitulos.txt` y `momentos.json`, hace la pieza
 * central si la biblioteca no la tiene, y `motor3d/explicativo/hacer.mjs` arma el mundo 3D, las tarjetas, el titular,
 * el contador, el personaje y el texto. Las reglas del guion son las de Sloth (SKILL.md, «Para que lo vean»), adaptadas.
 */
export function seccionExplicativo(c: Pick<Creacion, 'formato' | 'adjuntos'> & Partial<Pick<Creacion, 'duracion'>>, narracion: boolean, modelos: string[] = []): string {
  const dura = c.duracion && c.duracion > 0 ? Math.round(c.duracion) : 0
  const formato = c.formato === 'horizontal' ? '16:9' : '9:16'
  const fotos = c.adjuntos.filter((a) => a.tipo === 'imagen').length
  const biblioteca = modelos.length
    ? `En \`modelos-3d/\` ya hay: ${modelos.join(', ')} (mira su \`ficha.json\` y su \`vista.jpg\`); si uno es ese objeto, úsalo.`
    : 'La biblioteca `modelos-3d/` todavía no tiene ninguno.'
  return `## Cómo se hace «Explicativo 3D» (NO programes la escena)
Tú escribes el guion, la voz, \`subtitulos.txt\` y \`momentos.json\` (qué se ve en cada palabra), y haces la pieza central si
no está; \`node motor3d/explicativo/hacer.mjs <carpeta>\` arma lo demás: un solo mundo 3D que la cámara recorre (cada cosa
entra en la palabra que la nombra, en fila; lo ya dicho se queda atrás; al cierre se ve la fila entera), las tarjetas,
el titular del gancho, el contador, el personaje y el texto palabra por palabra. **Lee \`motor3d/explicativo/LEEME.md\`
entero antes de planear**; hay un ejemplo completo en \`motor3d/explicativo/ejemplo/\`. El video va en
\`"formato": "${formato}"\`. Trabaja en una carpeta, por ejemplo \`explicativo/\`.

### El guion (lo que decide si alguien se queda)
Antes de la voz, léelo como alguien que va pasando videos y no sabe nada del tema, y ponle de 1 a 10: ¿se detendría?,
¿lo entiende a la primera?, ¿se ríe?, ¿se queda hasta el final?, ¿se lleva algo que no sabía? Lo que no llegue a 9,
reescríbelo antes de la voz: es lo más barato de cambiar.
- **El gancho, en la primera frase**, de menos de diez palabras, sobre algo que todos conocen y que contradiga lo que el
  que mira ya cree («Tu tamal lleva cal. Sí, la de pintar paredes.»). Nada de «Hoy te cuento…» ni «¿Sabías que…?».
- **Un remate cada ocho o diez segundos**: las últimas palabras de una frase giran lo que venía (una comparación
  absurda, una exageración), y el remate también enseña. Una broma que se sale del tema, fuera.
- **Una situación concreta del lugar del que mira**, con su hora y quién está. **Una idea por frase**, frases cortas,
  palabras de todos los días; las cifras en letra («sesenta y nueve por ciento»).
- **Nombra lo que enseñas** (el nombre que alguien repetiría en la mesa), **no anuncies lo que vas a decir: dilo**,
  **el giro** (lo que creía y por qué no, con la prueba) y **en cadena** (cada frase abre la pregunta que cierra la siguiente).
- **El final vuelve al principio** (el gancho, ya resuelto) y cierra con la invitación de la marca si la hay.
- **Cada dato es verdadero**, de su fuente; el video informa, no aconseja. Sin emojis.
${dura ? `- **El usuario pidió unos ${dura} s: el guion tiene unas ${Math.round(dura * 3.4)} palabras** (3,4 por segundo con la voz
  ya acelerada), ni una idea más. Si no cabe todo, deja lo que más sorprende y corta lo demás.` : '- Dura lo que pide: unas 3,4 palabras por segundo (30 s ≈ 100 palabras).'}

### Los pasos
1. El guion en \`guion.md\`. ${
    narracion
      ? `**La voz es la del usuario**: \`python kit/kit.py ritmo vistazo/narracion-01.wav --palabras vistazo/narracion-01.json\`
   y luego \`python kit/kit.py palabras voz/voz-ritmo-palabras.json --guion guion.md --salida explicativo/palabras.json\`;
   en momentos.json, \`"voz": { "archivo": "../voz/voz-ritmo.wav", "palabras": "palabras.json" }\`. Respeta lo que dice:
   el guion es el suyo.`
      : `**La voz**: escribe \`voz/narracion.txt\` (una frase por renglón, el guion tal cual) y corre
   \`python kit/kit.py voz voz/narracion.txt\`; en momentos.json, \`"voz": { "frases": "../voz/narracion.txt" }\` (el
   motor las junta al ritmo del estilo, como Sloth: pausas cortas y un poco más rápida, unas 200 palabras por minuto,
   y pone cada palabra en su segundo).`
  }
2. **La pieza central** (lo que más sube el video: con ella la escena se arma frente al que mira; sin ella son íconos
   sueltos). Es el objeto que sostiene la historia (la olla del tamal, el aparato del baño de pies, la hogaza del pan). ${biblioteca}
   **Usa uno de la biblioteca solo si se ve bien y tiene los estados que tu historia pide** (míralo con \`--modelo <id>\`,
   abajo): uno pobre (tubos y cápsulas) baja todo el video. Si no está o no alcanza, **hazlo tú, detallado**, en \`modelos-3d/<id>/modelo.js\` con su \`ficha.json\` (el formato, en \`modelos-3d/LEEME.md\`):
   solo el núcleo de Three.js (no importa nada: recibe THREE), el objeto mismo sin mesa ni piso (el mundo ya los trae),
   compacto y casi tan alto como ancho (lo largo va de pie), con su forma de verdad (geometría propia: superficies que se
   curvan como el objeto real, como \`sonrisa-diseno\`, con cientos de líneas; no tres esferas) y MeshPhysicalMaterial. **Con props de 0 a 1 para lo que cambia en la historia** (en \`"props"\` de su
   ficha, con su valor de reposo), que se vean de frente y a su tamaño (la tapa que se levanta, el vapor que sale, la
   masa que se infla), y una que lo haga actuar solo mientras vale más de 0 (late, gotea, chispea: con \`t\` en
   \`animar\`), con el detalle de la vida real (lo que salta o se deshace), no solo subir y bajar.
   Míralo con \`node motor3d/explicativo/hacer.mjs explicativo --modelo <id>\` (\`previas/modelo-<id>.jpg\`: todo en 0 y
   luego cada prop en 1) y corrígelo hasta que alguien que no sabe nada diga qué es y vea cada cambio. Recorte lo
   guarda en la biblioteca para los siguientes videos.
3. \`subtitulos.txt\`: el guion, una frase por renglón (las mismas palabras, en el mismo orden), marcado como en Sloth.
   **Cada frase lleva sus marcas**: lo que no se marca sale fino y gris, así que sin marcas el texto entero se ve
   apagado. \`*negrita*\` en lo que carga sentido (de una a tres palabras por frase: el nombre, la cifra, el verbo que
   gira), \`[caja]\` en una palabra por frase (la que importa) y \`{Icono}palabra\` (un ícono de Phosphor, en PascalCase: \`Tooth\`) donde ayude:
   \`El *nervio* deja de [mandar] {Zap}*mensajes*.\`
4. \`momentos.json\`: un momento cada 2 o 3 segundos de voz (ninguno de más de 4 s). El primero es el primer cuadro y la
   portada: **la cosa protagonista haciendo ya lo que sorprende**. El protagonista vuelve en la mitad de los momentos o
   más y cambia: **la pieza central, con \`anima\`** (las props que cambian en esa palabra:
   \`{ "palabra": "hierve", "cosa": "olla", "anima": { "hierve": 1 } }\`), cada cambio cuando la voz lo dice y en ese
   orden (el gancho no gasta lo que se explica después), sin \`accion\` encima mientras cambia; \`gris\` para lo
   desmentido. Cinco cosas como mucho. Cada momento enseña aquello de lo que habla la frase. Lo que dice la tarjeta es
   lo que dice la voz (la misma cifra). ${fotos ? `El usuario trajo ${fotos} foto${fotos > 1 ? 's' : ''}: úsalas como tarjetas \`imagen\` (prueba real), después del gancho.` : 'De dos a tres fotos reales como prueba (tarjetas `imagen`), después del gancho: las del usuario o, si eligió imágenes generadas, las de `kit.py imagen` (un paciente, el antes); si no tiene ni eligió, propónselo: suben mucho el video.'}
   Un plano distinto en cada momento importante (\`camara\`).
   **Escenas, como en Sloth** (lo que más arma el video): \`"escenas": { "espejo": { "luz": "noche", "fondo": "#0b1f3a" },
   "consultorio": { "luz": "dia", "fondo": "#eef5fc" } }\` y \`"escena"\` en el momento que la abre. Cada escena es un lugar
   con su luz (\`estudio\`, \`dia\`, \`atardecer\`, \`noche\`, \`vela\`, \`neon\`) y su fondo; lo de esa escena se coloca alrededor
   del protagonista (o en su \`"en": [x, z]\`) y se queda puesto. Dos o tres escenas que cuentan el antes y el después (el
   problema de noche, la solución de día). **Los íconos son de Phosphor** (\`"icono": "Camera"\`, en PascalCase): salen
   sólidos en 3D; usa los colores con significado (\`protagonista\`, \`segundo\`, \`regla\`, \`dinero\`, \`pierde\`).
5. \`node motor3d/explicativo/hacer.mjs explicativo --revisa\` hasta que diga ✓ (dice todo lo que falla de una vez).
6. \`node motor3d/explicativo/hacer.mjs explicativo --previa\` y **mira \`previas/hoja.jpg\`**: que cada momento enseñe lo que
   se dice, que nada se tape ni se corte y que se entienda sin sonido. Corrige y repite, **dos vueltas como mucho**: solo
   lo que se tapa, se corta o queda vacío (lo que solo podría verse un poco mejor, no).
7. \`node motor3d/explicativo/hacer.mjs explicativo --salida salida/video.mp4\` (en primer plano). Entrega ese archivo.
   Dentro de Recorte lo arma su editor (dice «lo armó el editor de Recorte»): el mundo entra como una toma y el titular,
   el texto, la voz, la música, los sonidos y el cierre van en sus pistas, para que el usuario los cambie a mano. Si
   Recorte no responde, el motor lo hace todo solo y lo dice. No uses \`--sin-editor\`.

### Combinar (el mundo 3D no es lo único)
Lo que pide el usuario manda: si quiere clips, música, sus fotos o su material, **úsalo dentro del explicativo**, no lo
descartes porque el estilo sea 3D. Cada pieza, en el momento de la frase que la pide (el formato, en el LEEME):
- **Clips de video** (\`"clip"\` en un momento): los suyos (\`entrada/\`) o los de \`python kit/kit.py clip "…"\` si eligió
  clips generados (gastan créditos: solo los que pidió). \`"modo": "ventana"\` (una tarjeta con el video, el mundo
  alrededor: la prueba real), \`"pantalla"\` (el video ocupa todo bajo el texto: un plano de la vida real, una escena) o
  \`"capa"\` (un clip sin fondo, de \`kit.py clip … --recorte\`, encima del mundo: alguien que entra, señala o reacciona).
  \`"desde"\` (el segundo del clip donde empieza) y \`"sonido": true\` si su sonido importa. Un clip por momento, sin tarjeta.
- **Imágenes**: una foto de prueba es una tarjeta \`imagen\`; un objeto o personaje sin fondo (\`kit.py imagen "…" --recorte\`,
  o una foto suya recortada) puede ser **una cosa del mundo**: \`"cosas": { "abuela": { "imagen": "../medios/img-….png" } }\`,
  de pie en la fila y siempre de frente a la cámara.
- **El cierre de la marca**: si el usuario trajo su logo (un video o una imagen), va en
  \`"cierre": { "clip": "../entrada/logo.mp4", "dura": 3 }\` (o \`"imagen"\`): sale DESPUÉS de que termina la voz, a pantalla
  completa y sin texto. Nunca como \`clip\` de un momento mientras se habla.
- **Música: solo si el usuario la pidió o la trajo** (sin pedido, el video va sin música: solo la voz). Va arriba en
  momentos.json: \`"musica": { "archivo": "../medios/musica-….mp3", "volumen": 0.18 }\`; la suya, o una de
  \`python kit/kit.py musica --animo <ánimo>\` copiada con \`--usar\`. Se agacha sola cuando habla la voz y se va al final.
- **Efectos de sonido: por defecto, ninguno**. Solo si el usuario los pide o si lo que se
  ve hace ese ruido en la vida real (una puerta, monedas, una página, una campanilla): \`"sonido": "puerta"\` en ese momento
  (o \`{ "sonido": "monedas", "volumen": 0.4, "desfase": 0.2 }\`), de la biblioteca de grabaciones reales
  (\`python kit/kit.py sonidos\`). Pocos, y nunca uno por costumbre en cada cosa que entra.
Mira en las previas que cada clip y cada imagen se vean (la previa enseña su primer cuadro; el video, en movimiento).

- **El personaje** solo si el usuario trajo sus imágenes (una por pose, sin fondo: \`normal.png\` y \`normal-abierta.png\`…)
  o lo pide: ponlas en \`explicativo/personaje/\` y usa \`"personaje": "personaje"\` y \`pose\` en los momentos.

`
}
