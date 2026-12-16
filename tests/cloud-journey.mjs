import assert from 'node:assert/strict'
import { fixture } from './helpers.mjs'

export async function cloudJourney(open, click, capture) {
  const calls = []
  const cloud = await fixture(null, {
    env: {
      DAYMARK_AI_PROVIDER: 'openai',
      DAYMARK_AI_MODEL: 'fixture',
      OPENAI_API_KEY: 'synthetic-only',
    },
    transport: async (url, params) => {
      assert.equal(url, 'https://api.openai.com/v1/responses')
      calls.push(JSON.parse(params.body).input)
      return new Response(null, { status: 503 })
    },
  })
  try {
    const p = await open(cloud.owner)
    const opt = p.getByRole('checkbox', { name: /Send my typed requests to OpenAI/ })
    assert.equal(await opt.isChecked(), false)
    const question = 'What meetings do I have tomorrow?'
    await p.getByLabel('Ask Daymark').fill(question)
    await click(p, 'Ask')
    await p.getByText('No events in that period.').waitFor()
    assert.equal(calls.length, 0)
    await opt.check()
    const text = 'Find an hour Friday next week'
    await p.getByLabel('Ask Daymark').fill(text)
    await click(p, 'Ask')
    await p.getByText(/Used local rules/).waitFor()
    await p.getByLabel('Refine plan').fill('Shorter')
    await click(p, 'Update plan')
    await p.getByText('Protect 45m', { exact: true }).waitFor()
    assert.deepEqual(calls, [text])
    assert.equal((await cloud.state).events.length, 0)
    await click(p, 'Discard plan')
    await capture(p, 'cloud')
    await p.reload()
    assert.equal(await opt.isChecked(), false)
    await p.close()
    console.log('Passed cloud consent, local fallback, refinement and reload')
  } finally {
    await cloud.stop()
  }
}
