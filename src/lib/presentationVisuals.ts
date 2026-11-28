import { isPresentationDeck, presentationThemes, type PresentationDeck, type PresentationSlide, type PresentationTheme } from '../../supabase/functions/_shared/presentations'

export function canvasBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('image_encoding_failed')), type, 0.9))
}

function contextFor(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas_unavailable')
  return { canvas, context }
}

export async function preparePresentationImage(file: File): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('invalid_image')
  const image = await createImageBitmap(file)
  try {
    if (image.width * image.height > 40000000) throw new Error('image_too_large')
    const scale = Math.min(1, 1400 / Math.max(image.width, image.height))
    const { canvas, context } = contextFor(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)))
    context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await canvasBlob(canvas, 'image/jpeg')
  } finally { image.close() }
}

export function createTopicIllustration(topic: string, theme: PresentationTheme, index = 0): HTMLCanvasElement {
  const { canvas, context: c } = contextFor(600, 600)
  const colors = presentationThemes[theme]
  const scene = index % 5, variation = Math.floor(index / 5)
  const palette = [`#${colors.accent}`, '#f59e0b', '#38bdf8', '#fb7185', '#34d399', '#a78bfa']
  c.fillStyle = `#${colors.background}`; c.fillRect(0, 0, 600, 600)
  c.strokeStyle = palette[0]; c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round'
  const circle = (x: number, y: number, r: number, fill: string) => {
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill()
  }
  const line = (x: number, y: number, xx: number, yy: number) => { c.beginPath(); c.moveTo(x, y); c.lineTo(xx, yy); c.stroke() }
  const ellipse = (x: number, y: number, rx: number, ry: number, angle: number, fill: string) => {
    c.beginPath(); c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); c.stroke()
  }
  const box = (x: number, y: number, width: number, height: number, fill: string) => {
    c.beginPath(); c.roundRect(x, y, width, height, 18); c.fillStyle = fill; c.fill()
  }
  const label = (value: string, x: number, y: number, size = 38) => {
    c.fillStyle = `#${colors.foreground}`; c.font = `bold ${size}px Arial, sans-serif`
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(value, x, y)
  }
  const arrow = (x: number, y: number, xx: number, yy: number) => {
    const angle = Math.atan2(yy - y, xx - x)
    line(x, y, xx, yy); line(xx, yy, xx - 20 * Math.cos(angle - 0.5), yy - 20 * Math.sin(angle - 0.5))
    line(xx, yy, xx - 20 * Math.cos(angle + 0.5), yy - 20 * Math.sin(angle + 0.5))
  }
  const plant = (x: number, y: number, height: number, leaves: number) => {
    c.strokeStyle = '#059669'; line(x, y, x, y - height)
    for (let i = 0; i < leaves; i++) {
      const direction = i % 2 ? 1 : -1
      ellipse(x + direction * height * 0.18, y - height * (0.25 + i * 0.65 / leaves), height * 0.24, height * 0.09, -direction * 0.5, palette[4])
    }
  }
  circle(300, 300, 245, '#ffffff')
  if (topic === 'dna') {
    if (scene === 0) {
      const count = 10 + variation
      for (let i = 0; i < count; i++) {
        const y = 95 + i * 410 / (count - 1), x = 300 + Math.sin(i * 0.65 + variation * 0.2) * 125
        c.strokeStyle = palette[i % 2 + 1]; line(x, y, 600 - x, y)
        circle(x, y, 12, palette[0]); circle(600 - x, y, 12, palette[3])
        if (i) {
          c.strokeStyle = palette[0]
          const previous = 300 + Math.sin((i - 1) * 0.65 + variation * 0.2) * 125
          line(previous, y - 410 / (count - 1), x, y); line(600 - previous, y - 410 / (count - 1), 600 - x, y)
        }
      }
    } else if (scene === 1) {
      const count = 2 + variation
      c.lineWidth = 22
      for (let i = 0; i < count; i++) {
        const x = 140 + i * 320 / (count - 1), height = 65 + i % 3 * 20
        c.strokeStyle = palette[i % palette.length]
        line(x - 20, 300 - height, x + 20, 300 + height); line(x + 20, 300 - height, x - 20, 300 + height)
      }
    } else if (scene === 2) {
      ellipse(300, 300, 210, 170 + variation * 5, -0.3, '#d1fae5')
      circle(300, 300, 75 + variation * 4, '#c4b5fd')
      for (let i = 0; i < 5 + variation; i++) {
        const angle = i * Math.PI * 2 / (5 + variation)
        circle(300 + Math.cos(angle) * 135, 300 + Math.sin(angle) * 110, 15, palette[i % palette.length])
      }
      label('DNA', 300, 300, 34)
    } else if (scene === 3) {
      const count = 3 + variation
      for (let i = 0; i < count; i++) {
        const x = 115 + i * 370 / (count - 1), y = 230 + i % 2 * 65
        if (i) line(x - 370 / (count - 1), 230 + (i - 1) % 2 * 65, x, y)
        circle(x, y, 17, palette[1]); box(x - 23, y + 38, 46, 65, palette[i % 4 + 1])
        label(['A', 'T', 'C', 'G'][i % 4], x, y + 71, 27)
      }
    } else {
      circle(200, 150, 48, palette[2]); circle(400, 150, 48, palette[3])
      line(248, 150, 352, 150); line(300, 150, 300, 285); line(115, 285, 485, 285)
      for (let i = 0; i < 2 + variation; i++) {
        const x = 115 + i * 370 / (1 + variation)
        line(x, 285, x, 390); circle(x, 420, 26, palette[i % palette.length])
      }
    }
  } else if (topic === 'cells') {
    if (scene < 2) {
      if (scene === 0) ellipse(300, 300, 210, 170 + variation * 4, -0.3, '#a7f3d0')
      else { box(100, 105, 400, 390, '#059669'); box(118, 123, 364, 354, '#d9f99d'); box(145, 145, 170, 270, '#bae6fd') }
      circle(scene === 0 ? 300 : 390, 290, 58, '#c4b5fd')
      for (let i = 0; i < 4 + variation; i++) {
        const angle = i * Math.PI * 2 / (4 + variation)
        ellipse(300 + Math.cos(angle) * 145, 300 + Math.sin(angle) * 112, 25, 12, angle, palette[i % palette.length])
      }
    } else if (scene === 2) {
      ellipse(300, 300, 215, 120 + variation * 6, -0.2, '#fed7aa')
      c.strokeStyle = palette[3]; c.beginPath()
      for (let i = 0; i < 10 + variation * 2; i++) c.lineTo(140 + i * 320 / (9 + variation * 2), 300 + (i % 2 ? 65 : -65))
      c.stroke()
    } else if (scene === 3) {
      const count = 6 + variation
      c.strokeStyle = palette[0]
      for (let i = 0; i < count; i++) {
        const x = 100 + i * 400 / (count - 1)
        circle(x, 220, 16, palette[2]); line(x - 6, 239, x - 6, 282); line(x + 6, 239, x + 6, 282)
        circle(x, 380, 16, palette[3]); line(x - 6, 361, x - 6, 318); line(x + 6, 361, x + 6, 318)
      }
    } else {
      box(190, 450, 250, 32, palette[0]); box(360, 230, 40, 220, palette[0])
      c.save(); c.translate(300, 230); c.rotate(-0.45 + variation * 0.06)
      box(-35, -110, 70, 165, palette[2]); box(-45, -125, 90, 28, palette[0]); c.restore()
      box(160, 380, 200, 20, palette[0]); circle(370, 310, 28, palette[1])
      for (let i = 0; i < 2 + variation; i++) circle(210 + i * 16, 365, 6, palette[3])
    }
  } else if (topic === 'solar-system') {
    if (scene === 0) {
      circle(300, 300, 55, palette[1])
      for (let i = 0; i < 4; i++) {
        c.strokeStyle = '#cbd5e1'; c.lineWidth = 2
        ellipse(300, 300, 95 + i * 44, 70 + i * 44, -0.3, 'transparent')
        const angle = 0.8 + i * 1.7 + variation * 0.45
        circle(300 + Math.cos(angle) * (95 + i * 44), 300 + Math.sin(angle) * (70 + i * 44), 12 + i * 5, palette[i + 1])
      }
    } else if (scene === 1) {
      circle(285, 310, 130, palette[2]); ellipse(255, 280, 46, 75, variation * 0.2, palette[4])
      const angle = -0.6 + variation * 0.5
      circle(285 + Math.cos(angle) * 200, 310 + Math.sin(angle) * 200, 30, '#cbd5e1')
      c.strokeStyle = palette[0]; arrow(135, 145, 250, 110)
    } else if (scene === 2) {
      circle(300, 300, 110 + variation * 4, palette[1])
      ellipse(300, 300, 210, 55, -0.5 + variation * 0.12, 'transparent')
      c.strokeStyle = palette[3]; c.lineWidth = 13
      ellipse(300, 300, 190, 40, -0.5 + variation * 0.12, 'transparent')
    } else if (scene === 3) {
      c.save(); c.translate(300, 280); c.rotate(-0.3 + variation * 0.1)
      ellipse(0, 0, 62, 150, 0, palette[2]); circle(0, -30, 30, palette[0])
      box(-88, 65, 50, 100, palette[3]); box(38, 65, 50, 100, palette[3])
      ellipse(0, 195, 32, 45 + variation * 4, 0, palette[1]); c.restore()
      for (let i = 0; i < 4 + variation; i++) circle(110 + i * 48, 100 + i % 3 * 60, 6, palette[1])
    } else {
      line(300, 300, 210, 470); line(300, 300, 390, 470); line(300, 300, 300, 480)
      c.save(); c.translate(300, 240); c.rotate(-0.5 + variation * 0.08)
      box(-145, -40, 290, 80, palette[0]); box(-165, -53, 35, 106, palette[2]); c.restore()
      circle(440, 130, 25 + variation * 3, palette[1])
    }
  } else if (topic === 'fractions') {
    const denominator = 4 + variation, numerator = Math.min(denominator - 1, scene + 1)
    if (scene === 0) {
      for (let i = 0; i < denominator; i++) {
        c.beginPath(); c.moveTo(300, 275); c.arc(300, 275, 160, i * Math.PI * 2 / denominator, (i + 1) * Math.PI * 2 / denominator)
        c.closePath(); c.fillStyle = i < numerator ? palette[0] : '#e2e8f0'; c.fill(); c.strokeStyle = '#ffffff'; c.stroke()
      }
    } else if (scene === 1) {
      for (let i = 0; i < denominator; i++) box(90 + i * 420 / denominator, 210, 420 / denominator - 5, 135, i < numerator ? palette[3] : '#e2e8f0')
    } else if (scene === 2) {
      for (let i = 0; i < denominator; i++) for (let row = 0; row < 3; row++) box(110 + i * 380 / denominator, 160 + row * 74, 380 / denominator - 5, 65, i < numerator ? palette[2] : '#e2e8f0')
    } else if (scene === 3) {
      arrow(90, 300, 510, 300)
      for (let i = 0; i <= denominator; i++) { const x = 110 + i * 380 / denominator; line(x, 285, x, 315) }
      circle(110 + numerator * 380 / denominator, 300, 18, palette[3]); label('0', 110, 350); label('1', 490, 350)
    } else {
      for (let i = 0; i < 100; i++) box(150 + i % 10 * 30, 120 + Math.floor(i / 10) * 30, 24, 24, i < Math.round(numerator / denominator * 100) ? palette[4] : '#e2e8f0')
    }
    label(`${numerator} / ${denominator}`, 300, 475, 52)
  } else if (topic === 'equations') {
    const solution = 2 + variation
    if (scene === 0) {
      label(`2x + 4 = ${2 * solution + 4}`, 300, 190, 45); label(`x = ${solution}`, 300, 300, 58)
      c.strokeStyle = palette[1]; line(150, 390, 450, 390)
    } else if (scene === 1) {
      arrow(95, 310, 505, 310)
      for (let i = 0; i <= 8; i++) { line(120 + i * 45, 295, 120 + i * 45, 325); label(String(i), 120 + i * 45, 365, 25) }
      circle(120 + solution * 45, 265, 22, palette[3]); label(`x = ${solution}`, 300, 175)
    } else if (scene === 2) {
      box(80, 240, 110, 120, palette[2]); box(240, 240, 120, 120, palette[1]); box(410, 240, 110, 120, palette[4])
      label(String(solution), 135, 300); label('+ 3', 300, 300); label(String(solution + 3), 465, 300)
      arrow(195, 300, 230, 300); arrow(365, 300, 400, 300)
    } else if (scene === 3) {
      box(90, 230, 100, 100, palette[5]); label('x', 140, 280, 60)
      label('+', 225, 280, 45)
      for (let i = 0; i < solution; i++) circle(290 + i % 3 * 45, 245 + Math.floor(i / 3) * 65, 18, palette[1])
      label(`x + ${solution}`, 300, 430, 50)
    } else {
      line(115, 450, 490, 450); arrow(140, 470, 140, 115)
      c.strokeStyle = palette[3]; line(140, 450, 460, 450 - solution * 40)
      circle(300, 450 - solution * 20, 14, palette[0]); label(`y = ${solution}x`, 340, 125)
    }
  } else if (topic === 'geometry') {
    const size = 130 + variation * 15
    if (scene === 0) {
      c.beginPath(); c.moveTo(120, 430); c.lineTo(470, 430); c.lineTo(470, 430 - size * 1.6); c.closePath()
      c.fillStyle = '#bfdbfe'; c.fill(); c.stroke(); label('b', 300, 475); label('h', 510, 300)
    } else if (scene === 1) {
      box(100, 170, 400, size, palette[2]); label('b', 300, 150); label('h', 530, 170 + size / 2); label('A = b × h', 300, 460)
    } else if (scene === 2) {
      circle(300, 285, size, palette[5]); arrow(300, 285, 300 + size, 285); label('r', 300 + size / 2, 255); label('A = πr²', 300, 510)
    } else if (scene === 3) {
      const sides = 5 + variation
      c.beginPath()
      for (let i = 0; i < sides; i++) { const angle = i * Math.PI * 2 / sides - Math.PI / 2; c.lineTo(300 + Math.cos(angle) * 180, 285 + Math.sin(angle) * 180) }
      c.closePath(); c.fillStyle = '#fed7aa'; c.fill(); c.stroke(); label(`P = ${sides} × l`, 300, 510)
    } else {
      for (let y = 0; y < 3 + variation; y++) for (let x = 0; x < 5; x++) box(145 + x * 64, 110 + y * 44, 55, 36, palette[(x + y) % palette.length])
      label(`5 × ${3 + variation}`, 300, 510)
    }
  } else if (['water', 'climate'].includes(topic)) {
    if (scene === 0) {
      circle(415, 170, 55, palette[1])
      circle(230, 230, 65, '#bae6fd'); circle(300, 200, 80, '#bae6fd'); circle(365, 240, 60, '#bae6fd')
      c.strokeStyle = palette[2]
      for (let i = 0; i < 4 + variation; i++) line(140 + i * 320 / (3 + variation), 335, 125 + i * 320 / (3 + variation), 395)
      ellipse(300, 465, 170, 25, 0, '#bae6fd')
    } else if (scene === 1) {
      box(100, 360, 400, 100, palette[2]); circle(420, 160, 60, palette[1])
      c.strokeStyle = palette[3]
      for (let i = 0; i < 3 + variation; i++) arrow(145 + i * 310 / (2 + variation), 330, 165 + i * 310 / (2 + variation), 235)
    } else if (scene === 2) {
      c.beginPath(); c.moveTo(80, 430); c.lineTo(255, 140 - variation * 8); c.lineTo(460, 430); c.closePath(); c.fillStyle = '#a7f3d0'; c.fill()
      c.strokeStyle = palette[2]; c.lineWidth = 18; c.beginPath(); c.moveTo(255, 180); c.bezierCurveTo(170, 300, 400, 320, 290, 490); c.stroke()
    } else if (scene === 3) {
      box(260, 100, 80, 330, '#e2e8f0'); box(283, 270 - variation * 22, 34, 160 + variation * 22, palette[3])
      circle(300, 430, 60, palette[3]); circle(440, 160, 44 + variation * 3, palette[1])
    } else {
      circle(300, 300, 145, palette[2])
      ellipse(255, 255, 50, 80, variation * 0.15, palette[4]); ellipse(360, 350, 60, 35, -0.4, palette[4])
      c.strokeStyle = palette[3]; arrow(110, 210, 155, 145); arrow(445, 450, 500, 370)
    }
  } else if (['photosynthesis', 'ecosystems'].includes(topic)) {
    if (scene === 0) {
      circle(430, 130, 52, palette[1]); plant(300, 470, 290, 4 + variation)
    } else if (scene === 1) {
      for (let i = 0; i < 3 + variation; i++) {
        const x = 120 + i * 360 / (2 + variation), height = 150 + i % 3 * 50
        c.strokeStyle = '#92400e'; c.lineWidth = 12; line(x, 450, x, 450 - height); circle(x, 450 - height, 50, palette[i % 2 ? 4 : 0])
      }
    } else if (scene === 2) {
      ellipse(300, 355, 210, 100 + variation * 5, 0, '#bae6fd')
      for (let i = 0; i < 2 + variation; i++) ellipse(200 + i * 210 / (1 + variation), 340 + i % 2 * 45, 24, 12, 0, palette[i % palette.length])
      plant(135, 335, 140, 4)
    } else if (scene === 3) {
      plant(135, 360, 140 + variation * 10, 4); circle(300, 300, 32, palette[1]); ellipse(450, 285, 50, 30, -0.3, palette[3])
      c.strokeStyle = palette[0]; arrow(200, 300, 245, 300); arrow(350, 300, 385, 300)
      label('CO₂', 140, 465, 32); label('O₂', 460, 465, 32)
    } else {
      box(100, 360, 400, 140, '#fed7aa'); plant(300, 360, 220, 4 + variation)
      c.strokeStyle = '#92400e'
      for (let i = 0; i < 3 + variation; i++) line(300, 360, 175 + i * 250 / (2 + variation), 465)
      c.strokeStyle = palette[2]; arrow(140, 300, 200, 230); c.strokeStyle = palette[1]; arrow(450, 150, 375, 225)
    }
  } else {
    if (scene === 0) {
      box(130, 280, 150 + variation * 12, 120, palette[2]); line(95, 415, 510, 415)
      c.strokeStyle = palette[3]; arrow(320, 330, 420 + variation * 14, 330); label('F = ma', 300, 170, 52)
    } else if (scene === 1) {
      line(300, 220, 300, 450); line(200, 460, 400, 460)
      c.save(); c.translate(300, 250); c.rotate(variation * 0.06)
      line(-180, 0, 180, 0); line(-150, 0, -150, 90); line(150, 0, 150, 90)
      box(-190, 90, 80, 50, palette[2]); box(110, 90, 80, 50 + variation * 8, palette[3]); c.restore()
    } else if (scene === 2) {
      line(140, 120, 460, 120)
      const angle = -0.6 + variation * 0.2
      const x = 300 + Math.sin(angle) * 285, y = 130 + Math.cos(angle) * 285
      line(300, 120, x, y); circle(x, y, 45, palette[1]); circle(300, 120, 12, palette[0])
    } else if (scene === 3) {
      c.beginPath(); c.moveTo(110, 440); c.lineTo(480, 440); c.lineTo(480, 200 - variation * 12); c.closePath(); c.fillStyle = '#c4b5fd'; c.fill()
      c.save(); c.translate(300, 300 - variation * 8); c.rotate(-0.55); box(-50, -65, 100, 100, palette[1]); c.restore()
      c.strokeStyle = palette[3]; arrow(220, 280, 140, 360)
    } else {
      c.strokeStyle = palette[0]; line(140, 180, 460, 180); line(140, 180, 140, 440); line(140, 440, 460, 440); line(460, 440, 460, 180)
      box(95, 270, 90, 120, palette[2]); label('+', 140, 300); label('−', 140, 355)
      circle(460, 275, 55 + variation * 3, palette[1]); box(430, 335, 60, 25, palette[0])
    }
  }
  return canvas
}

