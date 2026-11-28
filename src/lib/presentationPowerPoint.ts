import PptxGenJS from 'pptxgenjs'
import { isPresentationDeck, presentationThemes, type PresentationDeck, type PresentationTheme } from '../../supabase/functions/_shared/presentations'

export function createPresentationPowerPoint(deck: PresentationDeck, theme: PresentationTheme, images: string[] = []) {
  if (!isPresentationDeck(deck) || !Object.hasOwn(presentationThemes, theme)) throw new Error('invalid_presentation')
  const colors = presentationThemes[theme]
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = deck.title
  pptx.author = 'EDUAI'
  pptx.subject = 'Educational presentation'
  pptx.theme = { headFontFace: 'Aptos Display', bodyFontFace: 'Aptos' }
  deck.slides.forEach((item, index) => {
    const slide = pptx.addSlide()
    slide.background = { color: colors.background }
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.2, h: 7.5, fill: { color: colors.accent }, line: { color: colors.accent } })
    slide.addText('EDUAI', { x: 0.75, y: 0.4, w: 4, h: 0.35, fontSize: 12, bold: true, color: colors.accent, margin: 0 })
    slide.addText(item.title, { x: 0.75, y: 1.05, w: 11.75, h: 1.25, fontSize: 32, bold: true, color: colors.foreground, margin: 0, breakLine: false, fit: 'shrink' })
    const illustrated = Boolean(images[index])
    if (illustrated) slide.addImage({ data: images[index], x: 8.6, y: 2.5, w: 4, h: 4 })
    item.bullets.forEach((bullet, bulletIndex) => {
      const y = 2.65 + bulletIndex * 1.18
      slide.addShape(pptx.ShapeType.roundRect, { x: 0.75, y, w: illustrated ? 7.5 : 11.75, h: 1.02, rectRadius: 0.12, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF' } })
      slide.addText(`${bulletIndex + 1}`, { x: 1, y: y + 0.2, w: 0.5, h: 0.6, fontSize: 23, bold: true, color: colors.accent, margin: 0, align: 'center', valign: 'middle' })
      slide.addText(bullet, { x: 1.75, y: y + 0.12, w: illustrated ? 6.1 : 10.35, h: 0.78, fontSize: 20, color: colors.foreground, margin: 0, valign: 'middle', fit: 'shrink' })
    })
    slide.addText(`${index + 1} / ${deck.slides.length}`, { x: 11.5, y: 6.9, w: 1, h: 0.3, fontSize: 12, color: colors.accent, align: 'right', margin: 0 })
  })
  return pptx
}
