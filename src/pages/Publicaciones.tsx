import { useTranslation } from 'react-i18next'

export default function Publicaciones() {
  const { t } = useTranslation()
  return (
    <div className="p-8 max-w-4xl mx-auto text-center">
      <h1 className="text-3xl font-bold text-eduai-deep mb-4">{t('posts.title')}</h1>
      <p className="text-gray-500">{t('posts.under_construction')}</p>
    </div>
  )
}