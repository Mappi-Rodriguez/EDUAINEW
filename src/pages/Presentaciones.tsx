import './Presentaciones.css'
import koraPresentaciones from '../assets/kora-presentaciones.png'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, ImagePlus, LoaderCircle, Palette,Save, Sparkles, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import PresentationPreview from '../components/PresentationPreview'
import { createPresentationPdf, createTopicIllustration, preparePresentationImage } from '../lib/presentationVisuals'
import { isPresentationDeck, isPresentationTheme, isRecord, isTeacherPresentation, presentationThemes, presentationTopics, type PresentationDeck, type PresentationSlide, type PresentationTheme, type TeacherPresentation } from '../../supabase/functions/_shared/presentations'

const jobFields = 'id,topic_id,language,slide_count,status,deck,theme,version,error_code,created_at'
const control = 'mt-2 w-full rounded-xl border border-gray-200 bg-white p-3 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white'

export default function Presentaciones() {
  const { user } = useAuth()
  const { t } = useTranslation()
  if (user?.rol !== 'teacher') return <p role="status">{t('slide_studio.teacher_only')}</p>
  return <TeacherPresentations key={user.id} userId={user.id} />
}

function TeacherPresentations({ userId }: { userId: string }) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'es'
  const [topicId, setTopicId] = useState<string>(presentationTopics[0].id)
  const [outputLanguage, setOutputLanguage] = useState<'es' | 'en'>(language)
  const [slideCount, setSlideCount] = useState(8)
  const [configured, setConfigured] = useState(false)
  const [jobs, setJobs] = useState<TeacherPresentation[]>([])
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deletionNotice, setDeletionNotice] = useState('')
  const [error, setError] = useState('')
  const [pollError, setPollError] = useState('')
  const [notice, setNotice] = useState('')
  const [retry, setRetry] = useState(0)
  const [activeJob, setActiveJob] = useState<TeacherPresentation | null>(null)
  const [draft, setDraft] = useState<PresentationDeck | null>(null)
  const [theme, setTheme] = useState<PresentationTheme>('blue')
  const [slideIndex, setSlideIndex] = useState(0)
  const mounted = useRef(false)
  const imageInput = useRef<HTMLInputElement>(null)
  const imageCache = useRef(new Map<string, Promise<Blob>>())
  const editorRef = useRef<HTMLElement>(null)
  const activeTopic = activeJob?.topic_id || topicId
  const getImage = useCallback(async (slide: PresentationSlide, index: number) => {
    if (!slide.image_path) return createTopicIllustration(activeTopic, theme, index)
    if (!slide.image_path.startsWith(`${userId}/presentations/`)) throw new Error('image_access_denied')
    let cached = imageCache.current.get(slide.image_path)
    if (!cached) {
      const path = slide.image_path
      cached = (async () => {
        const { data, error: failure } = await supabase.storage.from('eduai-documents').download(path)
        if (failure || !data) throw new Error('image_unavailable')
        return data
      })()
      imageCache.current.set(path, cached)
      void cached.catch(() => imageCache.current.delete(path))
    }
    return createImageBitmap(await cached)
  }, [activeTopic, theme, userId])
  const activeJobId = activeJob?.id
  useEffect(() => { if (activeJobId) editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [activeJobId])
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const dirty = !!draft && !!activeJob && (JSON.stringify(draft) !== JSON.stringify(activeJob.deck) || theme !== activeJob.theme)
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const invoke = useCallback(async (body: object): Promise<unknown> => {
    const { data, error: failure } = await supabase.functions.invoke('teacher-presentations', { body })
    if (failure) {
      let code = 'backend_unavailable'
      if ('context' in failure && failure.context instanceof Response) {
        try {
          const response: unknown = await failure.context.json()
          if (isRecord(response) && typeof response.code === 'string' && t(`slide_studio.errors.${response.code}`) !== `slide_studio.errors.${response.code}`) code = response.code
        } catch { console.error('Presentation studio: non-JSON backend error') }
      }
      throw new Error(t(`slide_studio.errors.${code}`))
    }
    return data
  }, [t])

  const loadHistory = useCallback(async () => {
    const history = await supabase.from('teacher_presentations').select(jobFields).eq('user_id', userId)
      .order('created_at', { ascending: false }).limit(20)
    if (history.error || !Array.isArray(history.data) || !history.data.every(isTeacherPresentation)) throw new Error(t('slide_studio.errors.storage_unavailable'))
    return history.data
  }, [t, userId])

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const [configuration, history] = await Promise.all([
          isSupabaseConfigured ? invoke({ action: 'configuration' }) : Promise.reject(new Error(t('slide_studio.errors.setup_required'))),
          loadHistory(),
        ])
        if (!live) return
        if (!isRecord(configuration) || typeof configuration.configured !== 'boolean' || configuration.dailyLimit !== 4) throw new Error(t('slide_studio.errors.invalid_provider_response'))
        setJobs(history); setConfigured(configuration.configured); setError(''); setPollError('')
      } catch (failure) {
        if (live) setError(failure instanceof Error ? failure.message : t('slide_studio.errors.backend_unavailable'))
      } finally { if (live) setLoading(false) }
    })()
    return () => { live = false }
  }, [retry, invoke, loadHistory, t])

  const pendingId = jobs.find(job => job.status === 'pending')?.id
  useEffect(() => {
    if (!pendingId || sending || pollError) return
    let live = true
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const result = await invoke({ action: 'refresh', jobId: pendingId })
          if (!isRecord(result) || !isTeacherPresentation(result.job)) throw new Error(t('slide_studio.errors.invalid_provider_response'))
          const job = result.job
          if (live) setJobs(previous => previous.map(item => item.id === job.id ? job : item))
        } catch (failure) {
          if (live) setPollError(failure instanceof Error ? failure.message : t('slide_studio.errors.backend_unavailable'))
        }
      })()
    }, 5000)
    return () => { live = false; window.clearTimeout(timer) }
  }, [pendingId, sending, jobs, pollError, t, invoke])

  function openJob(job: TeacherPresentation) {
    if (!job.deck || (dirty && !window.confirm(t('slide_studio.discard')))) return
    setActiveJob(job); setDraft(structuredClone(job.deck)); setTheme(job.theme); setSlideIndex(0); setNotice(''); setError('')
  }

  async function generate(event: FormEvent) {
    event.preventDefault()
    if (!configured || sending || saving || uploading || exporting || deletingId || pendingId) return
    if (dirty && !window.confirm(t('slide_studio.discard'))) return
    if (!Number.isInteger(slideCount) || slideCount < 1 || slideCount > 30) { setError(t('slide_studio.errors.invalid_request')); return }
    setSending(true); setError(''); setPollError(''); setNotice('')
    try {
      const result = await invoke({ action: 'generate', requestId: crypto.randomUUID(), topicId, language: outputLanguage, slideCount })
      if (!isRecord(result) || !isTeacherPresentation(result.job)) throw new Error(t('slide_studio.errors.invalid_provider_response'))
      if (!mounted.current) return
      const job = result.job
      setJobs(previous => [job, ...previous.filter(item => item.id !== job.id)].slice(0, 20))
      if (job.deck) { setActiveJob(job); setDraft(structuredClone(job.deck)); setTheme(job.theme); setSlideIndex(0) }
    } catch (failure) {
      if (!mounted.current) return
      setError(failure instanceof Error ? failure.message : t('slide_studio.errors.backend_unavailable'))
      try {
        const history = await loadHistory()
        if (mounted.current) setJobs(history)
      } catch {
        console.error('Presentation studio: recovery history unavailable')
        if (mounted.current) setPollError(t('slide_studio.errors.storage_unavailable'))
      }
    } finally { if (mounted.current) setSending(false) }
  }

  function editSlide(changes: Partial<PresentationSlide>) {
    setNotice('')
    setDraft(previous => previous && ({
      ...previous, slides: previous.slides.map((slide, index) => index === slideIndex ? { ...slide, ...changes } : slide),
    }))
  }

  async function save() {
    if (!draft || !activeJob || saving) return
    if (!isPresentationDeck(draft, activeJob.slide_count)) { setError(t('slide_studio.errors.invalid_deck')); return }
    setSaving(true); setError(''); setNotice('')
    try {
      const { data, error: failure } = await supabase.rpc('save_teacher_presentation', {
        p_id: activeJob.id, p_deck: draft, p_theme: theme, p_expected_version: activeJob.version,
      }).single()
      if (failure) throw new Error(t(failure.code === '40001' ? 'slide_studio.errors.conflict' : 'slide_studio.errors.storage_unavailable'))
      if (!isTeacherPresentation(data)) throw new Error(t('slide_studio.errors.invalid_provider_response'))
      if (!mounted.current) return
      setActiveJob(data); setJobs(previous => previous.map(job => job.id === data.id ? data : job)); setNotice(t('slide_studio.saved'))
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : t('slide_studio.errors.storage_unavailable'))
    } finally { if (mounted.current) setSaving(false) }
  }

  async function removePresentation(job: TeacherPresentation) {
    if (deletingId || loading || saving || sending || uploading || exporting || job.status === 'pending') return
    const title = job.deck?.title || presentationTopics.find(topic => topic.id === job.topic_id)?.[language]
    const warning = activeJob?.id === job.id && dirty ? `\n\n${t('slide_studio.delete_unsaved')}` : ''
    if (!window.confirm(t('slide_studio.confirm_delete', { title }) + warning)) return
    setDeletingId(job.id); setError(''); setDeletionNotice('')
    try {
      const { data, error: failure } = await supabase.rpc('delete_teacher_presentation', {
        p_id: job.id, p_expected_version: job.version,
      })
      if (failure) throw new Error(t(failure.code === '40001' ? 'slide_studio.errors.delete_conflict'
        : failure.code === '55000' ? 'slide_studio.errors.delete_pending' : 'slide_studio.errors.delete_failed'))
      if (data !== job.id) throw new Error(t('slide_studio.errors.delete_failed'))
      if (!mounted.current) return
      setJobs(previous => previous.filter(item => item.id !== job.id))
      if (activeJob?.id === job.id) {
        setActiveJob(null); setDraft(null); setSlideIndex(0); setNotice('')
      }
      setDeletionNotice(t('slide_studio.deleted'))
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : t('slide_studio.errors.delete_failed'))
    } finally { if (mounted.current) setDeletingId(null) }
  }

  async function download(format: 'pdf' | 'pptx' = 'pdf') {
    if (!draft || exporting) return
    if (!isPresentationDeck(draft)) { setError(t('slide_studio.errors.invalid_deck')); return }
    setExporting(true); setError('')
    try {
      if (format === 'pdf') {
        const bytes = await createPresentationPdf(draft, theme, getImage)
        const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }))
        const link = document.createElement('a')
        link.href = url
        const safeTitle = Array.from(draft.title).filter(char => char.charCodeAt(0) >= 32 && !'<>:"/\\|?*'.includes(char)).join('').trim()
        link.download = `${safeTitle.slice(0, 80) || 'EDUAI-presentacion'}.pdf`
        document.body.appendChild(link); link.click(); link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 60000)
      } else {
        const images: string[] = []
        for (const [index, item] of draft.slides.entries()) {
          const image = await getImage(item, index)
          try {
            const canvas = document.createElement('canvas')
            canvas.width = 600; canvas.height = 600
            const context = canvas.getContext('2d')
            if (!context) throw new Error('canvas_unavailable')
            context.fillStyle = '#ffffff'; context.fillRect(0, 0, 600, 600)
            const scale = Math.min(600 / image.width, 600 / image.height)
            context.drawImage(image, (600 - image.width * scale) / 2, (600 - image.height * scale) / 2, image.width * scale, image.height * scale)
            images.push(canvas.toDataURL('image/png'))
          } finally { if (image instanceof ImageBitmap) image.close() }
        }
        const { createPresentationPowerPoint } = await import('../lib/presentationPowerPoint')
        await createPresentationPowerPoint(draft, theme, images).writeFile({ fileName: 'EDUAI-presentacion.pptx' })
      }
    } catch {
      console.error('Presentation studio: export failed')
      if (mounted.current) setError(t('slide_studio.errors.export_failed'))
    } finally { if (mounted.current) setExporting(false) }
  }

  async function uploadImage(file: File) {
    if (!draft || uploading) return
    setUploading(true); setError(''); setNotice('')
    const index = slideIndex
    try {
      const blob = await preparePresentationImage(file)
      const path = `${userId}/presentations/${crypto.randomUUID()}.jpg`
      const { error: failure } = await supabase.storage.from('eduai-documents').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
      if (failure) throw failure
      if (!mounted.current) return
      imageCache.current.set(path, Promise.resolve(blob))
      setDraft(previous => previous && ({ ...previous, slides: previous.slides.map((item, position) => position === index ? { ...item, image_path: path } : item) }))
    } catch {
      console.error('Presentation studio: image upload failed')
      if (mounted.current) setError(t('slide_studio.errors.image_upload'))
    } finally { if (mounted.current) setUploading(false) }
  }

  function moveSlide(direction: -1 | 1) {
    if (!draft || slideIndex + direction < 0 || slideIndex + direction >= draft.slides.length) return
    const slides = [...draft.slides]
    ;[slides[slideIndex], slides[slideIndex + direction]] = [slides[slideIndex + direction], slides[slideIndex]]
    setDraft({ ...draft, slides }); setSlideIndex(slideIndex + direction); setNotice('')
  }

  const slide = draft?.slides[slideIndex]
 return <div className="edu-presentaciones mx-auto max-w-6xl space-y-6">

  <header className="ep-banner">

    <div className="ep-banner-content">

      <p className="ep-brand">EDUAI · KORA</p>

      <h1 className="ep-title">
        Estudio de <span>presentaciones</span>
      </h1>

      <div className="ep-line" />

      <p className="ep-description">
        Transforma tus ideas en presentaciones.
      </p>

    </div>

    <div className="ep-illustration">
      <img src={koraPresentaciones} alt="" />
    </div>

    <div className="ep-stars" aria-hidden="true">
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
    </div>

  </header>
    {!configured && !loading && <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
      <h2 className="font-bold">{t('slide_studio.setup_title')}</h2><p className="mt-2">{t('slide_studio.setup_help')}</p>
    </section>}
    {(error || pollError) && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
      {error && <p>{error}</p>}{pollError && <p>{pollError}</p>}
      <button type="button" disabled={sending || saving || !!deletingId} onClick={() => setRetry(value => value + 1)} className="mt-2 font-bold underline">{t('slide_studio.retry')}</button>
    </div>}
    <details open={!draft} className="rounded-3xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-eduai-surface">
    <summary className="cursor-pointer p-5 text-sm font-bold text-blue-700 dark:text-blue-200">{t('slide_studio.new')}</summary>
    <form onSubmit={event => void generate(event)} className="px-6 pb-6">
      <h2 className="mb-4 font-bold dark:text-white">{t('slide_studio.new')}</h2>
      <fieldset disabled={!configured || loading || sending || saving || uploading || exporting || !!deletingId || !!pendingId} className="grid min-w-0 gap-4 md:grid-cols-3">
        <label className="text-sm font-semibold dark:text-white">{t('slide_studio.topic')}<select value={topicId} onChange={event => setTopicId(event.target.value)} className={control}>{presentationTopics.map(topic => <option key={topic.id} value={topic.id}>{topic[language]}</option>)}</select></label>
        <label className="text-sm font-semibold dark:text-white">{t('slide_studio.slide_count')}<input type="number" required min={1} max={30} value={slideCount} onChange={event => setSlideCount(Number(event.target.value))} className={control} /></label>
        <label className="text-sm font-semibold dark:text-white">{t('slide_studio.language')}<select value={outputLanguage} onChange={event => { if (event.target.value === 'es' || event.target.value === 'en') setOutputLanguage(event.target.value) }} className={control}><option value="es">Español</option><option value="en">English</option></select></label>
        <button type="submit" className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{sending ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}{t(sending ? 'slide_studio.sending' : 'slide_studio.generate')}</button>
      </fieldset>
    </form>
    </details>
    {draft && slide && <section ref={editorRef} aria-label={t('slide_studio.editor')} className="scroll-mt-5 space-y-5 rounded-3xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold dark:text-white">{t('slide_studio.editor')}</h2>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => void save()} disabled={saving || sending || uploading || !!deletingId || !dirty} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold disabled:opacity-50 dark:border-gray-600 dark:text-white">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{t('slide_studio.save')}</button>
          <button type="button" onClick={() => void download('pptx')} disabled={exporting || saving || uploading || !!deletingId} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold disabled:opacity-50 dark:border-gray-600 dark:text-white">{t('slide_studio.download')}</button>
          <button type="button" onClick={() => void download()} disabled={exporting || saving || uploading || !!deletingId} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{exporting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{t('slide_studio.download_pdf')}</button>
        </div>
      </div>
      <p role="status" className={`text-sm ${dirty ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>{dirty ? t('slide_studio.unsaved') : notice || t('slide_studio.saved')}</p>
      <fieldset disabled={saving || sending || uploading || exporting || !!deletingId} className="grid min-w-0 gap-5 xl:grid-cols-[190px_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-4 rounded-2xl bg-slate-50 p-3 dark:bg-gray-800">
          <label className="block text-sm font-semibold dark:text-white">{t('slide_studio.deck_title')}<input value={draft.title} maxLength={100} onChange={event => { setNotice(''); setDraft({ ...draft, title: event.target.value }) }} className={control} /></label>
          <nav aria-label={t('slide_studio.slides')} className="flex max-h-96 gap-2 overflow-auto xl:block xl:space-y-2">
            {draft.slides.map((item, index) => <button type="button" key={index} aria-current={index === slideIndex ? 'step' : undefined} onClick={() => setSlideIndex(index)} className={`w-40 shrink-0 rounded-xl border p-3 text-left text-sm xl:w-full ${index === slideIndex ? 'border-blue-500 bg-blue-50 text-blue-800 shadow-sm dark:bg-blue-950 dark:text-blue-200' : 'border-gray-200 bg-white dark:border-gray-600 dark:bg-gray-900 dark:text-white'}`}><span className="mb-2 flex aspect-video items-center justify-center rounded-lg text-2xl font-black" style={{ background: `#${presentationThemes[theme].background}`, color: `#${presentationThemes[theme].accent}` }}>{String(index + 1).padStart(2, '0')}</span><span className="block truncate">{item.title}</span></button>)}
          </nav>
        </aside>
        <div className="min-w-0 space-y-4">
          <div className="rounded-2xl bg-slate-100 p-2 dark:bg-gray-900 sm:p-4"><PresentationPreview slide={slide} theme={theme} index={slideIndex} total={draft.slides.length} getImage={getImage} /></div>
          <div className="flex items-center justify-between gap-3 text-sm dark:text-white">
            <button type="button" aria-label={t('slide_studio.previous')} disabled={slideIndex === 0} onClick={() => setSlideIndex(value => value - 1)} className="rounded-lg border p-2 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
            <span>{t('slide_studio.position', { current: slideIndex + 1, total: draft.slides.length })}</span>
            <button type="button" aria-label={t('slide_studio.next')} disabled={slideIndex === draft.slides.length - 1} onClick={() => setSlideIndex(value => value + 1)} className="rounded-lg border p-2 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
            <div className="min-w-0 space-y-4 rounded-2xl border border-gray-200 p-4 dark:border-gray-700">
              <h3 className="text-sm font-bold dark:text-white">{t('slide_studio.content_panel')}</h3>
              <label className="block text-sm font-semibold dark:text-white">{t('slide_studio.slide_title')}<input value={slide.title} maxLength={80} onChange={event => editSlide({ title: event.target.value })} className={control} /></label>
              {slide.bullets.map((bullet, index) => <label key={index} className="block text-sm font-semibold dark:text-white">{t('slide_studio.point', { number: index + 1 })}<textarea rows={3} value={bullet} maxLength={160} onChange={event => editSlide({ bullets: slide.bullets.map((item, itemIndex) => itemIndex === index ? event.target.value : item) })} className={control} /><span aria-hidden="true" className="block text-right text-xs font-normal text-gray-400">{bullet.length}/160</span></label>)}
            </div>
            <div className="min-w-0 space-y-5 rounded-2xl border border-gray-200 p-4 dark:border-gray-700">
              <label className="block text-sm font-semibold dark:text-white"><span className="flex items-center gap-2"><Palette className="h-4 w-4" />{t('slide_studio.design')}</span><select value={theme} onChange={event => { if (isPresentationTheme(event.target.value)) { setTheme(event.target.value); setNotice('') } }} className={control}>{Object.keys(presentationThemes).map(key => <option key={key} value={key}>{t(`slide_studio.themes.${key}`)}</option>)}</select></label>
              <div className="grid grid-cols-4 gap-2">{Object.entries(presentationThemes).map(([name, colors]) => <button key={name} type="button" aria-label={t(`slide_studio.themes.${name}`)} title={t(`slide_studio.themes.${name}`)} aria-pressed={theme === name} onClick={() => { if (isPresentationTheme(name)) { setTheme(name); setNotice('') } }} className={`h-9 rounded-lg border-2 ${theme === name ? 'border-gray-800 ring-2 ring-blue-300 dark:border-white' : 'border-transparent'}`} style={{ background: `#${colors.accent}` }} />)}</div>
              <div className="space-y-3">
                <h3 className="text-sm font-bold dark:text-white">{t('slide_studio.image')}</h3>
                <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">{t('slide_studio.image_help')}</p>
                <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={t('slide_studio.upload_image')} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadImage(file) }} />
                <button type="button" onClick={() => imageInput.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-50 p-3 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-200"><ImagePlus className="h-4 w-4" />{t('slide_studio.upload_image')}</button>
                {slide.image_path && <button type="button" onClick={() => { const { image_path: _removed, ...rest } = slide; setDraft({ ...draft, slides: draft.slides.map((item, index) => index === slideIndex ? rest : item) }); setNotice('') }} className="flex items-center gap-2 text-xs font-semibold text-gray-500"><X className="h-3 w-3" />{t('slide_studio.reset_image')}</button>}
              </div>
              <div className="space-y-2 border-t border-gray-200 pt-4 dark:border-gray-700">
                <h3 className="text-sm font-bold dark:text-white">{t('slide_studio.order')}</h3>
                <button type="button" disabled={slideIndex === 0} onClick={() => moveSlide(-1)} className="flex items-center gap-2 p-2 text-xs dark:text-white disabled:opacity-40"><ArrowUp className="h-4 w-4" />{t('slide_studio.move_before')}</button>
                <button type="button" disabled={slideIndex === draft.slides.length - 1} onClick={() => moveSlide(1)} className="flex items-center gap-2 p-2 text-xs dark:text-white disabled:opacity-40"><ArrowDown className="h-4 w-4" />{t('slide_studio.move_after')}</button>
              </div>
            </div>
          </div>
        </div>
      </fieldset>
      {uploading && <p role="status" className="text-sm text-blue-600">{t('slide_studio.uploading_image')}</p>}
      <p className="text-xs text-gray-500 dark:text-gray-400">{t('slide_studio.review')}</p>
    </section>}
    <section className="space-y-4">
      <h2 className="text-xl font-bold dark:text-white">{t('slide_studio.history')}</h2>
      {deletionNotice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{deletionNotice}</p>}
      {loading && <p role="status">{t('slide_studio.loading')}</p>}
      {!loading && !jobs.length && <p className="text-sm text-gray-500">{t('slide_studio.empty')}</p>}
      <div className="grid gap-4 sm:grid-cols-2">{jobs.map(job => <article key={job.id} className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-eduai-surface">
        <h3 className="font-bold dark:text-white">{job.deck?.title || presentationTopics.find(topic => topic.id === job.topic_id)?.[language]}</h3>
        <p className="mt-2 text-xs text-gray-500">{job.slide_count} · {job.language.toUpperCase()} · {new Date(job.created_at).toLocaleString(language)}</p>
        <p role="status" className="mt-2 text-sm font-semibold text-blue-700 dark:text-blue-300">{t(`slide_studio.status.${job.status}`)}</p>
        {job.error_code && <p className="mt-2 text-sm text-red-600 dark:text-red-300">{t(`slide_studio.errors.${job.error_code}`)}</p>}
        <div className="mt-3 flex flex-wrap gap-3">
          {job.deck && <button type="button" disabled={saving || sending || uploading || exporting || !!deletingId} onClick={() => openJob(job)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold dark:border-gray-600 dark:text-white">{t('slide_studio.open')}</button>}
          <button type="button" aria-label={t('slide_studio.delete_named', { title: job.deck?.title || presentationTopics.find(topic => topic.id === job.topic_id)?.[language] })} disabled={loading || saving || sending || uploading || exporting || !!deletingId || job.status === 'pending'} title={job.status === 'pending' ? t('slide_studio.errors.delete_pending') : undefined} onClick={() => void removePresentation(job)} className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 disabled:opacity-50 dark:border-red-900 dark:text-red-300">{deletingId === job.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}{t(deletingId === job.id ? 'slide_studio.deleting' : 'slide_studio.delete')}</button>
        </div>
      </article>)}</div>
    </section>
  </div>
}
