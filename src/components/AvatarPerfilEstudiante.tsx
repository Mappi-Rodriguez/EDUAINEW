import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Camera, ImagePlus, Loader2, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'

const AREA_RECORTE = 260
const TAMANO_SALIDA = 512
const ZOOM_MINIMO = 1
const ZOOM_MAXIMO = 4
const PESO_MAXIMO_BYTES = 10 * 1024 * 1024
const TIPOS_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

interface Encuadre {
  zoom: number
  x: number
  y: number
}

interface ImagenCargada {
  url: string
  ancho: number
  alto: number
}

function escalaBase(imagen: ImagenCargada) {
  return Math.max(AREA_RECORTE / imagen.ancho, AREA_RECORTE / imagen.alto)
}

function limitarEncuadre(imagen: ImagenCargada, encuadre: Encuadre): Encuadre {
  const zoom = Math.min(ZOOM_MAXIMO, Math.max(ZOOM_MINIMO, encuadre.zoom))
  const escala = escalaBase(imagen) * zoom
  const maxX = Math.max(0, (imagen.ancho * escala - AREA_RECORTE) / 2)
  const maxY = Math.max(0, (imagen.alto * escala - AREA_RECORTE) / 2)
  return {
    zoom,
    x: Math.min(maxX, Math.max(-maxX, encuadre.x)),
    y: Math.min(maxY, Math.max(-maxY, encuadre.y)),
  }
}

