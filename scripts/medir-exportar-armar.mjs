// Arma scripts/medir-exportar.ts en out/medir/index.js (junto a out/preload y out/renderer, que usa el motor).
import { build } from 'rolldown'
import { builtinModules } from 'node:module'

await build({
  input: 'scripts/medir-exportar.ts',
  platform: 'node',
  external: ['electron', ...builtinModules, ...builtinModules.map((m) => `node:${m}`)],
  output: { file: 'out/medir/index.js', format: 'cjs' }
})
