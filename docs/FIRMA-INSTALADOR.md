# Firmar el instalador (para que Windows y macOS no avisen de «editor desconocido»)

Hoy el instalador de Windows **no está firmado** y el de Mac lleva solo una firma «ad hoc» (`scripts/firmar-mac.cjs`).
Sin firma de verdad, Windows muestra «SmartScreen: Windows protegió tu PC» y macOS pide «Abrir igualmente» la primera vez.
La app funciona igual; la firma solo quita el aviso y da confianza a quien la instala. Necesita certificados que son de
quien publica la app (cuestan dinero y piden verificar identidad), así que **no se puede resolver solo con código**.

## Windows

1. **Qué comprar**: un certificado de firma de código. Dos caminos:
   - *Azure Trusted Signing* (el más barato y el que Microsoft recomienda hoy; ~10 USD al mes; hay que verificar la identidad).
   - Un certificado EV o OV de una autoridad (DigiCert, Sectigo, SSL.com…). El EV quita SmartScreen de inmediato; el OV lo quita
     poco a poco, según cuánta gente instale la app.
2. **Dónde ponerlo**: en GitHub → Settings → Secrets and variables → Actions del repositorio. Con un certificado `.pfx`:
   - `CSC_LINK`: el `.pfx` en base64 (`certutil -encode` o `base64 -w0 cert.pfx`).
   - `CSC_KEY_PASSWORD`: su contraseña.
3. **Qué cambiar** (cuando existan los secretos): en `.github/workflows/release.yml`, el paso
   `npx electron-builder --win --publish never` recibe esas dos variables (`env:` con `${{ secrets.CSC_LINK }}` y
   `${{ secrets.CSC_KEY_PASSWORD }}`). electron-builder firma solo si las encuentra. Con Azure Trusted Signing se usa
   `win.azureSignOptions` en `electron-builder.yml` (ver la documentación de electron-builder) en vez del `.pfx`.
4. **Comprobar**: bajar el instalador del release y ver en Propiedades → Firmas digitales el nombre del editor.

## macOS

1. **Qué hace falta**: una cuenta de Apple Developer (99 USD al año) y un certificado «Developer ID Application».
2. **Secretos en GitHub**: `CSC_LINK` y `CSC_KEY_PASSWORD` (el `.p12` del certificado) y, para la notarización,
   `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` y `APPLE_TEAM_ID`.
3. **Qué cambiar**: en `electron-builder.yml`, `mac.notarize: true` y quitar el `afterPack` de `firmar-mac.cjs` (la firma ad hoc
   se pisaría con la de verdad); en `.github/workflows/mac.yml`, pasar los secretos al paso de electron-builder.
4. **Comprobar**: `spctl -a -vv Recorte.app` debe decir «accepted — Notarized Developer ID».

## Mientras tanto

Quien instala puede abrirlo sin problema: en Windows, «Más información → Ejecutar de todas formas»; en Mac, Ajustes del
Sistema → Privacidad y seguridad → «Abrir igualmente». Conviene decirlo en la página de descarga.

> No se tocaron los flujos de publicación: cambiarlos sin los certificados reales no se puede probar y podría romper la
> publicación de versiones.
