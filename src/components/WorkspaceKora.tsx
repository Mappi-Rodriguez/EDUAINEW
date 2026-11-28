import { useEffect, useRef, useState } from 'react'
import { Lightbulb, LoaderCircle, Send, Settings2, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { loadPlatformSettings } from '../hooks/usePlatformSettings'
import WorkspaceAiPolicy from './WorkspaceAiPolicy'
import type { WorkspaceAiSettings } from './WorkspaceAiPolicy'

interface Consulta {
  id: string
  question: string
  answer: string | null
  status: 'pending' | 'completed' | 'failed'
  created_at: string
}

export default function WorkspaceKora({ contentId, studentId, teacher }: {
  contentId: string
  studentId: string
  teacher: boolean
}) {
  const { t } = useTranslation()
  const [settings, setSettings] = useState<WorkspaceAiSettings | null>(null)
  const [editing, setEditing] = useState<WorkspaceAiSettings | null>(null)
  const [consultas, setConsultas] = useState<Consulta[]>([])
  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [retry, setRetry] = useState(0)
  const generation = useRef(0)
  const messages = useRef<HTMLDivElement>(null)
  const translate = useRef(t)
  useEffect(() => { translate.current = t }, [t])

  useEffect(() => {
    const current = ++generation.current
    setSettings(null)
    setEditing(null)
    setConsultas([])
    setQuestion('')
    setSending(false)
    setSaving(false)
    setLoading(true)
    setError('')
    setNotice('')
    void (async () => {
      try {
        const [policy, history] = await Promise.all([
          supabase.from('class_contents').select('workspace_ai_mode,workspace_ai_limit,workspace_ai_context').eq('id', contentId).single(),
          supabase.from('workspace_kora_queries').select('id,question,answer,status,created_at')
            .eq('content_id', contentId).eq('student_id', studentId).order('created_at', { ascending: false }).limit(100),
        ])
        if (generation.current !== current) return
        if (policy.error || history.error) {
          const failure = policy.error || history.error
          throw new Error(['42703', '42P01', 'PGRST204', 'PGRST205'].includes(failure?.code || '')
            ? translate.current('workspace.ai_setup')
            : failure?.message)
        }
        if (!policy.data) throw new Error(translate.current('workspace.not_found'))
        setSettings(policy.data as WorkspaceAiSettings)
        setConsultas(((history.data || []) as Consulta[]).reverse())
      } catch (failure) {
        if (generation.current === current) setError(failure instanceof Error ? failure.message : translate.current('workspace.ai_error'))
      } finally {
        if (generation.current === current) setLoading(false)
      }
    })()
    return () => { generation.current++ }
  }, [contentId, studentId, teacher, retry])

  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight
  }, [consultas, sending])

  const send = async (event: React.FormEvent) => {
    event.preventDefault()
    if (teacher || sending || !question.trim() || !settings || settings.workspace_ai_mode === 'none') return
    setSending(true)
    setError('')
    const current = generation.current
    const sentQuestion = question.trim()
    try {
      const ajustes = await loadPlatformSettings()
      if (!ajustes.ai_students_enabled) throw new Error(t('ai_settings.disabled_students'))
      const { data, error: failure } = await supabase.functions.invoke('workspace-kora', {
        body: { contentId, question: sentQuestion, language: t('workspace.ai_language') },
      })
      if (current !== generation.current) return
      if (failure) {
        let detail = t('workspace.ai_error')
        if ('context' in failure && failure.context instanceof Response) {
          const body: unknown = await failure.context.json()
          if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') detail = body.error
        }
        throw new Error(detail)
      }
      if (!data || typeof data.id !== 'string' || typeof data.answer !== 'string') throw new Error(t('workspace.ai_error'))
      const saved: Consulta = {
        id: data.id, question: sentQuestion, answer: data.answer, status: 'completed', created_at: new Date().toISOString(),
      }
      setConsultas((previous) => [...previous, saved].slice(-100))
      setQuestion('')
    } catch (failure) {
      if (current === generation.current) setError(failure instanceof Error ? failure.message : t('workspace.ai_error'))
    } finally {
      if (current === generation.current) setSending(false)
    }
  }

  const saveSettings = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!editing || !teacher || saving) return
    setSaving(true)
    setError('')
    setNotice('')
    const current = generation.current
    try {
      const { data, error: failure } = await supabase.from('class_contents').update(editing).eq('id', contentId)
        .select('workspace_ai_mode,workspace_ai_limit,workspace_ai_context').single()
      if (current !== generation.current) return
      if (failure) throw new Error(failure.message)
      if (!data) throw new Error(t('workspace.ai_error'))
      setSettings(data as WorkspaceAiSettings)
      setEditing(null)
      setNotice(t('workspace.ai_policy_saved'))
    } catch (failure) {
      if (current === generation.current) setError(failure instanceof Error ? failure.message : t('workspace.ai_error'))
    } finally {
      if (current === generation.current) setSaving(false)
    }
  }

  return (
    <section className="flex min-h-[480px] flex-col overflow-hidden rounded-3xl border border-violet-100 bg-white shadow-sm dark:border-violet-900/50 dark:bg-eduai-surface">
      <header className="flex items-center gap-3 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-blue-50 p-4 dark:border-gray-700 dark:from-violet-950/40 dark:to-blue-950/30">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-md shadow-violet-500/20"><Sparkles className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-eduai-deep dark:text-white">Kora</h2>
          <p className="text-xs text-violet-600 dark:text-violet-300">{t(teacher ? 'workspace.ai_teacher' : 'workspace.ai_companion')}</p>
        </div>
        {teacher && settings && <button type="button" aria-label={t('workspace.ai_policy')} aria-expanded={Boolean(editing)}
          onClick={() => setEditing(editing ? null : settings)} className="rounded-xl p-2 text-violet-600 hover:bg-violet-100 dark:text-violet-300 dark:hover:bg-violet-900/40"><Settings2 className="h-4 w-4" /></button>}
      </header>
      <div className="flex flex-1 flex-col p-4">
        {loading ? <p role="status" className="flex items-center gap-2 text-sm text-gray-500"><LoaderCircle className="h-4 w-4 animate-spin" />{t('workspace.loading')}</p>
          : editing ? <form onSubmit={(event) => void saveSettings(event)} className="space-y-3">
            <WorkspaceAiPolicy value={editing} onChange={setEditing} disabled={saving} />
            <button disabled={saving} className="w-full rounded-xl bg-violet-600 p-2.5 text-sm font-semibold text-white disabled:opacity-50">{t(saving ? 'workspace.saving' : 'workspace.ai_save_policy')}</button>
            <p className="text-xs text-gray-500">{t('workspace.ai_external_notice')}</p>
          </form>
            : <>
              {settings && <span className="mb-4 self-start rounded-full bg-violet-50 px-3 py-1 text-[11px] font-semibold text-violet-700 dark:bg-violet-900/30 dark:text-violet-200">
                {t(`workspace.ai_modes.${settings.workspace_ai_mode}`)}
                {settings.workspace_ai_mode === 'limited' && ` · ${settings.workspace_ai_limit}`}
              </span>}
              <div ref={messages} role="log" aria-label={t('workspace.ai_history')} aria-live="polite" className="max-h-[460px] flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
                {consultas.length === 0 && settings && <div className="py-8 text-center">
                  <Lightbulb className="mx-auto mb-3 h-8 w-8 text-violet-400" />
                  <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{t(teacher ? 'workspace.ai_empty_history' : settings.workspace_ai_mode === 'none' ? 'workspace.ai_disabled' : 'workspace.ai_welcome')}</p>
                  {!teacher && settings.workspace_ai_mode !== 'none' && <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {['hint', 'explain', 'example'].map((key) => <button key={key} type="button" onClick={() => setQuestion(t(`workspace.ai_prompts.${key}`))}
                      className="rounded-xl border border-violet-100 px-3 py-2 text-xs font-semibold text-violet-700 transition hover:border-violet-300 hover:bg-violet-50 dark:border-gray-600 dark:text-violet-200 dark:hover:bg-violet-900/30">{t(`workspace.ai_actions.${key}`)}</button>)}
                  </div>}
                </div>}
                {consultas.map((query) => <div key={query.id} className="space-y-2">
                  <p className="ml-5 whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-indigo-600 p-3 text-sm text-white">{query.question}</p>
                  <p className="mr-3 whitespace-pre-wrap break-words rounded-2xl rounded-bl-sm bg-violet-50 p-3 text-sm leading-relaxed text-gray-700 dark:bg-violet-950/40 dark:text-gray-200">
                    {query.status === 'completed' ? query.answer : t(query.status === 'pending' ? 'workspace.ai_pending' : 'workspace.ai_failed')}
                  </p>
                </div>)}
                {sending && <p role="status" className="flex items-center gap-2 text-xs text-violet-500"><LoaderCircle className="h-4 w-4 animate-spin" />{t('workspace.ai_thinking')}</p>}
              </div>
              {!teacher && settings && settings.workspace_ai_mode !== 'none' && <form onSubmit={(event) => void send(event)} className="mt-4">
                <label htmlFor={`kora-${contentId}`} className="sr-only">{t('workspace.ai_question')}</label>
                <div className="flex items-end gap-2 rounded-2xl border border-violet-200 bg-white p-2 focus-within:ring-2 focus-within:ring-violet-400/30 dark:border-gray-600 dark:bg-eduai-deep/30">
                  <textarea id={`kora-${contentId}`} value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={2000} rows={2} disabled={sending}
                    placeholder={t('workspace.ai_question')} className="min-w-0 flex-1 resize-none bg-transparent p-1 text-sm text-gray-800 outline-none dark:text-white" />
                  <button disabled={sending || !question.trim()} aria-label={t('workspace.ai_send')} className="rounded-xl bg-violet-600 p-2.5 text-white disabled:opacity-40"><Send className="h-4 w-4" /></button>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-gray-500">{t('workspace.ai_privacy')}</p>
              </form>}
            </>}
        {error && <div role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-200">
          {error}
          {!settings && <button type="button" onClick={() => setRetry((value) => value + 1)} className="ml-2 underline">{t('workspace.retry')}</button>}
        </div>}
        {notice && <p role="status" className="mt-3 text-xs text-emerald-600">{notice}</p>}
      </div>
    </section>
  )
}
