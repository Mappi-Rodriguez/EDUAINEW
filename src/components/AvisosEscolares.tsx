import { useEffect, useState } from 'react'
import { Megaphone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

interface Aviso {
  id: string
  title: string
  message: string
  created_at: string
}

export default function AvisosEscolares() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [avisos, setAvisos] = useState<Aviso[]>([])

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return
    let cancelado = false
    const cargar = async () => {
      try {
        const { data, error } = await supabase
          .from('school_announcements')
          .select('id,title,message,created_at')
          .order('created_at', { ascending: false })
          .limit(3)
        // Si la tabla aún no existe, simplemente no se muestran avisos.
        if (!cancelado && !error) setAvisos((data || []) as Aviso[])
      } catch {
        if (!cancelado) setAvisos([])
      }
    }
    void cargar()
    return () => { cancelado = true }
  }, [user])

  if (!avisos.length) return null

  return (
    <section aria-label={t('announcements.school_notices')} className="space-y-2">
      {avisos.map((aviso) => (
        <article key={aviso.id} className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900 shadow-sm dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-100">
          <Megaphone className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0">
            <p className="font-bold">{aviso.title}</p>
            <p className="mt-1 whitespace-pre-line break-words text-sm">{aviso.message}</p>
            <p className="mt-2 text-xs opacity-75">{new Date(aviso.created_at).toLocaleString()}</p>
          </div>
        </article>
      ))}
    </section>
  )
}