function wrapped(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.trim().split(/\s+/)) {
    if (context.measureText(word).width > maxWidth) {
      if (line) { lines.push(line); line = '' }
      for (const char of word) {
        if (context.measureText(line + char).width > maxWidth && line) { lines.push(line); line = '' }
        line += char
      }
    } else if (line && context.measureText(`${line} ${word}`).width > maxWidth) {
      lines.push(line); line = word
    } else line = line ? `${line} ${word}` : word
  }
  lines.push(line)
  return lines
}

function fitText(c: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, height: number, size: number, bold = false) {
  let lines: string[] = []
  while (size >= 10) {
    c.font = `${bold ? 'bold ' : ''}${size}px Arial, sans-serif`
    lines = wrapped(c, text, width)
    if (lines.length * size * 1.25 <= height) break
    size--
  }
  if (lines.length * size * 1.25 > height) throw new Error('slide_text_overflow')
  c.textAlign = 'left'; c.textBaseline = 'top'
  lines.forEach((line, index) => c.fillText(line, x, y + index * size * 1.25))
}

export function drawPresentationSlide(
  canvas: HTMLCanvasElement, slide: PresentationSlide, theme: PresentationTheme,
  index: number, total: number, image: CanvasImageSource,
) {
  canvas.width = 1600; canvas.height = 900
  const c = canvas.getContext('2d')
  if (!c) throw new Error('canvas_unavailable')
  const colors = presentationThemes[theme]
  const dark = theme === 'violet' || theme === 'midnight'
  c.fillStyle = dark ? `#${colors.foreground}` : `#${colors.background}`; c.fillRect(0, 0, 1600, 900)
  const card = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, 28); c.fill()
  }
  c.globalAlpha = 0.12; c.fillStyle = `#${colors.accent}`; c.beginPath(); c.arc(1490, 70, 350, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1
  c.fillStyle = dark ? `#${colors.background}` : `#${colors.accent}`
  fitText(c, 'EDUAI  /  KORA', 75, 45, 600, 40, 22, true)
  const titleColor = dark ? '#ffffff' : `#${colors.foreground}`
  const cards = theme === 'forest'
  c.fillStyle = titleColor
  fitText(c, slide.title, 75, 120, cards ? 1450 : 850, cards ? 145 : 190, 56, true)
  const imageBox = cards ? { x: 1030, y: 295, w: 490, h: 490 } : { x: 1030, y: 210, w: 490, h: 490 }
  card(imageBox.x - 12, imageBox.y - 12, imageBox.w + 24, imageBox.h + 24, '#ffffff')
  c.save(); c.beginPath(); c.roundRect(imageBox.x, imageBox.y, imageBox.w, imageBox.h, 24); c.clip()
  const size = image instanceof HTMLCanvasElement ? { width: image.width, height: image.height }
    : image instanceof ImageBitmap ? { width: image.width, height: image.height } : null
  if (!size) throw new Error('invalid_slide_image')
  const scale = Math.min(imageBox.w / size.width, imageBox.h / size.height)
  c.drawImage(image, imageBox.x + (imageBox.w - size.width * scale) / 2, imageBox.y + (imageBox.h - size.height * scale) / 2, size.width * scale, size.height * scale)
  c.restore()
  slide.bullets.forEach((bullet, bulletIndex) => {
    const y = (cards ? 300 : 350) + bulletIndex * 142
    const accent = [colors.accent, 'C2410C', '0E7490'][bulletIndex]
    card(75, y, 880, 122, '#ffffff')
    card(75, y + 22, 6, 78, `#${accent}`)
    card(91, y + 20, 58, 58, `#${colors.background}`)
    c.fillStyle = `#${accent}`; fitText(c, `${bulletIndex + 1}`.padStart(2, '0'), 102, y + 35, 44, 40, 24, true)
    c.fillStyle = `#${colors.foreground}`; fitText(c, bullet, 175, y + 20, 750, 88, 30)
  })
  c.fillStyle = dark ? `#${colors.background}` : `#${colors.accent}`
  fitText(c, `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, 1380, 825, 150, 35, 24, true)
  c.fillStyle = `#${colors.accent}`; c.fillRect(75, 830, 90 + ((index + 1) / total) * 600, 6)
}

export async function createPresentationPdf(
  deck: PresentationDeck, theme: PresentationTheme,
  getImage: (slide: PresentationSlide, index: number) => Promise<HTMLCanvasElement | ImageBitmap>,
) {
  if (!isPresentationDeck(deck)) throw new Error('invalid_presentation')
  const { PDFDocument } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  pdf.setTitle(deck.title); pdf.setAuthor('EDUAI')
  const canvas = document.createElement('canvas')
  for (let index = 0; index < deck.slides.length; index++) {
    const image = await getImage(deck.slides[index], index)
    try { drawPresentationSlide(canvas, deck.slides[index], theme, index, deck.slides.length, image) }
    finally { if (image instanceof ImageBitmap) image.close() }
    const png = await pdf.embedPng(await (await canvasBlob(canvas)).arrayBuffer())
    const page = pdf.addPage([960, 540])
    page.drawImage(png, { x: 0, y: 0, width: 960, height: 540 })
  }
  return pdf.save()
}
