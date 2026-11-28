import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'
import { isPlusAiDownload, isPlusAiJob, isRecord, plusAiProviderId, plusAiTopics } from '../supabase/functions/_shared/plusai.ts'

const source = await readFile(new URL('../supabase/functions/plusai-presentations/index.ts', import.meta.url), 'utf8')
const javascript = stripTypeScriptTypes(source.replace(/^import [^\r\n]+\r?\n/gm, ''))
const teacher = '11111111-1111-4111-8111-111111111111'
const jobId = '22222222-2222-4222-8222-222222222222'
const requestId = '33333333-3333-4333-8333-333333333333'
const download = 'https://media.plusdocs.com/presentation/test.pptx'

function harness({ configured = true, role = 'teacher', limit = false, failure = '', providerStatus = 'GENERATED', fileUrl = download } = {}) {
  let handler
  let job
  let providerCreates = 0
  let sent
  let persistenceRejected = false
  const env = {
    PLUSAI_ORIGIN: 'https://eduai.example.invalid', PLUSAI_APPROVED: 'true',
    PLUSAI_API_KEY: configured ? 'fake-plus-key' : undefined,
    SUPABASE_URL: 'https://supabase.example.invalid', SUPABASE_ANON_KEY: 'fake-anon', SUPABASE_SERVICE_ROLE_KEY: 'fake-service',
  }
  const createClient = () => ({
    auth: { getUser: async () => ({ data: { user: { id: teacher, email: 'not-sent@example.invalid' } }, error: null }) },
    rpc: async (_name, args) => {
      assert.equal(args.p_user_id, teacher)
      if (limit) return { data: null, error: { code: '54000' } }
      if (job) return { data: [{ job_id: jobId, is_new: false }], error: null }
      job = {
        id: jobId, user_id: teacher, topic_id: args.p_topic_id, language: args.p_language, slide_count: args.p_slide_count,
        provider_id: null, status: 'starting', slides: null, download_url: null, error_code: null, created_at: new Date().toISOString(),
      }
      return { data: [{ job_id: jobId, is_new: true }], error: null }
    },
    from: table => {
      let changes
      const filters = []
      const resolve = () => {
        if (table === 'profiles') return { data: { role }, error: null }
        const match = job && filters.every(([field, value]) => job[field] === value)
        if (changes && match) {
          if (failure === 'persistence' && changes.provider_id) {
            persistenceRejected = true
            return { data: null, error: { code: '42501' } }
          }
          job = { ...job, ...changes }
        }
        return { data: match ? { ...job } : null, error: null }
      }
      const builder = {
        select: () => builder,
        eq: (field, value) => { filters.push([field, value]); return builder },
        update: data => { changes = data; return builder },
        single: async () => resolve(),
        maybeSingle: async () => resolve(),
        then: (accept, reject) => Promise.resolve(resolve()).then(accept, reject),
      }
      return builder
    },
  })
  vm.runInNewContext(javascript, {
    createClient, isPlusAiDownload, isRecord, plusAiProviderId, plusAiTopics,
    Deno: { env: { get: key => env[key] }, serve: callback => { handler = callback } },
    Response, URL, AbortSignal, Date, console: { error: () => {} },
    fetch: async (url, options) => {
      assert.ok(String(url).startsWith('https://api.plusdocs.com/r/v0/presentation'))
      if (options.method === 'POST') {
        providerCreates++
        sent = JSON.parse(options.body)
        if (failure === 'network') throw new Error('test network interruption')
        return Response.json({ pollingUrl: 'https://api.plusdocs.com/r/v0/presentation/provider-1', status: 'PROCESSING' })
      }
      return Response.json({ id: 'provider-1', status: providerStatus, slides: ['Introduction', 'Summary'], url: fileUrl })
    },
  })
  return {
    call: (body, origin = env.PLUSAI_ORIGIN) => handler(new Request('https://supabase.example.invalid/functions/v1/plusai-presentations', {
      method: 'POST', headers: { Origin: origin, Authorization: 'Bearer fake-session' }, body: JSON.stringify(body),
    })),
    state: () => ({ job, providerCreates, sent, persistenceRejected }),
    seed: value => { job = value },
  }
}
const generate = { action: 'generate', topicId: 'cells', requestId, language: 'es', slideCount: 10, consent: true }

