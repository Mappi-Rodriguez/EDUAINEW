import { useEffect, useState } from 'react'
import { Megaphone, Send, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../../lib/supabase'

type Audiencia = 'all' | 'student' | 'teacher'

interface Comunicado {
  id: string
  title: string
  message: string
  audience: Audiencia
  created_at: string
}

export default function ComunicadosAdmin() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const disponible = user?.rol === 'admin' && isSupabaseConfigured
  const [comunicados, setComunicados] = useState<Comunicado[]>([])
  const [titulo, setTitulo] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [audiencia, setAudiencia] = useState<Audiencia>('all')
  const [cargando, setCargando] = useState(disponible)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(disponible ? '' : t('school_access.admin_unavailable'))
  const [aviso, setAviso] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!disponible) return
    let cancelado = false
    const cargar = async () => {
      try {
        const { data, error: fallo } = await supabase
          .from('school_announcements')
          .select('id,title,message,audience,created_at')
          .order('created_at', { ascending: false })
          .limit(100)
        if (fallo) throw fallo
        if (!cancelado) {
          setComunicados((data || []) as Comunicado[])
          setError('')
        }
      } catch (fallo) {
        if (!cancelado) setError(t('admin_tools.load_error', { error: fallo instanceof Error ? fallo.message : String(fallo) }))
      } finally {
        if (!cancelado) setCargando(false)
      }
    }
    void cargar()
    return () => { cancelado = true }
  }, [disponible, version, t])

  const publicar = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!user || !titulo.trim() || !mensaje.trim()) return
    setGuardando(true)
    setAviso('')
    try {
      const { error: fallo } = await supabase.from('school_announcements').insert({
        title: titulo.trim(),
        message: mensaje.trim(),
        audience: audiencia,
        author_id: user.id,
      })
      if (fallo) throw fallo
      setTitulo('')
      setMensaje('')
      setAudiencia('all')
      setAviso(t('announcements.published'))
      setVersion((v) => v + 1)
    } catch (fallo) {
      setAviso(t('admin_tools.save_error', { error: fallo instanceof Error ? fallo.message : String(fallo) }))
    } finally {
      setGuardando(false)
    }
  }

  const eliminar = async (comunicado: Comunicado) => {
    if (!window.confirm(t('announcements.confirm_delete', { title: comunicado.title }))) return
    const { error: fallo } = await supabase.from('school_announcements').delete().eq('id', comunicado.id)
    if (fallo) {
      setAviso(t('admin_tools.save_error', { error: fallo.message }))
      return
    }
    setComunicados((lista) => lista.filter((item) => item.id !== comunicado.id))
  }

  const audiencias: Record<Audiencia, string> = {
    all: t('announcements.audience_all'),
    student: t('announcements.audience_students'),
    teacher: t('announcements.audience_teachers'),
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-eduai-deep dark:text-white"><Megaphone className="h-6 w-6" />{t('announcements.title')}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('announcements.description')}</p>
      </header>

      <form onSubmit={(event) => void publicar(event)} className="space-y-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
        <h2 className="text-lg font-bold text-eduai-deep dark:text-white">{t('announcements.new')}</h2>
        <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
          {t('announcements.audience')}
          <select value={audiencia} onChange={(event) => setAudiencia(event.target.value as Audiencia)} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-eduai-surface">
            {(Object.keys(audiencias) as Audiencia[]).map((key) => <option key={key} value={key}>{audiencias[key]}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
          {t('announcements.subject')}
          <input required value={titulo} onChange={(event) => setTitulo(event.target.value)} maxLength={120} placeholder={t('announcements.subject_placeholder')} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal dark:border-gray-600 dark:bg-eduai-surface dark:text-white" />
        </label>
        <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
          {t('announcements.message')}
          <textarea required value={mensaje} onChange={(event) => setMensaje(event.target.value)} maxLength={3000} rows={5} placeholder={t('announcements.message_placeholder')} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal dark:border-gray-600 dark:bg-eduai-surface dark:text-white" />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={guardando || !disponible} className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            <Send className="h-4 w-4" />{guardando ? t('workspace.saving') : t('announcements.publish')}
          </button>
          {aviso && <p role="status" className="text-sm text-gray-600 dark:text-gray-300">{aviso}</p>}
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-eduai-deep dark:text-white">{t('announcements.history')}</h2>
        {cargando ? <p role="status" className="text-sm text-gray-500">{t('admin_tools.loading')}</p>
          : error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{error}</p>
            : comunicados.length === 0 ? <p className="text-sm text-gray-500">{t('announcements.empty')}</p>
              : comunicados.map((comunicado) => (
                <article key={comunicado.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-eduai-deep dark:text-white">{comunicado.title}</p>
                      <p className="mt-1 text-xs text-gray-500">{audiencias[comunicado.audience]} · {new Date(comunicado.created_at).toLocaleString()}</p>
                    </div>
                    <button type="button" onClick={() => void eliminar(comunicado)} aria-label={t('announcements.delete')} title={t('announcements.delete')} className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-2 whitespace-pre-line break-words text-sm text-gray-700 dark:text-gray-200">{comunicado.message}</p>
                </article>
              ))}
      </section>
    </div>
  )
}
