import { z } from 'zod'
import { check } from '../problem.ts'
import { extractionSchema, instructions } from './protocol.ts'

const Provider = { OpenAI: 'openai', Anthropic: 'anthropic' } as const
const textBlock = z.object({ type: z.string(), text: z.string().optional() })
const response = z.object({
  status: z.literal('completed'),
  output: z.array(z.object({ type: z.string(), content: textBlock.array().optional() })),
})
const message = z.object({ stop_reason: z.literal('end_turn'), content: textBlock.array() })

export function remoteInterpreter(env: NodeJS.ProcessEnv, transport: typeof fetch) {
  if (!env.DAYMARK_AI_PROVIDER) return undefined
  const provider = z.enum(Provider).parse(env.DAYMARK_AI_PROVIDER)
  const openAI = provider === Provider.OpenAI
  const model = env.DAYMARK_AI_MODEL?.trim()
  const key = openAI ? env.OPENAI_API_KEY : env.ANTHROPIC_API_KEY
  check(key && model, 'Set the selected provider key and DAYMARK_AI_MODEL.')
  const endpoint = openAI
    ? 'https://api.openai.com/v1/responses'
    : 'https://api.anthropic.com/v1/messages'
  const headers: Record<string, string> = openAI
    ? { Authorization: 'Bearer ' + key }
    : { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
  async function generate(text: string) {
    const format = { type: 'json_schema', schema: extractionSchema }
    const payload = openAI
      ? {
          model,
          store: false,
          instructions,
          input: text,
          max_output_tokens: 2048,
          text: { format: { ...format, name: 'daymark_request', strict: true } },
        }
      : {
          model,
          system: instructions,
          messages: [{ role: 'user', content: text }],
          max_tokens: 1024,
          output_config: { format },
        }
    const r = await transport(endpoint, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    })
    check(r.ok, 'Model unavailable.', 503)
    const data: unknown = await r.json()
    const content = openAI
      ? response.parse(data).output.find((item) => item.type === 'message')?.content
      : message.parse(data).content
    const answer = content?.find((c) => c.type === (openAI ? 'output_text' : 'text'))?.text
    check(answer && answer.length <= 16000, 'No structured response.', 502)
    return answer
  }
  return { engine: openAI ? 'OpenAI' : 'Anthropic', generate }
}
