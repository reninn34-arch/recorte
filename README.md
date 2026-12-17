<h1 align="center">Obsicut</h1>

<p align="center"><b>El editor de video que maneja tu agente de IA.</b><br>
Edita hablando, crea videos desde cero y aprende cómo te gusta editar.</p>

<p align="center">
  <a href="https://github.com/reninn34-arch/recorte/releases/latest/download/Obsicut-Setup.exe"><img alt="Descargar para Windows (última versión)" src="https://img.shields.io/github/v/release/reninn34-arch/recorte?style=for-the-badge&amp;display_name=tag&amp;label=Descargar%20para%20Windows&amp;logo=windows&amp;logoColor=111511&amp;labelColor=c9fa14&amp;color=1a1a1e"></a>
  <a href="https://github.com/reninn34-arch/recorte/releases/latest/download/Obsicut-Mac-arm64.dmg"><img alt="Descargar para Mac con chip Apple (última versión)" src="https://img.shields.io/github/v/release/reninn34-arch/recorte?style=for-the-badge&amp;display_name=tag&amp;label=Descargar%20para%20Mac%20%C2%B7%20chip%20Apple&amp;logo=apple&amp;logoColor=111511&amp;labelColor=c9fa14&amp;color=1a1a1e"></a>
  <a href="https://github.com/reninn34-arch/recorte/releases/latest/download/Obsicut-Mac-x64.dmg"><img alt="Descargar para Mac con Intel (última versión)" src="https://img.shields.io/github/v/release/reninn34-arch/recorte?style=for-the-badge&amp;display_name=tag&amp;label=Mac%20%C2%B7%20Intel&amp;logo=apple&amp;logoColor=c9fa14&amp;labelColor=1a1a1e&amp;color=3a3a42"></a>
</p>

<p align="center">
  <a href="https://github.com/reninn34-arch/recorte/releases/latest"><img alt="Versión" src="https://img.shields.io/github/v/release/reninn34-arch/recorte?label=versi%C3%B3n&color=c9fa14&labelColor=1a1a1e"></a>
  <img alt="Windows 10 y 11" src="https://img.shields.io/badge/Windows-10%20%C2%B7%2011-1a1a1e?logo=windows&logoColor=c9fa14">
  <img alt="macOS" src="https://img.shields.io/badge/macOS-chip%20Apple%20%C2%B7%20Intel-1a1a1e?logo=apple&logoColor=c9fa14">
  <a href="LICENSE"><img alt="Licencia" src="https://img.shields.io/badge/licencia-propietaria-1a1a1e?labelColor=1a1a1e&color=3a3a42"></a>
</p>

<p align="center">
  <a href="https://github.com/reninn34-arch/recorte/releases/latest"><b>Descargar</b></a> ·
  <a href="https://github.com/reninn34-arch/recorte/releases">Todas las versiones</a> ·
  <a href="LICENSE">Licencia</a>
</p>

---

## Qué hace

| | |
|---|---|
| **Edita hablando** | Le pides al agente «quita las pausas», «pon un título al inicio» o «hazme una versión de 30 s», y lo hace en la timeline. Ctrl+Z revierte el último cambio de la línea de tiempo. |
| **Te propone** | Después de cada cambio te ofrece los siguientes pasos como botones. Eliges con un clic. |
| **Aprende tu criterio** | Se queda con lo que te gusta, lo que deshaces y lo que corriges, y lo aplica en los siguientes videos. Lo ves y lo borras en Ajustes → Tu criterio. |
| **Tú mandas** | Puedes detener al agente, editar un mensaje o volver atrás. Las solicitudes ya enviadas pueden consumir cuota. |
| **Timeline de verdad** | Varios clips, imágenes y videos por proyecto; textos, música con ducking, zoom y color; exporta a MP4 en la carpeta que elijas. |
| **Crear con IA** | Del pedido al guion, la voz (Gemini, tu voz grabada o un audio tuyo), imágenes y clips de Google Flow, y el video terminado. |
| **Tus agentes** | Claude Code, Kimi, Gemini, Codex, OpenCode o Antigravity, con tu propia suscripción. Eliges el agente y el modelo para cada paso. |
| **En tu equipo** | Transcripción, render y proyectos se quedan en tu computadora. |

La edición conserva los componentes que entrega el agente. Un MP4 con una única mezcla requiere los originales para editar voz, música y efectos por separado. Consulta [cómo conservar las pistas y medir el tiempo de edición](docs/EDICION-Y-RENDIMIENTO.md).

## Instalar

### Windows

1. [Descarga **Obsicut-Setup.exe**](https://github.com/reninn34-arch/recorte/releases/latest/download/Obsicut-Setup.exe) y ábrelo.
2. Si Windows dice «Windows protegió tu PC», da clic en **Más información** y luego en
   **Ejecutar de todas formas** (el instalador todavía no está firmado).
3. Al abrir Obsicut, conecta tu agente. En **Ajustes → Herramientas de video**, el botón
   **Instalar todo lo que falta** baja FFmpeg, Python con sus paquetes, Node.js y HyperFrames
   a la carpeta de Obsicut, sin instalar nada en Windows.

### Mac

1. Descarga el de tu Mac: [**chip Apple** (M1, M2, M3…)](https://github.com/reninn34-arch/recorte/releases/latest/download/Obsicut-Mac-arm64.dmg) o [**Intel**](https://github.com/reninn34-arch/recorte/releases/latest/download/Obsicut-Mac-x64.dmg).
   ¿No sabes cuál? Menú Apple (la manzana, arriba a la izquierda) → **Acerca de esta Mac**: si dice «Chip Apple M…», es el primero.
2. Abre el .dmg y arrastra **Obsicut** a **Aplicaciones**.
3. La primera vez, macOS dice que no puede comprobar la app (todavía no está firmada por Apple).
   Ve a **Ajustes del Sistema → Privacidad y seguridad**, baja hasta el aviso de Obsicut y da clic
   en **Abrir igualmente**. Solo se pide una vez.
4. Igual que en Windows: conecta tu agente y en **Ajustes → Herramientas de video** pulsa
   **Instalar todo lo que falta**.

En Mac, Obsicut avisa cuando hay una versión nueva, pero se baja a mano (botón **Descargar**) y se
reemplaza en Aplicaciones: sin la firma de Apple no puede actualizarse solo.

### Actualizaciones

Obsicut busca versiones nuevas solo, al abrirse y cada cuatro horas. Cuando hay una, la
baja en segundo plano y te avisa: **Reiniciar y actualizar**. Si lo dejas para luego, se
instala al cerrar la app. También puedes buscar a mano en **Ajustes → Versión**.

## Para desarrollo

```bash
npm install
npm run dev
```

```bash
npm run typecheck   # tipos del proceso principal y de la interfaz
npm run build       # compilación de producción
npm run prueba:e2e  # importa, transcribe, edita, renderiza y captura la app real
```

Publicar una versión: `npm version patch` y `git push --follow-tags`. El workflow
[`release.yml`](.github/workflows/release.yml) compila el instalador y lo publica en
Releases; las apps instaladas se actualizan solas. Más detalle en
[docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Licencia

Copyright © 2026 reninn34-arch. **Todos los derechos reservados.** El código se puede ver
aquí, pero no copiar, modificar, redistribuir ni usar comercialmente sin permiso escrito.
Ver [LICENSE](LICENSE).
