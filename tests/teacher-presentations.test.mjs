import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'
import PptxGenJS from 'pptxgenjs'
import JSZip from 'jszip'
import { isPresentationDeck, isRecord, isTeacherPresentation, presentationTopics, presentationThemes } from '../supabase/functions/_shared/presentations.ts'

const source = await readFile(new URL('../supabase/functions/teacher-presentations/index.ts', import.meta.url), 'utf8')
const javascript = stripTypeScriptTypes(source.replace(/^import [^\r\n]+\r?\n/gm, ''))
const teacher = '11111111-1111-4111-8111-111111111111'
const jobId = '22222222-2222-4222-8222-222222222222'
const requestId = '33333333-3333-4333-8333-333333333333'
const deck = { title: 'ADN y herencia', slides: [
  { title: 'Qué es el ADN', bullets: ['Almacena información genética.', 'Se encuentra en las células.'] },
  { title: 'Repaso', bullets: ['Explica la función del ADN.'] },
] }
const generate = { action: 'generate', topicId: 'dna', requestId, language: 'es', slideCount: 2 }

function harness({ configured = true, approved = true, role = 'teacher', limit = false, failure = '', content = JSON.stringify(deck) } = {}) {
  let handler, job, sent
  let creates = 0
  const env = {
    WORKSPACE_ORIGIN: 'https://eduai.example.invalid', WORKSPACE_AI_APPROVED: 'true',
    WORKSPACE_AI_URL: 'https://workspace.example.invalid/chat/completions',
    WORKSPACE_AI_KEY: 'fake-workspace-key', WORKSPACE_AI_MODEL: 'workspace-only-model',
    PRESENTATIONS_AI_APPROVED: approved ? 'true' : undefined,
    PRESENTATIONS_AI_URL: 'https://private.example.invalid/chat/completions',
    PRESENTATIONS_AI_KEY: configured ? 'fake-private-key' : undefined, PRESENTATIONS_AI_MODEL: 'approved-test-model',
    SUPABASE_URL: 'https://supabase.example.invalid', SUPABASE_ANON_KEY: 'fake-anon', SUPABASE_SERVICE_ROLE_KEY: 'fake-service',
  }
  const createClient = () => ({
    auth: { getUser: async () => ({ data: { user: { id: teacher, email: 'never-send@example.invalid' } }, error: null }) },
    rpc: async (name, args) => {
      assert.equal(name, 'begin_teacher_presentation')
      assert.equal(args.p_user_id, teacher)
      if (limit) return { error: { code: '54000' }, data: null }
      if (job) return { error: null, data: [{ job_id: jobId, is_new: false }] }
      job = {
        id: jobId, user_id: teacher, topic_id: args.p_topic_id, language: args.p_language, slide_count: args.p_slide_count,
        status: 'pending', deck: null, theme: 'blue', version: 0, error_code: null, created_at: new Date().toISOString(), deleted_at: null,
      }
      return { error: null, data: [{ job_id: jobId, is_new: true }] }
    },
    from: table => {
      let changes, fields
      const filters = []
      const resolve = () => {
        if (table === 'profiles') return { data: { role }, error: null }
        if (!job || !filters.every(([key, value]) => job[key] === value)) return { data: null, error: null }
        if (changes) {
          if (failure === 'persistence' && changes.status === 'completed') return { data: null, error: { code: '42501' } }
          job = { ...job, ...changes }
        }
        return { data: fields ? Object.fromEntries(fields.split(',').map(key => [key, job[key]])) : { ...job }, error: null }
      }
      const builder = {
        select: value => { fields = value; return builder },
        eq: (key, value) => { filters.push([key, value]); return builder },
        is: (key, value) => { filters.push([key, value]); return builder },
        update: value => { changes = value; return builder },
        single: async () => resolve(), maybeSingle: async () => resolve(),
        then: (accept, reject) => Promise.resolve(resolve()).then(accept, reject),
      }
      return builder
    },
  })
  vm.runInNewContext(javascript, {
    createClient, isPresentationDeck, isRecord, presentationTopics, URL, Date, Response, AbortSignal,
    Deno: { env: { get: key => env[key] }, serve: callback => { handler = callback } },
    console: { error: () => {} },
    fetch: async (url, options) => {
      assert.equal(String(url), env.PRESENTATIONS_AI_URL)
      assert.equal(options.headers.Authorization, `Bearer ${env.PRESENTATIONS_AI_KEY}`)
      creates++; sent = JSON.parse(options.body)
      if (failure === 'network') throw new Error('network interruption')
      if (failure === 'auth') return Response.json({}, { status: 401 })
      return Response.json({ choices: [{ message: { content } }] })
    },
  })
  return {
    call: (body, origin = env.WORKSPACE_ORIGIN) => handler(new Request('https://supabase.example.invalid/functions/v1/teacher-presentations', {
      method: 'POST', headers: { Origin: origin, Authorization: 'Bearer fake-session' }, body: JSON.stringify(body),
    })),
    state: () => ({ job, creates, sent }),
    seed: value => { job = { deleted_at: null, ...value } },
  }
}

