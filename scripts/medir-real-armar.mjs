// Arma scripts/medir-real.ts en out/medir/real.js.
import { build } from 'rolldown'
import { builtinModules } from 'node:module'

await build({
  input: 'scripts/medir-real.ts',
  platform: 'node',
  external: ['electron', ...builtinModules, ...builtinModules.map((m) => `node:${m}`)],
  output: { file: 'out/medir/real.js', format: 'cjs' }
})
