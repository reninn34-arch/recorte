import type { Creacion } from '../shared/creacion'

/**
 * La tarjeta Cine 3D: la libertad de programar la escena 3D a medida (como el video de la lavadora con corte técnico),
 * un kit opcional de piezas de calidad de comercial (`motor3d/cine/piezas.js`) y, encima, el texto del Explicativo
 * (titular y palabra por palabra, `motor3d/cine/texto.js`). `motor3d/cine/hacer.mjs` pone la voz al ritmo, el texto, el
 * cierre de la marca, la mezcla y el render. Sin música ni efectos si el usuario no los pide.
 */
export function seccionCine(c: Pick<Creacion, 'formato' | 'adjuntos'> & Partial<Pick<Creacion, 'duracion'>>, narracion: boolean, modelos: string[] = []): string {
  const dura = c.duracion && c.duracion > 0 ? Math.round(c.duracion) : 0
  const formato = c.formato === 'horizontal' ? '16:9' : '9:16'
  const fotos = c.adjuntos.filter((a) => a.tipo === 'imagen').length
  return `## Cómo se hace «Cine 3D» (tú programas la escena)
Aquí la escena 3D es tuya y libre: la programas a medida para este video en \`cine/escena.js\` (Three.js), con el
objeto, el lugar, los personajes, la cámara y lo que pasa en cada segundo, atado a lo que dice la voz. El kit
\`motor3d/cine/piezas.js\` trae lo que ya está afinado (luces de comercial, estudio, cuarto, exterior, materiales,
recorridos de cámara, el corte técnico, marcas): úsalo si te sirve, cámbialo o déjalo; no es una plantilla. Lo que no
haces tú: \`node motor3d/cine/hacer.mjs cine\` pone la voz al ritmo, el texto (el titular del gancho y la frase palabra por
palabra, con su caja y sus íconos), el cierre de la marca, la mezcla y el render. **Lee \`motor3d/cine/LEEME.md\` entero
antes de planear**; hay un ejemplo completo en \`motor3d/cine/ejemplo/\`. El video va en \`"formato": "${formato}"\`.

Sirve para cualquier tema y cualquier forma: un producto por dentro (la lavadora con su corte), cómo funciona algo, un
tutorial paso a paso, o una historia con personajes escena tras escena. Elige la forma que pide lo que el usuario contó.

### El guion
- **El gancho en la primera frase** (menos de diez palabras, algo que todos conocen y que contradiga lo que creen) y el
  titular (\`"titular"\` en cine.json, de dos a cinco palabras).
- Una idea por frase, frases cortas, palabras de todos los días; **cada frase se ve**: lo que dice la voz es lo que pasa
  en la escena en ese segundo. Cada dato, verdadero. Sin emojis. Si el usuario trajo su guion, es el suyo: no lo cambies.
${dura ? `- **El usuario pidió unos ${dura} s: unas ${Math.round(dura * 3.4)} palabras** (3,4 por segundo con la voz al ritmo del estilo).` : '- Dura lo que pide lo que hay que contar: unas 3,4 palabras por segundo (30 s ≈ 100 palabras).'}

### Los pasos
1. El guion en \`cine/guion.md\`. ${
    narracion
      ? `**La voz es la del usuario**: \`python kit/kit.py ritmo vistazo/narracion-01.wav --palabras vistazo/narracion-01.json\`
   y \`python kit/kit.py palabras voz/voz-ritmo-palabras.json --guion cine/guion.md --salida cine/palabras.json\`; en
   cine.json, \`"voz": { "archivo": "../voz/voz-ritmo.wav", "palabras": "palabras.json" }\`.`
      : `**La voz**: \`voz/narracion.txt\` (una frase por renglón) y \`python kit/kit.py voz voz/narracion.txt\`; en cine.json,
   \`"voz": { "frases": "../voz/narracion.txt" }\` (el motor las junta al ritmo del estilo y pone cada palabra en su segundo).`
  }
