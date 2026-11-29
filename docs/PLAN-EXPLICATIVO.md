# La tarjeta Explicativo 3D, como el explicativo de Sloth (en HyperFrames)

Pedido del 2026-11-28: que la tarjeta Explicativo 3D de Recorte haga lo mismo que el explicativo de Sloth
(`C:\Users\Alex\Desktop\sloth\skills\video-explicativo`), rehecho en HyperFrames (Recorte no usa Remotion: no se
agregan dependencias ni licencias). El creador de Sloth permite traer cosas adaptadas a Recorte.

## Qué tiene el de Sloth (≈3400 líneas de la plantilla + ≈2600 de scripts)

| Parte | Dónde está en Sloth | Qué hace |
|---|---|---|
| Director | `src/director/guion.ts` (635) | De `momentos.json` saca cuándo pasa cada cosa (en su palabra), dónde vive cada cosa en el mundo (una fila: cada cosa nueva a la derecha de la anterior), las tomas de cámara, los capítulos, las poses y los sonidos. Lo dicho se queda atrás, gris. Al cierre la cámara se aleja y se ve la fila entera. |
| Dibujo | `src/director/Escena.tsx` (444) | Cosas 3D (modelo o ícono extruido) que entran con resorte, tarjetas 2D clavadas sobre ellas, sonidos. |
| Mundo | `src/mundo/*` (≈400) | Un solo lienzo 3D, estudio con piso de cuadrícula y niebla del color del fondo, cámara por planos con desenfoque al moverse rápido, capítulos oscuro/claro que repintan el mismo mundo. |
| Tarjetas | `src/piezas/tarjetas.tsx`, `ui.tsx`, `diagrama.tsx`, `reddit.tsx` (≈880) | cifra (que corre), prueba (logo y frase subrayada), imagen (foto con pie y fuente), botón (con «no» que parpadea), versus, íconos, logos, post. |
| Texto | `src/piezas/Subtitulos.tsx` (153) | **Ya está en Recorte**: pieza `subtitulos-explicativo`. |
| Titular y contador | `src/director/Titular.tsx`, `Contador.tsx` | El gancho enorme en el primer segundo; un número vivo bajo el texto. |
| Personaje | `src/piezas/Personaje.tsx` + `personaje/` | Un sticker recortado con poses (normal, ladea, susto, lentes…) y boca que sigue la voz. El perro es el personaje de su canal: en Recorte va el del usuario. |
| Tubería | `scripts/hacer.py` (722) y demás | `--revisa` (todo lo que falla de una vez), voz (grabada o AI Studio), alineación de palabras, render, medida, portada. |
| Guía | `SKILL.md`, `CINE.md`, `REFERENCIAS.md` | Cómo escribir el guion (gancho, remates, en cadena) y dirigir los momentos. |

## Fases

1. ✅ **Mundo y director base** (2026-11-28, en `python/motor3d/explicativo/`, prueba `npm run prueba:explicativo`). Composición HyperFrames con three.js: el estudio (piso con cuadrícula, niebla, luz),
   la fila de cosas, la cámara por planos y los capítulos oscuro/claro. `momentos.json` con `palabra`, `cosa` (íconos
   3D extruidos de Lucide y modelos de `modelos-3d/`), `gris`, `tema`, `camara`. El texto con la pieza ya hecha.
   Comando `hacer.mjs` con `--revisa`, `--previa` y el video (como el director de Plastilina).
2. ✅ **Tarjetas 2D** (2026-11-28, `python/motor3d/explicativo/tarjetas.js`) clavadas sobre las cosas: cifra, prueba, imagen, botón, versus, íconos, post.
3. ✅ **Titular y contador** (2026-11-28).
4. ✅ **Personaje sticker** (2026-11-28) con poses y boca que sigue la voz, con las imágenes del personaje del usuario (Recorte ya
   recorta personas y genera poses con Flow).
5. ✅ **La tarjeta Explicativo 3D usa todo esto** (2026-11-28, `src/main/explicativo.ts`): su guía pasa a ser como el `SKILL.md` de Sloth (adaptado a Recorte:
   voz del usuario o de Gemini, sus herramientas), y el manual del agente manda escribir `momentos.json`.
6. **Prueba lado a lado** con Sloth: el mismo tema en las dos, con Kimi.

Cada fase deja algo que funciona y se prueba (como `npm run prueba:director`).
