import { build } from 'esbuild'
import { globSync } from 'node:fs'
import { isBuiltin } from 'node:module'

const { metafile } = await build({
  entryPoints: globSync(['src/**/*.{ts,tsx}', 'server/**/*.ts', 'shared/**/*.ts']),
  bundle: true,
  packages: 'external',
  platform: 'node',
  format: 'esm',
  write: false,
  outdir: 'dist',
  metafile: true,
})
for (const [file, info] of Object.entries(metafile.inputs)) {
  const layer = file.split('/')[0]
  for (const { path, external } of info.imports) {
    if (external) {
      if (isBuiltin(path) && layer !== 'server') throw Error(file + ' cannot import ' + path)
      if ((path === 'node:sqlite' || path === 'sqlite') && !file.startsWith('server/storage/'))
        throw Error(file + ' must use a storage interface')
      if (layer === 'shared' && path !== 'zod')
        throw Error(file + ' must stay independent of the runtime')
      continue
    }
    const target = path.split('/')[0]
    if (target !== layer && target !== 'shared') throw Error(file + ' cannot import ' + path)
  }
}
console.log('Verified runtime boundaries across ' + Object.keys(metafile.inputs).length + ' modules')
