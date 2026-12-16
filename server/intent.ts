import { instructions, extractionSchema } from './ai/protocol.ts'
import { remoteInterpreter } from './ai/remote.ts'
import { intentSchema as schema, intentInput } from '../shared/contracts.ts'
import { execFile, spawnSync } from 'node:child_process'
import { z } from 'zod'
import { check } from './problem.ts'

const path = './dist/daymark-intent'
export function interpreter(env: NodeJS.ProcessEnv, transport = fetch) {
  const remote = remoteInterpreter(env, transport)
  const model = env.DAYMARK_OLLAMA_MODEL
  const apple =
    !model &&
    !remote &&
    process.platform === 'darwin' &&
    spawnSync(path, ['--check'], { timeout: 5000 }).status === 0
  const engine = remote?.engine ?? (model ? 'Ollama' : apple ? 'Apple Intelligence' : 'Local rules')
  async function generate(text: string) {
    if (remote) return remote.generate(text)
    if (model) {
      const r = await transport('http://127.0.0.1:11434/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({
          model,
          stream: false,
          format: extractionSchema,
          options: { temperature: 0 },
          messages: [
            {
              role: 'system',
              content: instructions,
            },
            { role: 'user', content: text },
          ],
        }),
      })
      check(r.ok, 'Model unavailable.', 503)
      return z.object({ message: z.object({ content: z.string().max(16000) }) }).parse(await r.json())
        .message.content
    }
    return new Promise<string>((resolve, reject) => {
      const child = execFile(path, { timeout: 45000, maxBuffer: 16000 }, (error, result) =>
        error ? reject(error) : resolve(result),
      )
      child.stdin?.on('error', reject)
      child.stdin?.end(text.replace(/\s+/g, ' ') + '\n')
    })
  }
  let active = false
  async function interpret(input: unknown) {
    const { text, cloud } = intentInput.parse(input)
    if (remote)
      check(cloud === remote.engine, 'Choose the current provider before sending a request.', 409)
    if (!model && !apple && !remote) return { intent: null }
    check(!active, 'Another request is running.', 429)
    active = true
    try {
      const intent = schema.parse(JSON.parse(await generate(text)))

      return { intent }
    } catch {
      return { intent: null }
    } finally {
      active = false
    }
  }
  return { engine, interpret, remoteAI: !!remote }
}
