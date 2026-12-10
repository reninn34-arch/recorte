import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    // index: la API de la app; motor: la ventana oculta del motor (principal/motor.ts).
    build: { rollupOptions: { input: { index: resolve('src/preload/index.ts'), motor: resolve('src/preload/motor.ts'), rapida: resolve('src/preload/rapida.ts') } } },
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  renderer: {
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react()],
    // index: la app; textos: la página donde el motor pinta los rótulos (src/main/motor/textosMotor.ts).
    build: { rollupOptions: { input: { index: resolve('src/renderer/index.html'), textos: resolve('src/renderer/textos.html') } } }
  }
})
