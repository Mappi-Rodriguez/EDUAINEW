const ETIQUETAS_RICAS = 'p|br|strong|b|em|i|u|s|ol|ul|li|h[1-3]|blockquote|pre|span'
const ETIQUETA_ESCAPADA = new RegExp(
  `&(?:amp;)?lt;\\s*\\/?\\s*(?:${ETIQUETAS_RICAS})\\b`,
  'i',
)

export function normalizarContenidoEnriquecido(contenido: string): string {
  let fuente = contenido
  for (let intento = 0; intento < 2 && ETIQUETA_ESCAPADA.test(fuente); intento += 1) {
    const texto = new DOMParser().parseFromString(fuente, 'text/html').body.textContent
    if (!texto || texto === fuente) break
    fuente = texto
  }
  return fuente
}

export function textoPlanoEnriquecido(contenido: string): string {
  const normalizado = normalizarContenidoEnriquecido(contenido)
  return new DOMParser().parseFromString(normalizado, 'text/html').body.textContent || ''
}
