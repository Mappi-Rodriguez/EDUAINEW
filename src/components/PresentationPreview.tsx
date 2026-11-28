import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { drawPresentationSlide } from '../lib/presentationVisuals'
import type { PresentationSlide, PresentationTheme } from '../../supabase/functions/_shared/presentations'

export default function PresentationPreview({ slide, theme, index, total, getImage }: {
  slide: PresentationSlide; theme: PresentationTheme; index: number; total: number
  getImage: (slide: PresentationSlide, index: number) => Promise<HTMLCanvasElement | ImageBitmap>
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    if (ref.current) ref.current.getContext('2d')?.clearRect(0, 0, ref.current.width, ref.current.height)
    void (async () => {
      try {
        const image = await getImage(slide, index)
        try {
          if (live && ref.current) {
            drawPresentationSlide(ref.current, slide, theme, index, total, image)
            setError('')
          }
        } finally { if (image instanceof ImageBitmap) image.close() }
      } catch {
        console.error('Presentations: preview could not be rendered')
        if (live) setError(t('slide_studio.errors.image_unavailable'))
      }
    })()
    return () => { live = false }
  }, [getImage, slide, theme, index, total, t])
  return <div className="space-y-2">
    <canvas ref={ref} width={1600} height={900} role="img" aria-label={`${t('slide_studio.preview')}: ${slide.title}. ${slide.bullets.join(' ')}`} className={`aspect-video w-full rounded-2xl shadow-lg ${error ? 'hidden' : ''}`} />
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
  </div>
}
