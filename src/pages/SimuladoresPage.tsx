import { Beaker, ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const noBookUrl = 'https://chemistry-en.nobook.com/chemical/new?moduleId=9'

export default function SimuladoresPage() {
  const { t } = useTranslation()

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-white dark:bg-eduai-surface">
      <header className="flex shrink-0 items-center justify-between gap-3 bg-eduai-deep px-4 py-2 text-white sm:px-6">
        <h1 className="flex items-center gap-2 text-sm font-bold"><Beaker className="h-5 w-5" />NoBook</h1>
        <a href={noBookUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-blue-100 hover:bg-white/10">
          <ExternalLink className="h-4 w-4" />{t('simulators.open_original')}
        </a>
      </header>
      <iframe src={noBookUrl} title={`NoBook · ${t('simulators.title')}`}
        allow="fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
        className="min-h-0 w-full flex-1 border-0" />
    </section>
  )
}
