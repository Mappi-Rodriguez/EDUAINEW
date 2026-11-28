import { presentationTopics as plusAiTopics, isRecord } from './presentations.ts'
export { plusAiTopics, isRecord }

export type PlusAiLanguage = 'es' | 'en'
export type PlusAiStatus = 'starting' | 'processing' | 'generated' | 'failed' | 'unknown'
export interface PlusAiJob {
  id: string
  topic_id: string
  language: PlusAiLanguage
  slide_count: number
  status: PlusAiStatus
  slides: string[] | null
  download_url: string | null
  error_code: string | null
  created_at: string
}

export function isPlusAiJob(value: unknown): value is PlusAiJob {
  return isRecord(value) && typeof value.id === 'string'
    && plusAiTopics.some(topic => topic.id === value.topic_id)
    && (value.language === 'es' || value.language === 'en')
    && Number.isInteger(value.slide_count) && Number(value.slide_count) >= 1 && Number(value.slide_count) <= 30
    && ['starting', 'processing', 'generated', 'failed', 'unknown'].includes(String(value.status))
    && (value.slides === null || (Array.isArray(value.slides) && value.slides.every(slide => typeof slide === 'string')))
    && (value.download_url === null || (typeof value.download_url === 'string' && isPlusAiDownload(value.download_url)))
    && (value.error_code === null || typeof value.error_code === 'string')
    && typeof value.created_at === 'string'
}

export function isPlusAiDownload(input: string): boolean {
  try {
    const url = new URL(input)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && ['d2q8qai8hhcosn.cloudfront.net', 'media.plusdocs.com'].includes(url.hostname)
      && url.pathname.endsWith('.pptx') && !url.hash
  } catch {
    return false
  }
}

export function plusAiProviderId(input: unknown): string | null {
  if (!isRecord(input) || typeof input.pollingUrl !== 'string') return null
  try {
    const url = new URL(input.pollingUrl)
    const match = url.pathname.match(/^\/r\/v0\/presentation\/([a-zA-Z0-9_-]{1,128})$/)
    if (url.origin !== 'https://api.plusdocs.com' || url.username || url.password || url.search || url.hash || !match) return null
    if (input.id !== undefined && input.id !== match[1]) return null
    return match[1]
  } catch {
    return null
  }
}
