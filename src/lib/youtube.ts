export function extraerRecursoYoutube(entrada: string): { id: string; esPlaylist: boolean } | null {
  try {
    const url = new URL(/^https?:\/\//i.test(entrada) ? entrada : `https://${entrada}`)
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    if (!['http:', 'https:'].includes(url.protocol)
      || !['youtube.com', 'm.youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) return null
    const partes = url.pathname.split('/').filter(Boolean)
    const video = host === 'youtu.be' ? partes[0]
      : url.searchParams.get('v') || (['embed', 'shorts', 'live', 'v'].includes(partes[0]) ? partes[1] : undefined)
    if (video && /^[\w-]{11}$/.test(video)) return { id: video, esPlaylist: false }
    const lista = url.searchParams.get('list')
    return lista && /^[\w-]+$/.test(lista) ? { id: lista, esPlaylist: true } : null
  } catch {
    return null
  }
}

export function urlRecursoYoutube(id: string, esPlaylist: boolean): string {
  return esPlaylist
    ? `https://www.youtube.com/playlist?list=${encodeURIComponent(id)}`
    : `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`
}
