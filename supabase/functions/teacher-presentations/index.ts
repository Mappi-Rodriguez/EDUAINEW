import { createClient } from 'npm:@supabase/supabase-js@2'
import { isPresentationDeck, isRecord, presentationTopics, type TeacherPresentation } from '../_shared/presentations.ts'

const origin = Deno.env.get('PRESENTATIONS_ORIGIN') || Deno.env.get('WORKSPACE_ORIGIN') || ''
const cors = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store', 'Vary': 'Origin',
}
const json = (status: number, body: object) => Response.json(body, { status, headers: cors })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fields = 'id,topic_id,language,slide_count,status,deck,theme,version,error_code,created_at'

Deno.serve(async request => {
  if (!origin || request.headers.get('origin') !== origin) return json(403, { code: 'origin_denied' })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (request.method !== 'POST') return json(405, { code: 'method_denied' })
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) return json(401, { code: 'session_required' })
  try {
    const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: session, error: sessionError } = await auth.auth.getUser(authorization.slice(7))
    if (sessionError || !session.user) return json(401, { code: 'session_required' })
    const userId = session.user.id
    const { data: profile, error: profileError } = await auth.from('profiles').select('role').eq('id', userId).single()
    if (profileError) return json(503, { code: 'profile_unavailable' })
    if (profile?.role !== 'teacher') return json(403, { code: 'teacher_only' })
    let body: unknown
    try {
      const raw = await request.text()
      if (raw.length > 2000) return json(413, { code: 'invalid_request' })
      body = JSON.parse(raw)
    } catch { return json(400, { code: 'invalid_request' }) }
    if (!isRecord(body)) return json(400, { code: 'invalid_request' })
    const endpoint = Deno.env.get('PRESENTATIONS_AI_URL')
    const key = Deno.env.get('PRESENTATIONS_AI_KEY')
    const model = Deno.env.get('PRESENTATIONS_AI_MODEL')
    let endpointUrl: URL | undefined
    if (endpoint && key && model && Deno.env.get('PRESENTATIONS_AI_APPROVED') === 'true') {
      try {
        const candidate = new URL(endpoint)
        if (candidate.protocol !== 'https:' || candidate.username || candidate.password || candidate.hash) throw new Error('invalid_endpoint')
        endpointUrl = candidate
      } catch { console.error('teacher-presentations: invalid private endpoint configuration') }
    }
    if (body.action === 'configuration') return json(200, { configured: Boolean(endpointUrl), dailyLimit: 4 })
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const load = (id: string) => admin.from('teacher_presentations').select(fields)
      .eq('id', id).eq('user_id', userId).is('deleted_at', null).maybeSingle<TeacherPresentation>()
    if (body.action === 'refresh' && typeof body.jobId === 'string' && uuid.test(body.jobId)) {
      const saved = await load(body.jobId)
      if (saved.error) return json(503, { code: 'storage_unavailable' })
      if (!saved.data) return json(404, { code: 'job_not_found' })
      if (saved.data.status === 'pending' && Date.now() - Date.parse(saved.data.created_at) > 5 * 60 * 1000) {
        const { error } = await admin.from('teacher_presentations').update({ status: 'failed', error_code: 'interrupted' })
          .eq('id', saved.data.id).eq('user_id', userId).eq('status', 'pending')
        if (error) return json(503, { code: 'storage_unavailable' })
        const updated = await load(saved.data.id)
        if (updated.error || !updated.data) return json(503, { code: 'storage_unavailable' })
        return json(200, { job: updated.data })
      }
      return json(200, { job: saved.data })
    }
    if (body.action !== 'generate') return json(400, { code: 'invalid_request' })
    if (!endpointUrl) return json(503, { code: 'setup_required' })
    const topic = presentationTopics.find(option => option.id === body.topicId)
    if (!topic || typeof body.requestId !== 'string' || !uuid.test(body.requestId)
      || (body.language !== 'es' && body.language !== 'en') || typeof body.slideCount !== 'number'
      || !Number.isInteger(body.slideCount) || body.slideCount < 1 || body.slideCount > 30) return json(400, { code: 'invalid_request' })
    const { data: reservation, error: reserveError } = await admin.rpc('begin_teacher_presentation', {
      p_user_id: userId, p_request_id: body.requestId, p_topic_id: topic.id,
      p_language: body.language, p_slide_count: body.slideCount,
    })
    if (reserveError) {
      console.error('teacher-presentations: reservation rejected', reserveError.code)
      const limited = reserveError.code === '54000' || reserveError.code === '55000'
      return json(limited ? 429 : 503, { code: reserveError.code === '54000' ? 'daily_limit'
        : reserveError.code === '55000' ? 'already_processing' : 'storage_unavailable' })
    }
    const row: unknown = reservation?.[0]
    if (!isRecord(row) || typeof row.job_id !== 'string' || typeof row.is_new !== 'boolean') return json(503, { code: 'storage_unavailable' })
    if (row.is_new) {
      let failureCode = 'interrupted'
      try {
        const response = await fetch(endpointUrl, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45000),
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model, max_tokens: 8000, temperature: 0.4,
            messages: [
              { role: 'system', content: `Create accurate educational slides in ${body.language === 'en' ? 'English' : 'Spanish'}.
Return ONLY a JSON object with this structure: {"title":"Presentation title","slides":[{"title":"Slide title","bullets":["Point 1","Point 2"]}]}.
Use exactly ${body.slideCount} slides. The presentation title must be 1-100 characters, each slide title 1-80 characters.
Each slide must contain 1-3 concise bullet points, each 1-160 characters. Use plain text, no HTML or markdown.
Include clear explanations, examples and a final review when the slide count allows. Do not include personal or school-specific data.
Do not claim to have read documents or invent sources. The only subject is the general educational topic provided.` },
              { role: 'user', content: topic.en },
            ],
          }),
        })
        if (!response.ok) {
          failureCode = response.status === 401 || response.status === 403 ? 'provider_auth'
            : response.status === 429 ? 'provider_limit' : 'provider_failure'
          throw new Error('provider_status')
        }
        failureCode = 'invalid_provider_response'
        const raw = await response.text()
        if (raw.length > 150000) throw new Error('oversized_response')
        const result: unknown = JSON.parse(raw)
        const choice = isRecord(result) && Array.isArray(result.choices) ? result.choices[0] : undefined
        const message = isRecord(choice) && isRecord(choice.message) ? choice.message.content : undefined
        if (typeof message !== 'string' || message.length > 60000) throw new Error('invalid_content')
        const deck: unknown = JSON.parse(message.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, '$1'))
        if (!isPresentationDeck(deck, body.slideCount) || deck.slides.some(slide => slide.image_path !== undefined)) throw new Error('invalid_deck')
        failureCode = 'storage_unavailable'
        const { error } = await admin.from('teacher_presentations')
          .update({ status: 'completed', deck, error_code: null }).eq('id', row.job_id)
          .eq('user_id', userId).eq('status', 'pending').select('id').single()
        if (error) throw new Error('save_failed')
      } catch {
        console.error('teacher-presentations: generation failed', failureCode)
        const { error } = await admin.from('teacher_presentations')
          .update({ status: 'failed', error_code: failureCode }).eq('id', row.job_id).eq('user_id', userId).eq('status', 'pending')
        if (error) console.error('teacher-presentations: failed state could not be persisted', error.code)
        return json(502, { code: failureCode, jobId: row.job_id })
      }
    }
    const saved = await load(row.job_id)
    if (saved.error) return json(503, { code: 'storage_unavailable' })
    if (!saved.data) return json(404, { code: 'job_not_found' })
    return json(200, { job: saved.data })
  } catch {
    console.error('teacher-presentations: backend request failed')
    return json(503, { code: 'backend_unavailable' })
  }
})