test('generation without a per-request checkbox still enforces institutional approval, teacher access, catalog and daily limit', async () => {
  const inactive = harness({ configured: false })
  assert.deepEqual(await (await inactive.call({ action: 'configuration' })).json(), { configured: false, dailyLimit: 4 })
  assert.equal((await inactive.call(generate)).status, 503)
  assert.equal(inactive.state().creates, 0)
  const unapproved = harness({ approved: false })
  assert.deepEqual(await (await unapproved.call({ action: 'configuration' })).json(), { configured: false, dailyLimit: 4 })
  assert.equal((await unapproved.call(generate)).status, 503)
  assert.equal(unapproved.state().creates, 0)
  const pupil = harness({ role: 'student' })
  assert.equal((await pupil.call(generate)).status, 403)
  assert.equal(pupil.state().creates, 0)
  for (const invalid of [{ ...generate, topicId: 'private student data' }, { ...generate, slideCount: 31 }, { ...generate, slideCount: 1.5 }]) {
    const instance = harness()
    assert.equal((await instance.call(invalid)).status, 400)
    assert.equal(instance.state().creates, 0)
  }
  const limited = harness({ limit: true })
  assert.equal((await limited.call(generate)).status, 429)
  assert.equal(limited.state().creates, 0)
  assert.equal((await harness().call(generate, 'https://other.example.invalid')).status, 403)
})

test('saves the exact slide count, sends only a general topic and never repeats the same request', async () => {
  const instance = harness({ content: '```json\n' + JSON.stringify(deck) + '\n```' })
  const response = await instance.call({ ...generate, prompt: 'never send school documents', userId: 'spoofed' })
  assert.equal(response.status, 200)
  const result = (await response.json()).job
  assert.ok(isTeacherPresentation(result))
  assert.equal(result.status, 'completed')
  assert.deepEqual(result.deck, deck)
  assert.equal(result.user_id, undefined)
  assert.equal((await instance.call(generate)).status, 200)
  assert.equal(instance.state().creates, 1)
  assert.equal(instance.state().sent.messages[1].content, 'DNA and genetic inheritance')
  const payload = JSON.stringify(instance.state().sent)
  assert.ok(!payload.includes(teacher) && !payload.includes('never-send') && !payload.includes('school documents'))
  assert.equal((await instance.call({ action: 'refresh', jobId })).status, 200)
  assert.equal(instance.state().creates, 1)
  assert.equal((await instance.call({ action: 'refresh', jobId: requestId })).status, 404)
})

test('invalid or interrupted generations stay failed, persist and do not fabricate slides', async () => {
  for (const settings of [{ failure: 'network' }, { failure: 'auth' }, { failure: 'persistence' }, { content: '{"title":"Incomplete","slides":[]}' }, { content: JSON.stringify({ ...deck, slides: deck.slides.slice(0, 1) }) },
    { content: JSON.stringify({ ...deck, slides: deck.slides.map(slide => ({ ...slide, image_path: `${teacher}/presentations/${jobId}.jpg` })) }) }]) {
    const instance = harness(settings)
    assert.equal((await instance.call(generate)).status, 502)
    assert.equal(instance.state().job.status, 'failed')
    assert.equal(instance.state().job.deck, null)
    const retry = await instance.call(generate)
    assert.equal((await retry.json()).job.status, 'failed')
    assert.equal(instance.state().creates, 1)
  }
  const instance = harness()
  instance.seed({
    id: jobId, user_id: teacher, topic_id: 'dna', language: 'es', slide_count: 2,
    status: 'pending', deck: null, theme: 'blue', version: 0, error_code: null,
    created_at: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
  })
  const result = await instance.call({ action: 'refresh', jobId })
  assert.equal((await result.json()).job.error_code, 'interrupted')
  assert.equal(instance.state().creates, 0)
})

