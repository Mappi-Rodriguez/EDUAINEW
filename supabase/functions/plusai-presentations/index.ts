import { createClient } from 'npm:@supabase/supabase-js@2'
import { isPlusAiDownload, isRecord, plusAiProviderId, plusAiTopics, type PlusAiJob } from '../_shared/plusai.ts'

const origin = Deno.env.get('PLUSAI_ORIGIN') || ''
const cors = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'Vary': 'Origin',
}
const json = (status: number, body: object) => Response.json(body, { status, headers: cors })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type StoredJob = PlusAiJob & { provider_id: string | null }
const fields = 'id,topic_id,language,slide_count,status,slides,download_url,error_code,created_at,provider_id'
const publicJob = (job: StoredJob): PlusAiJob => ({
  id: job.id, topic_id: job.topic_id, language: job.language, slide_count: job.slide_count,
  status: job.status, slides: job.slides, download_url: job.download_url,
  error_code: job.error_code, created_at: job.created_at,
})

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
    } catch {
      return json(400, { code: 'invalid_request' })
    }
    if (!isRecord(body)) return json(400, { code: 'invalid_request' })
    const key = Deno.env.get('PLUSAI_API_KEY')
    const configured = Boolean(key && Deno.env.get('PLUSAI_APPROVED') === 'true')
    if (body.action === 'configuration') return json(200, { configured, dailyLimit: 4 })
    if (!configured) return json(503, { code: 'setup_required' })
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const load = async (id: string) => admin.from('plusai_presentations')
      .select(fields).eq('id', id).eq('user_id', userId).maybeSingle<StoredJob>()
    const markFailed = async (id: string, code: string, uncertain: boolean) => {
      const { error } = await admin.from('plusai_presentations')
        .update({ status: uncertain ? 'unknown' : 'failed', error_code: code })
        .eq('id', id).eq('user_id', userId).eq('status', 'starting')
      if (error) console.error('plusai: failure state persistence rejected', error.code)
    }

    if (body.action === 'generate') {
      const topic = plusAiTopics.find(option => option.id === body.topicId)
      if (!topic || typeof body.requestId !== 'string' || !uuid.test(body.requestId)
        || (body.language !== 'es' && body.language !== 'en')
        || typeof body.slideCount !== 'number' || !Number.isInteger(body.slideCount)
        || body.slideCount < 1 || body.slideCount > 30 || body.consent !== true) {
        return json(400, { code: 'invalid_request' })
      }
      const { data: reservation, error } = await admin.rpc('begin_plusai_presentation', {
        p_user_id: userId, p_request_id: body.requestId, p_topic_id: topic.id,
        p_language: body.language, p_slide_count: body.slideCount,
      })
      if (error) {
        const code = error.code === '54000' ? 'daily_limit' : error.code === '55000' ? 'already_processing' : 'storage_unavailable'
        console.error('plusai: reservation rejected', error.code)
        return json(error.code === '54000' || error.code === '55000' ? 429 : 503, { code })
      }
      const reservationRow: unknown = reservation?.[0]
      if (!isRecord(reservationRow) || typeof reservationRow.job_id !== 'string' || typeof reservationRow.is_new !== 'boolean') {
        return json(503, { code: 'storage_unavailable' })
      }
      const jobId = reservationRow.job_id
      if (reservationRow.is_new) {
        try {
          const response = await fetch('https://api.plusdocs.com/r/v0/presentation', {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45000),
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: `Create an educational presentation about ${topic.en}. Use clear explanations, concise slides, visual examples and a final review. Do not include personal or school-specific data.`,
              language: body.language, numberOfSlides: body.slideCount,
              generationMode: 'SLIDES', includeUserTips: false,
            }),
          })
          if (!response.ok) {
            const code = response.status === 401 || response.status === 403 ? 'provider_auth'
              : response.status === 429 ? 'provider_limit' : 'provider_failure'
            await markFailed(jobId, code, response.status >= 500)
            return json(502, { code, jobId })
          }
          const result: unknown = await response.json()
          const providerId = plusAiProviderId(result)
          if (!providerId) {
            await markFailed(jobId, 'invalid_provider_response', true)
            return json(502, { code: 'invalid_provider_response', jobId })
          }
          const { error: saveError } = await admin.from('plusai_presentations')
            .update({ provider_id: providerId, status: 'processing' }).eq('id', jobId)
            .eq('user_id', userId).eq('status', 'starting').select('id').single()
          if (saveError) {
            await markFailed(jobId, 'storage_unavailable', true)
            return json(503, { code: 'storage_unavailable', jobId })
          }
        } catch {
          console.error('plusai: creation interrupted; do not repeat provider POST automatically')
          await markFailed(jobId, 'interrupted', true)
          return json(502, { code: 'interrupted', jobId })
        }
      }
      const saved = await load(jobId)
      if (saved.error || !saved.data) return json(503, { code: 'storage_unavailable', jobId })
      return json(200, { job: publicJob(saved.data) })
    }

    if (body.action === 'refresh' && typeof body.jobId === 'string' && uuid.test(body.jobId)) {
      const saved = await load(body.jobId)
      if (saved.error) return json(503, { code: 'storage_unavailable' })
      if (!saved.data) return json(404, { code: 'job_not_found' })
      const job = saved.data
      if (!job.provider_id && job.status === 'starting' && Date.now() - Date.parse(job.created_at) > 15 * 60 * 1000) {
        const { data: interrupted, error: interruptedError } = await admin.from('plusai_presentations')
          .update({ status: 'unknown', error_code: 'interrupted' }).eq('id', job.id)
          .eq('user_id', userId).eq('status', 'starting').select(fields).maybeSingle<StoredJob>()
        if (interruptedError || !interrupted) return json(503, { code: 'storage_unavailable' })
        return json(200, { job: publicJob(interrupted) })
      }
      if (!job.provider_id || job.status === 'failed') return json(200, { job: publicJob(job) })
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(job.provider_id)) return json(502, { code: 'invalid_provider_response' })
      let result: unknown
      try {
        const response = await fetch(`https://api.plusdocs.com/r/v0/presentation/${job.provider_id}`, {
          redirect: 'error', signal: AbortSignal.timeout(20000),
          headers: { Authorization: `Bearer ${key}` },
        })
        if (!response.ok) return json(502, { code: response.status === 401 || response.status === 403 ? 'provider_auth' : 'provider_failure' })
        result = await response.json()
      } catch {
        console.error('plusai: status request interrupted')
        return json(502, { code: 'status_unavailable' })
      }
      if (!isRecord(result) || result.id !== job.provider_id
        || !['PROCESSING', 'GENERATED', 'COMPLETED', 'FAILED'].includes(String(result.status))
        || (result.slides != null && (!Array.isArray(result.slides) || !result.slides.every(slide => typeof slide === 'string')))) {
        return json(502, { code: 'invalid_provider_response' })
      }
      const finished = result.status === 'GENERATED' || result.status === 'COMPLETED'
      if (result.url != null && (typeof result.url !== 'string' || !isPlusAiDownload(result.url))) {
        return json(502, { code: 'invalid_provider_response' })
      }
      const { data: updated, error: updateError } = await admin.from('plusai_presentations').update({
        status: result.status === 'FAILED' ? 'failed' : finished && result.url ? 'generated' : 'processing',
        slides: result.slides ?? null,
        download_url: finished ? result.url ?? null : null,
        error_code: result.status === 'FAILED' ? 'provider_failure' : null,
      }).eq('id', job.id).eq('user_id', userId).eq('status', job.status).select(fields).maybeSingle<StoredJob>()
      if (updateError) return json(503, { code: 'storage_unavailable' })
      if (updated) return json(200, { job: publicJob(updated) })
      const latest = await load(job.id)
      if (latest.error || !latest.data) return json(503, { code: 'storage_unavailable' })
      return json(200, { job: publicJob(latest.data) })
    }
    return json(400, { code: 'invalid_request' })
  } catch {
    console.error('plusai: backend request failed')
    return json(503, { code: 'backend_unavailable' })
  }
})