2. \`cine/subtitulos.txt\`: el guion, una frase por renglón, marcado: \`*negrita*\` en lo que carga sentido (de una a tres
   palabras), \`[caja]\` en la palabra que importa y \`{Icono}palabra\` (Phosphor, PascalCase) donde ayude. Sin marcas, el
   texto sale fino y gris.
3. \`cine/escena.js\`: \`export async function construir(E, D)\`. Arma el mundo y en \`E.alActualizar((t) => …)\` mueve la
   cámara y todo lo demás; **ata cada cosa a la voz con \`D.cuando('palabras que dice')\`** (el segundo en que la voz las
   dice), nunca con segundos a mano. Lo que importa de verdad:
   - **El objeto, detallado y reconocible** (geometría propia: tornos, extrusiones, cajas redondeadas, cientos de
     líneas; no tres primitivas). ${modelos.length ? `En \`modelos-3d/\` hay: ${modelos.join(', ')}; impórtalos si son ese objeto.` : ''}
   - **Planos de comercial**: cámara que se mueve siempre un poco, un plano distinto por idea, entra en el objeto si hay
     que ver por dentro (\`corte\`), profundidad de campo en lo que se mira.
   - **Personajes e historias**: si hay personajes, hazlos con su forma (cuerpo, cara, ojos que miran) y que actúen lo que
     dice la voz; escenas tras escenas = lugares distintos (cambia el lugar, la luz y el fondo con la historia).
   - **El texto lo pone Recorte arriba**: deja libre el tercio de arriba del cuadro (el titular y las frases van ahí); no
     dibujes subtítulos propios.
4. \`cine/cine.json\`: \`formato\`, \`voz\`, \`titular\`, \`luz\` (el color de la última palabra del titular), \`texto\` (\`tema\`:
   oscuro o claro según el fondo, o \`tramos\` si cambia), y solo si van: \`cierre\`, \`musica\`, \`sonidos\` (el LEEME).
${fotos ? `   El usuario trajo ${fotos} foto${fotos > 1 ? 's' : ''}: úsalas en la escena donde la voz las pida (abajo, cómo).\n` : ''}5. \`node motor3d/cine/hacer.mjs cine --revisa\` hasta que diga ✓.
6. \`node motor3d/cine/hacer.mjs cine --previa\` y **mira \`cine/previas/hoja.jpg\`**: que cada cuadro enseñe lo que se dice,
   que el texto no tape el objeto y que se entienda sin sonido. Corrige y repite, **dos vueltas como mucho**.
7. \`node motor3d/cine/hacer.mjs cine --salida salida/video.mp4\` (en primer plano). Entrega ese archivo. Dentro de
   Recorte lo arma su editor (dice «lo armó el editor de Recorte»): la escena entra como una toma y el titular, el texto,
   la voz, la música y el cierre van en sus pistas, para que el usuario los cambie a mano. Si Recorte no responde, el
   motor lo hace todo solo y lo dice. No uses \`--sin-editor\`.

### Sonido y lo que pide el usuario
- **Música: solo si el usuario la pidió o la trajo.** Sin pedido, el video va solo con la voz.
- **Efectos de sonido: ninguno**, salvo que el usuario los pida (de la biblioteca de grabaciones reales, \`kit.py sonidos\`).
- **El cierre de la marca** (si trajo su logo): \`"cierre": { "clip": "../entrada/logo.mp4", "dura": 3 }\` (o \`"imagen"\`),
  después de la voz, a pantalla completa y sin texto.
- Si pidió imágenes (suyas o generadas), cópialas dentro de \`cine/\` y úsalas en la escena como textura (un cuadro, una
  pantalla, una tarjeta en el mundo) con \`new THREE.TextureLoader().loadAsync('./foto.jpg')\`. Lo generado gasta créditos:
  solo lo que pidió.
`
}
