import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, request, event } from './helpers.mjs'
import { interpreter } from '../server/intent.ts'
import { extractionSchema } from '../server/ai/protocol.ts'
import { intentSchema } from '../shared/contracts.ts'

const text = 'I need some room for the pitch on Friday'
const output = {
  action: 'focus',
  title: 'pitch',
  calendar: '',
  day: 'friday',
  minutes: 0,
  time: '',
  endTime: '',
  relation: 'any',
  period: 'any',
}
const options = {
  DAYMARK_AI_MODEL: 'test-model',
  OPENAI_API_KEY: 'synthetic-openai',
  ANTHROPIC_API_KEY: 'synthetic-anthropic',
}

for (const cloud of ['OpenAI', 'Anthropic']) {
  const openAI = cloud === 'OpenAI'
  const env = { ...options, DAYMARK_AI_PROVIDER: cloud.toLowerCase() }
  test(
    cloud + ' requires current consent and receives only the typed prompt with a fixed schema',
    async (t) => {
      const calls = []
      let intent = output
      const transport = async (url, params) => {
        calls.push({ url, params })
        const encoded = JSON.stringify(intent)
        return Response.json(
          openAI
            ? {
                status: 'completed',
                output: [
                  { type: 'reasoning' },
                  { type: 'message', content: [{ type: 'output_text', text: encoded }] },
                ],
              }
            : { stop_reason: 'end_turn', content: [{ type: 'text', text: encoded }] },
        )
      }
      const f = await fixture(t, { env, transport })
      await f.edit(1, { events: [event({ title: 'Unshared personal detail' })] })
      const state = await f.state
      assert.ok(state.capabilities.remoteAI)
      assert.equal(state.capabilities.ai, cloud)
      assert.doesNotMatch(JSON.stringify(state), /synthetic-|test-model/)
      for (const provider of [undefined, openAI ? 'Anthropic' : 'OpenAI']) {
        assert.equal((await request(f.owner + '/api/intent', { text, cloud: provider })).status, 409)
      }
      assert.equal(calls.length, 0)
      const ask = async () => (await request(f.owner + '/api/intent', { text, cloud })).json()
      assert.deepEqual(await ask(), { intent: output })
      const [{ url, params }] = calls
      assert.equal(
        url,
        openAI ? 'https://api.openai.com/v1/responses' : 'https://api.anthropic.com/v1/messages',
      )
      assert.equal(params.redirect, 'error')
      assert.doesNotMatch(params.body, /synthetic-|Unshared personal detail|Alex Rivera|example.org/)
      const payload = JSON.parse(params.body)
      assert.equal(payload.model, 'test-model')
      assert.equal(payload.tools, undefined)
      if (openAI) {
        assert.equal(payload.store, false)
        assert.equal(payload.input, text)
        assert.equal(payload.text.format.strict, true)
        assert.deepEqual(payload.text.format.schema, extractionSchema)
      } else {
        assert.deepEqual(payload.messages, [{ role: 'user', content: text }])
        assert.deepEqual(payload.output_config.format.schema, extractionSchema)
      }
      for (const invalid of [
        { ...output, minutes: -1 },
        { ...output, action: 'publish' },
        { ...output, unexpected: 1 },
        { ...output, time: '27:30' },
      ]) {
        intent = invalid
        assert.deepEqual(await ask(), { intent: null })
      }
      assert.equal((await f.state).events.length, 1)
      assert.equal((await f.state).version, state.version)
    },
  )
  test(cloud + ' falls back after interruption and releases the inference slot', async () => {
    let attempts = 0
    const model = interpreter(env, async () => {
      attempts++
      if (attempts === 1) throw Error('offline')
      if (attempts === 2) return new Response(null, { status: 429 })
      return Response.json(
        openAI ? { status: 'incomplete', output: [] } : { stop_reason: 'max_tokens', content: [] },
      )
    })
    for (let i = 0; i < 3; i++)
      assert.deepEqual(await model.interpret({ text, cloud }), { intent: null })
    assert.equal(attempts, 3)
  })
}
test('configuration and extraction schema stay explicit', () => {
  assert.throws(() => interpreter({ DAYMARK_AI_PROVIDER: 'openai' }), /provider key/)
  assert.throws(() => interpreter({ DAYMARK_AI_PROVIDER: 'unrecognized' }))
  assert.deepEqual(
    Object.keys(extractionSchema.properties).sort(),
    Object.keys(intentSchema.shape).sort(),
  )
  assert.equal(extractionSchema.additionalProperties, false)
})
