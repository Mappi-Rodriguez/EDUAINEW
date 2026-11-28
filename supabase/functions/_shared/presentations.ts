export const presentationTopics = [
  { id: 'cells', es: 'La célula y sus partes', en: 'Cells and their parts' },
  { id: 'dna', es: 'ADN y herencia genética', en: 'DNA and genetic inheritance' },
  { id: 'ecosystems', es: 'Ecosistemas y biodiversidad', en: 'Ecosystems and biodiversity' },
  { id: 'photosynthesis', es: 'La fotosíntesis', en: 'Photosynthesis' },
  { id: 'fractions', es: 'Fracciones y porcentajes', en: 'Fractions and percentages' },
  { id: 'equations', es: 'Ecuaciones de primer grado', en: 'Linear equations' },
  { id: 'geometry', es: 'Áreas y perímetros', en: 'Areas and perimeters' },
  { id: 'newton', es: 'Las leyes de Newton', en: "Newton's laws" },
  { id: 'energy', es: 'Energía y trabajo', en: 'Energy and work' },
  { id: 'solar-system', es: 'El sistema solar', en: 'The solar system' },
  { id: 'climate', es: 'Cambio climático', en: 'Climate change' },
  { id: 'water', es: 'El ciclo del agua', en: 'The water cycle' },
] as const

export const presentationThemes = {
  blue: { background: 'EFF6FF', accent: '2563EB', foreground: '172554' },
  violet: { background: 'F5F3FF', accent: '7C3AED', foreground: '2E1065' },
  forest: { background: 'ECFDF5', accent: '059669', foreground: '064E3B' },
  ocean: { background: 'ECFEFF', accent: '0E7490', foreground: '164E63' },
  sunset: { background: 'FFF7ED', accent: 'C2410C', foreground: '7C2D12' },
  rose: { background: 'FFF1F2', accent: 'BE185D', foreground: '831843' },
  gold: { background: 'FFFBEB', accent: 'A16207', foreground: '713F12' },
  midnight: { background: 'F1F5F9', accent: '475569', foreground: '0F172A' },
} as const
export type PresentationTheme = keyof typeof presentationThemes
export interface PresentationSlide { title: string; bullets: string[]; image_path?: string }
export interface PresentationDeck { title: string; slides: PresentationSlide[] }
export interface TeacherPresentation {
  id: string
  topic_id: string
  language: 'es' | 'en'
  slide_count: number
  status: 'pending' | 'completed' | 'failed'
  deck: PresentationDeck | null
  theme: PresentationTheme
  version: number
  error_code: string | null
  created_at: string
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && Array.from(value).length <= max

export function isPresentationTheme(value: unknown): value is PresentationTheme {
  return typeof value === 'string' && Object.hasOwn(presentationThemes, value)
}

export function isPresentationImagePath(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/presentations\/[0-9a-f-]{36}\.jpg$/i.test(value)
}

export function isPresentationDeck(value: unknown, count?: number): value is PresentationDeck {
  return isRecord(value) && Object.keys(value).every(key => key === 'title' || key === 'slides')
    && text(value.title, 100) && Array.isArray(value.slides)
    && value.slides.length >= 1 && value.slides.length <= 30 && (count === undefined || value.slides.length === count)
    && value.slides.every(slide => isRecord(slide) && Object.keys(slide).every(key => key === 'title' || key === 'bullets' || key === 'image_path')
      && text(slide.title, 80) && Array.isArray(slide.bullets) && slide.bullets.length >= 1 && slide.bullets.length <= 3
      && slide.bullets.every(bullet => text(bullet, 160))
      && (slide.image_path === undefined || isPresentationImagePath(slide.image_path)))
}

export function isTeacherPresentation(value: unknown): value is TeacherPresentation {
  return isRecord(value) && typeof value.id === 'string'
    && presentationTopics.some(topic => topic.id === value.topic_id)
    && (value.language === 'es' || value.language === 'en')
    && Number.isInteger(value.slide_count) && Number(value.slide_count) >= 1 && Number(value.slide_count) <= 30
    && ['pending', 'completed', 'failed'].includes(String(value.status))
    && (value.status === 'completed' ? isPresentationDeck(value.deck, Number(value.slide_count)) : value.deck === null)
    && isPresentationTheme(value.theme)
    && Number.isInteger(value.version) && Number(value.version) >= 0
    && (value.error_code === null || typeof value.error_code === 'string')
    && typeof value.created_at === 'string' && Number.isFinite(Date.parse(value.created_at))
}
