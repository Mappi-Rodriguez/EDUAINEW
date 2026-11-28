import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'

const source = await readFile(new URL('../supabase/functions/workspace-kora/index.ts', import.meta.url), 'utf8')
const javascript = stripTypeScriptTypes(source.replace(/^import [^\r\n]+\r?\n/, ''))
const contentId = '22222222-2222-4222-8222-222222222222'
const studentId = '11111111-1111-4111-8111-111111111111'

function harness({ approved = true, denied = false, modelFailure = false, persistenceFailure = false } = {}) {
  let handler
  let sent
  let reserved
  let failed = false
  let completed = false
  const env = {
    WORKSPACE_ORIGIN: 'https://eduai.example.invalid',
    WORKSPACE_AI_URL: 'https://private-model.example.invalid/v1/chat/completions',
    WORKSPACE_AI_KEY: 'fake-private-key',
    WORKSPACE_AI_MODEL: 'test-model',
    WORKSPACE_AI_APPROVED: String(approved),
    SUPABASE_URL: 'https://supabase.example.invalid',
    SUPABASE_ANON_KEY: 'fake-anon',
    SUPABASE_SERVICE_ROLE_KEY: 'fake-service',
  }
  const createClient = () => ({
    auth: { getUser: async () => ({ data: { user: { id: studentId, email: 'never-send@example.invalid' } }, error: null }) },
    rpc: async (name, args) => {
      if (name === 'begin_workspace_kora') {
        reserved = args
        return denied ? { error: { code: '54000', message: 'Límite alcanzado' }, data: null } : { error: null, data: 'query-id' }
      }
      completed = true
      return { error: persistenceFailure ? { code: '42501' } : null }
    },
    from: (table) => {
      const builder = {
        select: () => builder, eq: () => builder, order: () => builder,
        single: async () => ({ data: { title: 'Prueba', instructions: '<p>Comprende el tema</p>', workspace_ai_context: '¿Qué es una célula?' }, error: null }),
        limit: async () => ({ data: [{ question: '¿Cómo empiezo?', answer: 'Piensa en las partes.' }], error: null }),
        update: () => { assert.equal(table, 'workspace_kora_queries'); failed = true; return builder },
        then: (resolve) => Promise.resolve({ error: null }).then(resolve),
      }
      return builder
    },
  })
  vm.runInNewContext(javascript, {
    Deno: { env: { get: (key) => env[key] }, serve: (callback) => { handler = callback } },
    createClient, Response, URL, AbortSignal, console: { error: () => {} },
    fetch: async (_url, options) => {
      sent = JSON.parse(options.body)
      return modelFailure ? new Response('{}', { status: 503 })
        : Response.json({ choices: [{ message: { content: 'Comienza identificando las partes de una célula.' } }] })
    },
  })
  return {
    call: (body = { contentId, question: 'Dame una pista', language: 'es' }, origin = env.WORKSPACE_ORIGIN) =>
      handler(new Request('https://supabase.example.invalid/functions/v1/workspace-kora', {
        method: 'POST', headers: { Origin: origin, Authorization: 'Bearer fake-session' }, body: JSON.stringify(body),
      })),
    state: () => ({ sent, reserved, failed, completed }),
  }
}

test('requiere activación privada y aplica límites antes de llamar al modelo', async () => {
  const inactive = harness({ approved: false })
  assert.equal((await inactive.call()).status, 503)
  assert.equal(inactive.state().sent, undefined)
  const limited = harness({ denied: true })
  assert.equal((await limited.call()).status, 429)
  assert.equal(limited.state().sent, undefined)
  assert.equal((await harness().call({}, 'https://other.example.invalid')).status, 403)
  assert.equal((await harness().call({ contentId, question: 'x'.repeat(2001) })).status, 400)
})

test('usa la sesión verificada, mantiene el contexto y persiste antes de devolver la respuesta', async () => {
  const instance = harness()
  const response = await instance.call({ contentId, question: 'Dame una pista', studentId: 'spoofed-id' })
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.id, 'query-id')
  assert.ok(body.answer)
  const state = instance.state()
  assert.equal(state.reserved.p_student_id, studentId)
  assert.ok(state.completed)
  assert.match(state.sent.messages[0].content, /No resuelvas la ficha/)
  assert.match(state.sent.messages[0].content, /célula/)
  assert.equal(state.sent.messages.at(-1).content, 'Dame una pista')
  assert.ok(!JSON.stringify(state.sent).includes(studentId))
  assert.ok(!JSON.stringify(state.sent).includes('never-send@example.invalid'))
})

test('no devuelve éxito cuando falla el modelo o el guardado', async () => {
  for (const options of [{ modelFailure: true }, { persistenceFailure: true }]) {
    const instance = harness(options)
    const response = await instance.call()
    assert.equal(response.status, 502)
    assert.ok((await response.json()).error)
    assert.ok(instance.state().failed)
  }
})