test('solo docentes autorizados; valida temas y límites antes de enviar', async () => {
  const inactive = harness({ configured: false })
  assert.equal((await inactive.call(generate)).status, 503)
  assert.equal(inactive.state().providerCreates, 0)
  const pupil = harness({ role: 'student' })
  assert.equal((await pupil.call(generate)).status, 403)
  assert.equal(pupil.state().providerCreates, 0)
  for (const body of [{ ...generate, topicId: 'Alumno con datos privados' }, { ...generate, slideCount: 31 }, { ...generate, consent: false }]) {
    const instance = harness()
    assert.equal((await instance.call(body)).status, 400)
    assert.equal(instance.state().providerCreates, 0)
  }
  const limited = harness({ limit: true })
  assert.equal((await limited.call(generate)).status, 429)
  assert.equal(limited.state().providerCreates, 0)
  assert.equal((await harness().call(generate, 'https://other.example.invalid')).status, 403)
})

test('crea una vez, persiste y devuelve el archivo solo cuando está terminado', async () => {
  const instance = harness()
  const first = await instance.call({ ...generate, userId: 'spoofed', prompt: 'never send this extra text' })
  assert.equal(first.status, 200)
  assert.equal((await first.json()).job.status, 'processing')
  assert.equal((await instance.call(generate)).status, 200)
  assert.equal(instance.state().providerCreates, 1)
  assert.equal(instance.state().sent.generationMode, 'SLIDES')
  const payload = JSON.stringify(instance.state().sent)
  assert.ok(!payload.includes(teacher) && !payload.includes('not-sent') && !payload.includes('extra text'))
  const completed = await instance.call({ action: 'refresh', jobId })
  const body = await completed.json()
  assert.equal(body.job.status, 'generated')
  assert.equal(body.job.download_url, download)
  assert.equal(body.job.provider_id, undefined)
  assert.equal(body.job.user_id, undefined)
  assert.ok(isPlusAiJob(body.job))
})

test('no acepta enlaces ajenos ni resultados incompletos como éxito', async () => {
  const unsafe = harness({ fileUrl: 'https://evil.example.invalid/test.pptx' })
  await unsafe.call(generate)
  const rejected = await unsafe.call({ action: 'refresh', jobId })
  assert.equal(rejected.status, 502)
  assert.equal(unsafe.state().job.download_url, null)
  const incomplete = harness({ fileUrl: null, providerStatus: 'COMPLETED' })
  await incomplete.call(generate)
  const response = await incomplete.call({ action: 'refresh', jobId })
  assert.equal((await response.json()).job.status, 'processing')
  assert.equal(incomplete.state().job.download_url, null)
  const foreign = await incomplete.call({ action: 'refresh', jobId: requestId })
  assert.equal(foreign.status, 404)
})

test('interrupciones y fallos de guardado no reenvían solicitudes ni fingen éxito', async () => {
  for (const failure of ['network', 'persistence']) {
    const instance = harness({ failure })
    assert.ok((await instance.call(generate)).status >= 500)
    assert.equal(instance.state().job.status, 'unknown')
    await instance.call(generate)
    assert.equal(instance.state().providerCreates, 1)
  }
})

test('identificadores y archivos solo se aceptan de destinos oficiales', () => {
  assert.equal(plusAiProviderId({ pollingUrl: 'https://api.plusdocs.com/r/v0/presentation/test-1' }), 'test-1')
  assert.equal(plusAiProviderId({ pollingUrl: 'https://evil.example.invalid/r/v0/presentation/test-1' }), null)
  assert.equal(plusAiProviderId({ pollingUrl: 'https://api.plusdocs.com/r/v0/presentation/test-1?token=secret' }), null)
  assert.equal(isPlusAiDownload('javascript:alert(1)'), false)
  assert.equal(isPlusAiDownload('https://media.plusdocs.com/not-a-deck.html'), false)
})