test('deck validation covers count and content limits, not only JSON syntax', () => {
  assert.ok(isPresentationDeck(deck, 2))
  assert.ok(isPresentationDeck({ title: 'x'.repeat(100), slides: [
    { title: 'x'.repeat(80), bullets: ['x'.repeat(160), 'x'.repeat(160), 'x'.repeat(160)] },
  ] }, 1))
  assert.equal(isPresentationDeck(deck, 3), false)
  assert.ok(isPresentationDeck({ ...deck, slides: deck.slides.map(slide => ({ ...slide, image_path: `${teacher}/presentations/${jobId}.jpg` })) }, 2))
  for (const path of ['https://outside.invalid/image.jpg', '../private.jpg', `${teacher}/avatar.jpg`, `${teacher}/presentations/${jobId}.svg`]) {
    assert.equal(isPresentationDeck({ ...deck, slides: [{ title: 'Image', bullets: ['Content'], image_path: path }] }), false)
  }
  for (const bad of [
    { ...deck, title: ' '.repeat(3) }, { ...deck, title: 'x'.repeat(101) },
    { ...deck, slides: [{ title: 'x'.repeat(81), bullets: ['Valid'] }] },
    { ...deck, slides: [{ title: 'Valid', bullets: ['x'.repeat(161)] }] },
    { ...deck, slides: [{ title: 'Valid', bullets: [] }] },
    { ...deck, slides: [{ title: 'Valid', bullets: ['\n\t'] }] },
    { ...deck, slides: [{ title: 'Valid', bullets: ['1', '2', '3', '4'] }] },
    { ...deck, slides: Array(31).fill(deck.slides[0]) }, { ...deck, extra: 'unapproved content' },
  ]) assert.equal(isPresentationDeck(bad), false)
})

test('deleted presentation requests stay counted and cannot be regenerated or retrieved', async () => {
  const instance = harness()
  instance.seed({
    id: jobId, user_id: teacher, topic_id: 'dna', language: 'es', slide_count: 2,
    status: 'failed', deck: null, theme: 'blue', version: 1, error_code: null,
    created_at: new Date().toISOString(), deleted_at: new Date().toISOString(),
  })
  assert.equal((await instance.call({ action: 'refresh', jobId })).status, 404)
  assert.equal((await instance.call(generate)).status, 404)
  assert.equal(instance.state().creates, 0)
  assert.equal(instance.state().job.deck, null)
})

const exportSource = await readFile(new URL('../src/lib/presentationPowerPoint.ts', import.meta.url), 'utf8')
const exportContext = { PptxGenJS, isPresentationDeck, presentationThemes, exports: {} }
vm.runInNewContext(stripTypeScriptTypes(exportSource.replace(/^import [^\r\n]+\r?\n/gm, '').replace('export function', 'function')) +
  '\nexports.create = createPresentationPowerPoint', exportContext)

test('PowerPoint contains the requested editable slides, texts and chosen design', async () => {
  for (const [theme, count] of [['blue', 1], ['violet', 30], ...['ocean', 'sunset', 'rose', 'gold', 'midnight'].map(theme => [theme, 1])]) {
    const content = { title: 'Título editado', slides: Array.from({ length: count }, (_, index) => ({
      title: `Diapositiva ${index + 1}`, bullets: [`Contenido editable ${index + 1}`, 'ADN & genética'],
    })) }
    const pptx = exportContext.exports.create(content, theme)
    const zip = await JSZip.loadAsync(await pptx.write({ outputType: 'nodebuffer' }))
    const slideFiles = Object.keys(zip.files).filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path))
    assert.equal(slideFiles.length, count)
    const first = await zip.file('ppt/slides/slide1.xml').async('string')
    assert.match(first, /<a:t>Diapositiva 1<\/a:t>/)
    assert.match(first, /Contenido editable 1/)
    assert.match(first, /ADN &amp; genética/)
    assert.ok(first.includes(presentationThemes[theme].accent))
    assert.ok(!first.includes('<p:pic>'))
    const presentation = await zip.file('ppt/presentation.xml').async('string')
    assert.match(presentation, /cx="12192000" cy="6858000"/)
  }
  assert.throws(() => exportContext.exports.create({ ...deck, slides: [] }, 'blue'), /invalid_presentation/)
})

test('illustrated PowerPoint embeds images without rasterizing slide text', async () => {
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII='
  const pptx = exportContext.exports.create(deck, 'forest', [image, image])
  const zip = await JSZip.loadAsync(await pptx.write({ outputType: 'nodebuffer' }))
  for (const number of [1, 2]) {
    const xml = await zip.file(`ppt/slides/slide${number}.xml`).async('string')
    assert.match(xml, /<p:pic>/)
    assert.ok(xml.includes(deck.slides[number - 1].title))
    assert.match(await zip.file(`ppt/slides/_rels/slide${number}.xml.rels`).async('string'), /relationships\/image/)
  }
})
