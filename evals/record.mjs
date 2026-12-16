import { mkdirSync, writeFileSync } from 'node:fs'
import { interpreter } from '../server/intent.ts'
import { prompts, digest } from './run.mjs'

// Explicitly invoked, synthetic inputs only. Never opens a calendar database.
const engine = interpreter(process.env)
if (engine.engine === 'Local rules') throw Error('Enable an interpreter first, or run npm run eval.')
if (engine.remoteAI && !process.argv.includes('--allow-cloud'))
  throw Error('Remote evaluations require --allow-cloud.')
const rows = []
for (const { id, text } of prompts) {
  const { intent } = await engine.interpret({ text, cloud: engine.remoteAI ? engine.engine : undefined })
  const model = engine.remoteAI
    ? process.env.DAYMARK_AI_MODEL
    : process.env.DAYMARK_OLLAMA_MODEL || engine.engine
  rows.push(JSON.stringify({ id, prompt: digest(text), model, intent }))
  console.log(id, intent?.action ?? 'fallback')
}
mkdirSync('test-results', { recursive: true })
const file = 'test-results/eval-' + Date.now() + '.jsonl'
writeFileSync(file, rows.join('\n') + '\n', { flag: 'wx' })
console.log('Score with npm run eval -- ' + file)
