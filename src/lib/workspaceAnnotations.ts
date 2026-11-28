export interface AnotacionWorkspace {
  id: string
  file: string
  page: number
  x: number
  y: number
  text: string
}

export function leerAnotaciones(valor: unknown): AnotacionWorkspace[] {
  if (!Array.isArray(valor) || valor.length > 100) throw new Error('Las anotaciones guardadas no son válidas.')
  const ids = new Set<string>()
  return valor.map((item: unknown) => {
    if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'string'
      || !item.id || item.id.length > 80 || ids.has(item.id)
      || !('file' in item) || typeof item.file !== 'string'
      || !('page' in item) || typeof item.page !== 'number' || !Number.isInteger(item.page) || item.page < 1 || item.page > 9999
      || !('x' in item) || typeof item.x !== 'number' || item.x < 0 || item.x > 1 || !Number.isFinite(item.x)
      || !('y' in item) || typeof item.y !== 'number' || item.y < 0 || item.y > 1 || !Number.isFinite(item.y)
      || !('text' in item) || typeof item.text !== 'string' || item.text.length > 180) {
      throw new Error('Las anotaciones guardadas no son válidas.')
    }
    ids.add(item.id)
    return { id: item.id, file: item.file, page: item.page, x: item.x, y: item.y, text: item.text }
  })
}

export function dibujarAnotaciones(
  ctx: CanvasRenderingContext2D,
  ancho: number,
  alto: number,
  anotaciones: AnotacionWorkspace[],
  seleccion?: string | null,
) {
  for (const nota of anotaciones) {
    const x = Math.min(nota.x, 0.9) * ancho
    const y = Math.min(nota.y, 0.9) * alto
    const anchoCaja = Math.min(ancho * 0.4, ancho - x)
    const altoCaja = Math.min(alto * 0.14, alto - y)
    const margen = ancho * 0.004
    if (seleccion !== undefined) {
      ctx.fillStyle = nota.id === seleccion ? 'rgba(224, 231, 255, 0.85)' : 'rgba(255, 255, 255, 0.75)'
      ctx.fillRect(x, y, anchoCaja, altoCaja)
      ctx.strokeStyle = nota.id === seleccion ? '#4f46e5' : '#a5b4fc'
      ctx.lineWidth = Math.max(1, ancho / 600)
      ctx.strokeRect(x, y, anchoCaja, altoCaja)
    }
    if (!nota.text.trim()) continue
    let tamano = ancho * 0.022
    let lineas: string[] = []
    do {
      ctx.font = `${tamano}px sans-serif`
      lineas = ['']
      for (const caracter of nota.text) {
        const ultimo = lineas.length - 1
        if (lineas[ultimo] && ctx.measureText(lineas[ultimo] + caracter).width > anchoCaja - margen * 2) lineas.push('')
        lineas[lineas.length - 1] += caracter
      }
      if (lineas.length * tamano * 1.25 <= altoCaja - margen * 2) break
      tamano *= 0.9
    } while (tamano > 1)
    ctx.fillStyle = '#173b9a'
    ctx.textBaseline = 'top'
    lineas.forEach((linea, index) => ctx.fillText(linea, x + margen, y + margen + index * tamano * 1.25))
  }
}
