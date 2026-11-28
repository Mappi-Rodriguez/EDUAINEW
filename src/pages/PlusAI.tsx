import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Download, ExternalLink, LoaderCircle, Presentation, RefreshCw, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { isPlusAiJob, isRecord, plusAiTopics, type PlusAiJob, type PlusAiLanguage } from '../../supabase/functions/_shared/plusai'

const jobFields = 'id,topic_id,language,slide_count,status,slides,download_url,error_code,created_at'

export default function PlusAI() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const language: PlusAiLanguage = i18n.resolvedLanguage === 'en' ? 'en' : 'es'
  const [topicId, setTopicId] = useState<string>(plusAiTopics[0].id)
  const [slideCount, setSlideCount] = useState(10)
  const [outputLanguage, setOutputLanguage] = useState<PlusAiLanguage>(language)
  const [consent, setConsent] = useState(false)
  const [configured, setConfigured] = useState(false)
  const [jobs, setJobs] = useState<PlusAiJob[]>([])
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [refreshing, setRefreshing] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [pollError, setPollError] = useState('')
  const [retry, setRetry] = useState(0)
  const generation = useRef(0)
  const translate = useRef(t)
  useEffect(() => { translate.current = t }, [t])

  async function invoke(body: object): Promise<unknown> {
    const { data, error: failure } = await supabase.functions.invoke('plusai-presentations', { body })
    if (failure) {
      let code = 'backend_unavailable'
      if ('context' in failure && failure.context instanceof Response) {
        const text = await failure.context.text()
        try {
          const result: unknown = JSON.parse(text)
          if (isRecord(result) && typeof result.code === 'string' && translate.current(`presentations.errors.${result.code}`) !== `presentations.errors.${result.code}`) code = result.code
        } catch {
          console.error('Plus AI: backend returned a non-JSON error')
        }
      }
      throw new Error(translate.current(`presentations.errors.${code}`))
    }
    return data
  }

  useEffect(() => {
    const current = ++generation.current
    setJobs([]); setError(''); setPollError(''); setConfigured(false); setLoading(true)
    if (user?.rol !== 'teacher') { setLoading(false); return }
    void (async () => {
      try {
        if (!isSupabaseConfigured) throw new Error(translate.current('presentations.errors.setup_required'))
        const [configuration, history] = await Promise.all([
          invoke({ action: 'configuration' }),
          supabase.from('plusai_presentations').select(jobFields).eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
        ])
        if (current !== generation.current) return
        if (history.error) throw new Error(translate.current('presentations.errors.storage_unavailable'))
        if (!isRecord(configuration) || typeof configuration.configured !== 'boolean' || configuration.dailyLimit !== 4
          || !Array.isArray(history.data) || !history.data.every(isPlusAiJob)) throw new Error(translate.current('presentations.errors.invalid_provider_response'))
        setJobs(history.data)
        setConfigured(configuration.configured)
      } catch (failure) {
        if (current === generation.current) setError(failure instanceof Error ? failure.message : translate.current('presentations.errors.backend_unavailable'))
      } finally { if (current === generation.current) setLoading(false) }
    })()
    return () => { generation.current++ }
  }, [user?.id, user?.rol, retry])

  async function refreshJob(jobId: string) {
    const current = generation.current
    setRefreshing(jobId)
    try {
      const result = await invoke({ action: 'refresh', jobId })
      if (current !== generation.current) return
      if (!isRecord(result) || !isPlusAiJob(result.job)) throw new Error(translate.current('presentations.errors.invalid_provider_response'))
      const updated = result.job
      setJobs(previous => previous.map(job => job.id === updated.id ? updated : job))
      setPollError('')
    } catch (failure) {
      if (current === generation.current) setPollError(failure instanceof Error ? failure.message : translate.current('presentations.errors.status_unavailable'))
    } finally { if (current === generation.current) setRefreshing(null) }
  }

  const pendingId = jobs.find(job => job.status === 'starting' || job.status === 'processing')?.id
  useEffect(() => {
    if (!configured || !pendingId || refreshing || pollError) return
    const timer = window.setTimeout(() => void refreshJob(pendingId), 5000)
    return () => window.clearTimeout(timer)
  }, [configured, pendingId, refreshing, pollError])

  async function generate(event: FormEvent) {
    event.preventDefault()
    if (user?.rol !== 'teacher' || !configured || sending || pendingId || !consent) return
    const userId = user.id
    if (!Number.isInteger(slideCount) || slideCount < 1 || slideCount > 30) {
      setError(t('presentations.errors.invalid_request'))
      return
    }
    const current = generation.current
    setSending(true); setError(''); setPollError('')
    try {
      const result = await invoke({
        action: 'generate', requestId: crypto.randomUUID(), topicId,
        language: outputLanguage, slideCount, consent,
      })
      if (current !== generation.current) return
      if (!isRecord(result) || !isPlusAiJob(result.job)) throw new Error(t('presentations.errors.invalid_provider_response'))
      const job = result.job
      setJobs(previous => [job, ...previous.filter(item => item.id !== job.id)].slice(0, 20))
      setConsent(false)
    } catch (failure) {
      if (current !== generation.current) return
      setError(failure instanceof Error ? failure.message : t('presentations.errors.backend_unavailable'))
      const history = await supabase.from('plusai_presentations').select(jobFields).eq('user_id', userId).order('created_at', { ascending: false }).limit(20)
      if (current === generation.current) {
        if (history.error || !Array.isArray(history.data) || !history.data.every(isPlusAiJob)) setPollError(t('presentations.errors.storage_unavailable'))
        else setJobs(history.data)
      }
    } finally { if (current === generation.current) setSending(false) }
  }

  if (user?.rol !== 'teacher') return <p role="status">{t('presentations.teacher_only')}</p>
  return <div className="mx-auto max-w-5xl space-y-5">
    <header className="rounded-3xl bg-gradient-to-r from-violet-700 to-indigo-600 p-7 text-white">
      <h1 className="flex items-center gap-3 text-2xl font-bold"><Presentation />Plus AI</h1>
      <p className="mt-2 text-sm text-violet-100">{t('presentations.description')}</p>
    </header>
    {!configured && !loading && <section className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
      <h2 className="font-bold">{t('presentations.setup_title')}</h2><p>{t('presentations.setup_help')}</p>
      <a href="https://app.plusdocs.com/api-settings" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-semibold underline">{t('presentations.api_access')}<ExternalLink className="h-4 w-4" /></a>
    </section>}
    {(error || pollError) && <div role="alert" className="space-y-2 rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
      {error && <p>{error}</p>}{pollError && <p>{pollError}</p>}
      <button type="button" disabled={sending || !!refreshing} onClick={() => setRetry(value => value + 1)} className="font-bold underline">{t('presentations.retry')}</button>
    </div>}
    <form onSubmit={event => void generate(event)} className="space-y-4 rounded-3xl border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-eduai-surface">
      <fieldset disabled={!configured || loading || sending || !!pendingId} className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold dark:text-white">{t('presentations.topic')}<select value={topicId} onChange={event => setTopicId(event.target.value)} className="mt-2 w-full rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-600 dark:bg-gray-800">
          {plusAiTopics.map(topic => <option key={topic.id} value={topic.id}>{topic[language]}</option>)}
        </select></label>
        <label className="text-sm font-semibold dark:text-white">{t('presentations.slide_count')}<input type="number" required min={1} max={30} value={slideCount} onChange={event => setSlideCount(Number(event.target.value))} className="mt-2 w-full rounded-xl border border-gray-200 bg-transparent p-3 dark:border-gray-600" /></label>
        <label className="text-sm font-semibold dark:text-white">{t('presentations.language')}<select value={outputLanguage} onChange={event => { if (event.target.value === 'es' || event.target.value === 'en') setOutputLanguage(event.target.value) }} className="mt-2 w-full rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-600 dark:bg-gray-800"><option value="es">Español</option><option value="en">English</option></select></label>
        <label className="flex items-start gap-3 text-sm text-gray-600 dark:text-gray-300 sm:col-span-2"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} className="mt-1" /><span>{t('presentations.consent')}</span></label>
        <button type="submit" disabled={!consent} className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{sending ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}{t(sending ? 'presentations.sending' : 'presentations.generate')}</button>
      </fieldset>
      <p className="text-xs text-gray-500 dark:text-gray-400">{t('presentations.scope')}</p>
    </form>
    <section className="space-y-4">
      <h2 className="text-xl font-bold text-eduai-deep dark:text-white">{t('presentations.history')}</h2>
      {loading && <p role="status">{t('presentations.loading')}</p>}
      {!loading && !jobs.length && <p className="text-sm text-gray-500">{t('presentations.empty')}</p>}
      {jobs.map(job => <article key={job.id} className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-eduai-surface">
        <h3 className="font-bold text-eduai-deep dark:text-white">{plusAiTopics.find(topic => topic.id === job.topic_id)?.[language]}</h3>
        <p className="text-xs text-gray-500">{job.slide_count} · {job.language.toUpperCase()} · {new Date(job.created_at).toLocaleString(language)}</p>
        <p role="status" className="text-sm font-semibold text-violet-700 dark:text-violet-300">{t(`presentations.status.${job.status}`)}</p>
        {job.error_code && <p className="text-sm text-red-600 dark:text-red-300">{t(`presentations.errors.${job.error_code}`)}</p>}
        {job.slides && <ol className="list-inside list-decimal space-y-1 text-sm text-gray-600 dark:text-gray-300">{job.slides.map((slide, index) => <li key={index}>{slide}</li>)}</ol>}
        <div className="flex flex-wrap gap-3">
          {job.status === 'generated' && job.download_url && <a href={job.download_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white"><Download className="h-4 w-4" />{t('presentations.download')}</a>}
          {configured && job.status !== 'failed' && <button type="button" disabled={!!refreshing || sending} onClick={() => void refreshJob(job.id)} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold dark:border-gray-600 dark:text-white">{refreshing === job.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{t('presentations.refresh')}</button>}
        </div>
      </article>)}
    </section>
  </div>
}
