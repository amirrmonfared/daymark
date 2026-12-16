import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const commit = git('rev-parse', 'HEAD')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const dirty = !!git('status', '--porcelain', '--untracked-files=normal')
const name = 'daymark-' + version + '-' + commit.slice(0, 12) + (dirty ? '-dev' : '') + '.tar.gz'
const output = 'release'
const source = git('ls-files', '--', 'server', 'shared', 'evals')
  .split('\n')
  .filter((path) => /\.(ts|mjs|jsonl)$/.test(path))
const files = [
  ...source,
  'dist/index.html',
  'dist/app.js',
  'package.json',
  'package-lock.json',
  'LICENSE',
  'NOTICES.md',
  'SECURITY.md',
  '.env.example',
  'scripts/Intent.swift',
  'docs/connections.md',
  'docs/assistant.md',
  'docs/evaluations.md',
  'docs/hosting.md',
  'docs/delivery.md',
].sort()
for (const path of files) if (!lstatSync(path).isFile()) throw Error('Expected regular file ' + path)
mkdirSync(output, { recursive: true })
for (const file of readdirSync(output)) {
  if (/^daymark-[\d.]+-[0-9a-f]{12}(-dev)?\.tar\.gz$/.test(file)) unlinkSync(join(output, file))
}
execFileSync('tar', ['-czf', join(output, name), '--', ...files], {
  env: { ...process.env, COPYFILE_DISABLE: '1' },
})
const sbom = execFileSync('npm', ['sbom', '--omit=dev', '--sbom-format=cyclonedx'])
writeFileSync(join(output, 'sbom.json'), sbom)
const hash = (file) =>
  createHash('sha256')
    .update(readFileSync(join(output, file)))
    .digest('hex')
const metadata = { name, version, commit, dirty, node: process.version, sha256: hash(name) }
writeFileSync(join(output, 'build.json'), JSON.stringify(metadata, null, 2) + '\n')
writeFileSync(
  join(output, 'SHA256SUMS'),
  [name, 'sbom.json', 'build.json'].map((file) => hash(file) + '  ' + file + '\n').join(''),
)
console.log('Packaged ' + name)