export default function AvatarPerfilEstudiante() {
  const { t } = useTranslation()
  const { user, updateAvatar } = useAuth()
  const inputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [imagen, setImagen] = useState<ImagenCargada | null>(null)
  const [encuadre, setEncuadre] = useState<Encuadre>({ zoom: 1, x: 0, y: 0 })
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [fotoConError, setFotoConError] = useState(false)
  const arrastre = useRef<{ id: number; x: number; y: number; inicio: Encuadre } | null>(null)

  const fotoActual = user?.avatarUrl && !fotoConError ? user.avatarUrl : undefined
  const iniciales = `${user?.nombre?.[0] || ''}${user?.apellido?.[0] || ''}`.toUpperCase() || '?'

  useEffect(() => { setFotoConError(false) }, [user?.avatarUrl])

  useEffect(() => {
    if (!mensaje || mensaje.tipo === 'error') return
    const temporizador = window.setTimeout(() => setMensaje(null), 4000)
    return () => window.clearTimeout(temporizador)
  }, [mensaje])

  useEffect(() => {
    if (!menuAbierto) return
    const cerrar = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuAbierto(false)
    }
    document.addEventListener('mousedown', cerrar)
    return () => document.removeEventListener('mousedown', cerrar)
  }, [menuAbierto])

  const cerrarEditor = useCallback(() => {
    if (guardando) return
    setImagen((actual) => {
      if (actual) URL.revokeObjectURL(actual.url)
      return null
    })
  }, [guardando])

  useEffect(() => {
    if (!imagen) return
    const alPresionarTecla = (event: KeyboardEvent) => { if (event.key === 'Escape') cerrarEditor() }
    window.addEventListener('keydown', alPresionarTecla)
    return () => window.removeEventListener('keydown', alPresionarTecla)
  }, [imagen, cerrarEditor])

  if (!user) return null

  const abrirSelector = () => {
    setMenuAbierto(false)
    inputRef.current?.click()
  }

  const alPresionarCamara = () => {
    if (user.avatarPath) setMenuAbierto((abierto) => !abierto)
    else abrirSelector()
  }

  const alSeleccionarArchivo = (event: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = event.target.files?.[0]
    event.target.value = ''
    if (!archivo) return
    if (!TIPOS_PERMITIDOS.includes(archivo.type)) {
      setMensaje({ tipo: 'error', texto: t('profile.photo_invalid_type') })
      return
    }
    if (archivo.size > PESO_MAXIMO_BYTES) {
      setMensaje({ tipo: 'error', texto: t('profile.photo_too_large') })
      return
    }

    const url = URL.createObjectURL(archivo)
    const elemento = new Image()
    elemento.onload = () => {
      setMensaje(null)
      setEncuadre({ zoom: 1, x: 0, y: 0 })
      setImagen({ url, ancho: elemento.naturalWidth, alto: elemento.naturalHeight })
    }
    elemento.onerror = () => {
      URL.revokeObjectURL(url)
      setMensaje({ tipo: 'error', texto: t('profile.photo_unreadable') })
    }
    elemento.src = url
  }

  const cambiarZoom = (zoom: number) => {
    if (!imagen) return
    setEncuadre((actual) => limitarEncuadre(imagen, { ...actual, zoom }))
  }

  const iniciarArrastre = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    arrastre.current = { id: event.pointerId, x: event.clientX, y: event.clientY, inicio: encuadre }
  }

  const moverArrastre = (event: ReactPointerEvent<HTMLDivElement>) => {
    const estado = arrastre.current
    if (!imagen || !estado || estado.id !== event.pointerId) return
    setEncuadre(limitarEncuadre(imagen, {
      zoom: estado.inicio.zoom,
      x: estado.inicio.x + event.clientX - estado.x,
      y: estado.inicio.y + event.clientY - estado.y,
    }))
  }

  const terminarArrastre = () => { arrastre.current = null }

  const moverConTeclado = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!imagen) return
    const pasos: Record<string, [number, number]> = {
      ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10],
    }
    const paso = pasos[event.key]
    if (paso) {
      event.preventDefault()
      setEncuadre((actual) => limitarEncuadre(imagen, { ...actual, x: actual.x + paso[0], y: actual.y + paso[1] }))
    } else if (event.key === '+' || event.key === '=') {
      cambiarZoom(encuadre.zoom + 0.1)
    } else if (event.key === '-') {
      cambiarZoom(encuadre.zoom - 0.1)
    }
  }

  const generarRecorte = (): Promise<Blob> => new Promise((resolve, reject) => {
    if (!imagen) return reject(new Error('no-image'))
    const elemento = new Image()
    elemento.onload = () => {
      const lienzo = document.createElement('canvas')
      lienzo.width = TAMANO_SALIDA
      lienzo.height = TAMANO_SALIDA
      const contexto = lienzo.getContext('2d')
      if (!contexto) return reject(new Error('no-canvas'))
      const factor = TAMANO_SALIDA / AREA_RECORTE
      const escala = escalaBase(imagen) * encuadre.zoom
      const ancho = imagen.ancho * escala
      const alto = imagen.alto * escala
      contexto.fillStyle = '#ffffff'
      contexto.fillRect(0, 0, TAMANO_SALIDA, TAMANO_SALIDA)
      contexto.imageSmoothingQuality = 'high'
      contexto.drawImage(
        elemento,
        (AREA_RECORTE / 2 + encuadre.x - ancho / 2) * factor,
        (AREA_RECORTE / 2 + encuadre.y - alto / 2) * factor,
        ancho * factor,
        alto * factor,
      )
      lienzo.toBlob((blob) => blob ? resolve(blob) : reject(new Error('no-blob')), 'image/jpeg', 0.9)
    }
    elemento.onerror = () => reject(new Error('no-image'))
    elemento.src = imagen.url
  })

  const guardarFotografia = async () => {
    setGuardando(true)
    try {
      const recorte = await generarRecorte()
      const resultado = await updateAvatar(recorte)
      if (!resultado.success) {
        setMensaje({ tipo: 'error', texto: resultado.message })
        return
      }
      setMensaje({ tipo: 'ok', texto: t('profile.photo_saved') })
      setGuardando(false)
      setImagen((actual) => {
        if (actual) URL.revokeObjectURL(actual.url)
        return null
      })
    } catch {
      setMensaje({ tipo: 'error', texto: t('profile.photo_process_error') })
    } finally {
      setGuardando(false)
    }
  }

  const eliminarFotografia = async () => {
    setMenuAbierto(false)
    if (!window.confirm(t('profile.photo_delete_confirm'))) return
    setGuardando(true)
    const resultado = await updateAvatar(null)
    setGuardando(false)
    setMensaje({ tipo: resultado.success ? 'ok' : 'error', texto: resultado.success ? t('profile.photo_deleted') : resultado.message })
  }

  const vistaImagen = (tamano: number) => {
    if (!imagen) return null
    const factor = tamano / AREA_RECORTE
    const escala = escalaBase(imagen) * encuadre.zoom * factor
    return (
      <img
        src={imagen.url}
        alt=""
        draggable={false}
        className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
        style={{
          width: imagen.ancho * escala,
          height: imagen.alto * escala,
          transform: `translate(calc(-50% + ${encuadre.x * factor}px), calc(-50% + ${encuadre.y * factor}px))`,
        }}
      />
    )
  }

  return (
    <>
      <div ref={menuRef} className="group relative h-24 w-24 shrink-0">
        <div className="absolute -inset-1 rounded-full bg-gradient-to-tr from-eduai-primary via-indigo-500 to-purple-500 opacity-60 blur-md transition duration-300 group-hover:opacity-90" aria-hidden="true" />
        <div className="relative h-full w-full rounded-full bg-gradient-to-tr from-eduai-primary via-indigo-500 to-purple-500 p-[3px] shadow-lg shadow-indigo-500/25 transition duration-300 group-hover:scale-[1.03]">
          <div className="h-full w-full overflow-hidden rounded-full border-2 border-white bg-white dark:border-eduai-surface dark:bg-eduai-surface">
            {fotoActual ? (
              <img
                src={fotoActual}
                alt={t('profile.avatar')}
                onError={() => setFotoConError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-eduai-primary text-3xl font-bold text-white" aria-label={t('profile.avatar')}>
                {iniciales}
              </div>
            )}
          </div>
          {guardando && !imagen && (
            <div className="absolute inset-[3px] flex items-center justify-center rounded-full bg-black/40">
              <Loader2 className="h-6 w-6 animate-spin text-white" />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={alPresionarCamara}
          disabled={guardando}
          aria-label={user.avatarPath ? t('profile.photo_options') : t('profile.photo_upload')}
          aria-haspopup={user.avatarPath ? 'menu' : undefined}
          aria-expanded={user.avatarPath ? menuAbierto : undefined}
          title={user.avatarPath ? t('profile.photo_options') : t('profile.photo_upload')}
          className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-eduai-primary to-purple-500 text-white shadow-md transition duration-200 hover:scale-110 hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-eduai-primary focus-visible:ring-offset-2 disabled:opacity-60 dark:border-eduai-surface"
        >
          <Camera className="h-4 w-4" />
        </button>

        {menuAbierto && (
          <div role="menu" className="absolute left-0 top-full z-30 mt-2 w-52 overflow-hidden rounded-xl border border-gray-100 bg-white py-1 shadow-xl dark:border-gray-700 dark:bg-eduai-surface">
            <button type="button" role="menuitem" onClick={abrirSelector} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-medium text-eduai-deep hover:bg-blue-50 dark:text-white dark:hover:bg-eduai-deep/40">
              <ImagePlus className="h-4 w-4 text-eduai-primary" /> {t('profile.photo_change')}
            </button>
            <button type="button" role="menuitem" onClick={() => void eliminarFotografia()} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20">
              <Trash2 className="h-4 w-4" /> {t('profile.photo_delete')}
            </button>
          </div>
        )}

        <input ref={inputRef} type="file" accept={TIPOS_PERMITIDOS.join(',')} className="hidden" onChange={alSeleccionarArchivo} />

        {mensaje && !imagen && (
          <p role="status" className={`absolute left-0 top-full z-20 mt-2 w-64 rounded-lg px-3 py-2 text-xs font-medium shadow-md ${
            mensaje.tipo === 'ok'
              ? 'bg-green-50 text-green-700 dark:bg-green-900/40 dark:text-green-200'
              : 'bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-200'
          }`}>
            {mensaje.texto}
            {mensaje.tipo === 'error' && (
              <button type="button" onClick={() => setMensaje(null)} className="ml-2 underline" aria-label={t('profile.cancel')}>×</button>
            )}
          </p>
        )}
      </div>

      {imagen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-eduai-deep/60 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) cerrarEditor() }}>
          <div role="dialog" aria-modal="true" aria-labelledby="titulo-editor-foto" className="max-h-[100dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl dark:bg-eduai-surface sm:max-w-lg sm:rounded-3xl sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h3 id="titulo-editor-foto" className="text-lg font-bold text-eduai-deep dark:text-white">{t('profile.photo_editor_title')}</h3>
                <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{t('profile.photo_editor_hint')}</p>
              </div>
              <button type="button" onClick={cerrarEditor} disabled={guardando} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-eduai-deep/40" aria-label={t('profile.cancel')}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
              <div
                tabIndex={0}
                role="application"
                aria-label={t('profile.photo_crop_area')}
                onPointerDown={iniciarArrastre}
                onPointerMove={moverArrastre}
                onPointerUp={terminarArrastre}
                onPointerCancel={terminarArrastre}
                onWheel={(event) => cambiarZoom(encuadre.zoom - event.deltaY * 0.0015)}
                onKeyDown={moverConTeclado}
                className="relative shrink-0 cursor-grab touch-none overflow-hidden rounded-2xl bg-gray-900 outline-none focus-visible:ring-2 focus-visible:ring-eduai-primary active:cursor-grabbing"
                style={{ width: AREA_RECORTE, height: AREA_RECORTE }}
              >
                {vistaImagen(AREA_RECORTE)}
                <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgba(15,23,42,0.55)] ring-2 ring-white/90" aria-hidden="true" />
              </div>

              <div className="flex w-full flex-col items-center gap-3 sm:items-start">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t('profile.photo_preview')}</p>
                <div className="flex items-end gap-4">
                  <div className="rounded-full bg-gradient-to-tr from-eduai-primary via-indigo-500 to-purple-500 p-[3px] shadow-lg shadow-indigo-500/25">
                    <div className="relative h-24 w-24 overflow-hidden rounded-full border-2 border-white bg-white dark:border-eduai-surface">
                      {vistaImagen(92)}
                    </div>
                  </div>
                  <div className="relative h-10 w-10 overflow-hidden rounded-full border-2 border-eduai-primary bg-white">
                    {vistaImagen(36)}
                  </div>
                </div>
                <p className="text-center text-xs text-gray-500 dark:text-gray-400 sm:text-left">{t('profile.photo_privacy')}</p>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-3">
              <button type="button" onClick={() => cambiarZoom(encuadre.zoom - 0.2)} disabled={encuadre.zoom <= ZOOM_MINIMO} className="rounded-lg p-1.5 text-gray-600 hover:bg-gray-100 disabled:opacity-40 dark:text-gray-300 dark:hover:bg-eduai-deep/40" aria-label={t('profile.photo_zoom_out')}>
                <ZoomOut className="h-5 w-5" />
              </button>
              <input
                type="range"
                min={ZOOM_MINIMO}
                max={ZOOM_MAXIMO}
                step={0.01}
                value={encuadre.zoom}
                onChange={(event) => cambiarZoom(Number(event.target.value))}
                aria-label={t('profile.photo_zoom')}
                className="h-2 flex-1 cursor-pointer accent-eduai-primary"
              />
              <button type="button" onClick={() => cambiarZoom(encuadre.zoom + 0.2)} disabled={encuadre.zoom >= ZOOM_MAXIMO} className="rounded-lg p-1.5 text-gray-600 hover:bg-gray-100 disabled:opacity-40 dark:text-gray-300 dark:hover:bg-eduai-deep/40" aria-label={t('profile.photo_zoom_in')}>
                <ZoomIn className="h-5 w-5" />
              </button>
            </div>

            {mensaje?.tipo === 'error' && (
              <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-200">{mensaje.texto}</p>
            )}

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={cerrarEditor} disabled={guardando} className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-60 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-eduai-deep/30">
                {t('profile.cancel')}
              </button>
              <button type="button" onClick={() => void guardarFotografia()} disabled={guardando} className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-eduai-primary to-purple-500 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:opacity-95 hover:shadow-lg disabled:opacity-60">
                {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                {guardando ? t('profile.photo_saving') : t('profile.photo_save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
