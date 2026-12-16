import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs'

const read = (path) => readFileSync(path, 'utf8')
function icon(set, name) {
  const json = JSON.parse(read('node_modules/@iconify-json/' + set + '/icons.json'))
  const { body, width = json.width || 16, height = json.height || 16 } = json.icons[name]
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '">' +
    body +
    '</svg>'
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
}
const brands = {
  calendar: 'google-calendar-2020',
  gmail: 'google-gmail-2020',
  meet: 'google-meet-2020',
  zoom: 'zoom-icon',
  teams: 'microsoft-teams',
  notion: 'notion-icon',
  figma: 'figma',
  linear: 'linear-icon',
  slack: 'slack-icon',
}
const images = Object.fromEntries(Object.entries(brands).map(([k, v]) => [k, icon('logos', v)]))
images.outlook = icon('vscode-icons', 'file-type-outlook')
const { outputFiles } = await build({
  entryPoints: ['src/main.tsx'],
  bundle: true,
  format: 'iife',
  jsx: 'automatic',
  target: 'es2022',
  write: false,
  minify: true,
  legalComments: 'inline',
  define: { 'process.env.NODE_ENV': '"production"', BRAND_ASSETS: JSON.stringify(images) },
})
const font = readFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
).toString('base64')
const notices =
  read('LICENSE') +
  '\n' +
  [
    'react/LICENSE',
    'react-dom/LICENSE',
    'scheduler/LICENSE',
    'zod/LICENSE',
    '@fontsource-variable/inter/LICENSE',
    'lucide-react/LICENSE',
  ]
    .map((path) => read('node_modules/' + path))
    .join('\n')
const favicon = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" fill="#595bfa">' +
    Array.from(
      { length: 10 },
      (_, i) =>
        '<path transform="rotate(' +
        (i * 36 - 21) +
        ' 18 18)" d="M17 1.6 Q20 .8 22.9 2.45 L21.65 10.1 16.8 13.1Z"/>',
    ).join('') +
    '</svg>',
).toString('base64')
const page = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${favicon}">
<meta name="theme-color" content="#f7f8fb"><title>Daymark · Calendar</title>
<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900;font-display:swap}
${read('src/style.css')}
${read('src/interior.css')}</style></head>
<body><main id="root"></main><script src="/app.js"></script>
<!-- ${(notices + '\n' + read('NOTICES.md')).replaceAll('--', '–')} --></body></html>`
mkdirSync('dist', { recursive: true })
writeFileSync('dist/index.html', page)
writeFileSync('dist/app.js', outputFiles[0].contents)
if (process.platform === 'darwin') {
  rmSync('dist/daymark-intent', { force: true })
  const result = spawnSync(
    'swiftc',
    ['-parse-as-library', 'scripts/Intent.swift', '-o', 'dist/daymark-intent'],
    { timeout: 90000 },
  )
  if (result.status !== 0)
    console.log(
      'Apple Intelligence helper unavailable. Ollama and local scheduling rules remain available.',
    )
}
console.log('Built Daymark')
