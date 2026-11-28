
import './Youtube.css'
import youtubeBanner from '../assets/youtube-banner.png'
import { useEffect, useState, type FormEvent } from 'react'
import {
  Search,
  Play,
  X,
  Plus,
  LoaderCircle,
  MoreVertical,
  Video as YoutubeIcon
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { CLASES_EDUAI } from '../data/clases'
import { extraerRecursoYoutube, urlRecursoYoutube } from '../lib/youtube'
import { useVideoPlayer } from '../contexts/VideoPlayerContext'

type Video = {
  id: string | number
  titulo: string
  canal: string
  youtubeId: string
  categoria: string
  color: string
  esPlaylist?: boolean
  curso?: string
  classGrade?: string
  classSection?: string
  audience?: 'class' | 'all'
}

interface VideoCursoGuardado {
  id: string
  title: string
  youtube_id: string
  is_playlist: boolean
  class_grade: string
  class_section: string
  audience?: 'class' | 'all'
}

function mapearVideoCurso(video: VideoCursoGuardado): Video {
  const clase = CLASES_EDUAI.find(
    (opcion) =>
      opcion.grado === video.class_grade &&
      opcion.seccion === video.class_section
  )

  return {
    id: video.id,
    titulo: video.title,
    canal: 'EDUAI',
    youtubeId: video.youtube_id,
    categoria:
      video.audience === 'all'
        ? 'EDUAI'
        : clase?.materia || video.class_grade,
    color: clase?.color || 'bg-red-100 text-red-700',
    esPlaylist: video.is_playlist,
    curso:
      video.audience === 'all'
        ? undefined
        : clase
          ? `${clase.etiqueta} · ${clase.materia}`
          : `${video.class_grade} · ${video.class_section}`,
    classGrade: video.class_grade,
    classSection: video.class_section,
    audience: video.audience,
  }
}

const VIDEOS_EDUCATIVOS: Video[] = [
  {
    id: 1,
    titulo: 'La Célula: Estructura y Función',
    canal: 'Khan Academy Español',
    youtubeId: 'HPKEIs6wMRw',
    categoria: 'Biología',
    color: 'bg-green-100 text-green-700'
  },
  {
    id: 2,
    titulo: 'Genética y Herencia',
    canal: 'Ciencias Naturales',
    youtubeId: 'tfDRCSjqqvQ',
    categoria: 'Biología',
    color: 'bg-green-100 text-green-700'
  },
  {
    id: 3,
    titulo: 'Ecosistemas y Biodiversidad',
    canal: 'Mundo Biológico',
    youtubeId: 'PpZGhh4-rTQ',
    categoria: 'Biología',
    color: 'bg-green-100 text-green-700'
  },
  {
    id: 4,
    titulo: 'Leyes de Newton Explicadas',
    canal: 'Física Fácil',
    youtubeId: 'yjyStvnHWXg',
    categoria: 'Física',
    color: 'bg-blue-100 text-blue-700'
  },
  {
    id: 5,
    titulo: 'Energía y Trabajo',
    canal: 'Profesor de Física',
    youtubeId: 'MkWhanqZfag',
    categoria: 'Física',
    color: 'bg-blue-100 text-blue-700'
  },
  {
    id: 6,
    titulo: 'Cinemática: Movimiento Rectilíneo',
    canal: 'Física Básica',
    youtubeId: 'kKKM8Y-u7ds',
    categoria: 'Física',
    color: 'bg-blue-100 text-blue-700'
  },
  {
    id: 7,
    titulo: 'Álgebra Básica: Ecuaciones',
    canal: 'Matemáticas Profe Alex',
    youtubeId: 'kcWwLcvb2-4',
    categoria: 'Matemática',
    color: 'bg-purple-100 text-purple-700'
  },
  {
    id: 8,
    titulo: 'Geometría: Áreas y Perímetros',
    canal: 'Math Master',
    youtubeId: '0DA7Wtz1ddg',
    categoria: 'Matemática',
    color: 'bg-purple-100 text-purple-700'
  },
  {
    id: 9,
    titulo: 'Fracciones y Decimales',
    canal: 'Matemáticas Profe Alex',
    youtubeId: 'edE5Y1kOgFw',
    categoria: 'Matemática',
    color: 'bg-purple-100 text-purple-700'
  },
  {
    id: 10,
    titulo: 'Curso Completo de Inglés Básico',
    canal: 'English with Playlist',
    youtubeId: 'PLpmCHL8PnXq-k7ul81gTcYWmUP6HZm2Xj',
    categoria: 'Inglés',
    color: 'bg-red-100 text-red-700',
    esPlaylist: true
  },
]

export default function Youtube() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { abrir } = useVideoPlayer()

  const [busqueda, setBusqueda] = useState('')
  const [videosDelCurso, setVideosDelCurso] = useState<Video[]>([])
  const [cargandoVideos, setCargandoVideos] = useState(false)
  const [mostrarFormulario, setMostrarFormulario] = useState(false)
  const [tituloNuevo, setTituloNuevo] = useState('')
  const [urlNueva, setUrlNueva] = useState('')
  const [cursoSeleccionado, setCursoSeleccionado] = useState('all')
  const [guardandoVideo, setGuardandoVideo] = useState(false)
  const [estadoVideo, setEstadoVideo] = useState('')
  const [editandoVideo, setEditandoVideo] = useState<Video | null>(null)
  const [menuVideo, setMenuVideo] = useState<string | number | null>(null)

  useEffect(() => {
    let cancelado = false

    const cargarVideosDelCurso = async () => {
      if (!user || user.rol === 'admin') {
        setVideosDelCurso([])
        setCargandoVideos(false)
        setEstadoVideo('')
        return
      }

      if (!isSupabaseConfigured) {
        setVideosDelCurso([])
        setCargandoVideos(false)
        setEstadoVideo(t('youtube.supabase_required'))
        return
      }

      setCargandoVideos(true)

      try {
        let consulta = supabase
          .from('youtube_class_videos')
          .select('*')
          .order('created_at', { ascending: false })

        if (user.rol !== 'student') {
          consulta = consulta.eq('teacher_id', user.id)
        }

        const { data, error } = await consulta

        if (cancelado) return

        if (error) {
          setEstadoVideo(
            /audience/.test(error.message) &&
            ['42703', 'PGRST204'].includes(error.code)
              ? t('youtube.global_schema_missing')
              : error.code === 'PGRST205'
                ? t('youtube.schema_missing')
                : t('youtube.load_error', {
                    error: error.message
                  })
          )

          setVideosDelCurso([])
        } else {
          setEstadoVideo('')

          setVideosDelCurso(
            ((data || []) as VideoCursoGuardado[])
              .map(mapearVideoCurso)
          )
        }

      } catch (error) {
        if (cancelado) return

        setEstadoVideo(
          t('youtube.load_error', {
            error:
              error instanceof Error
                ? error.message
                : t('youtube.unknown_error'),
          })
        )

        setVideosDelCurso([])

      } finally {
        if (!cancelado) setCargandoVideos(false)
      }
    }

    void cargarVideosDelCurso()

    return () => {
      cancelado = true
    }

  }, [user, t])

  const buscarEnYoutube = (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()

    if (user?.rol === 'student') return

    const consulta = busqueda.trim()

    if (!consulta) return

    const recurso = extraerRecursoYoutube(consulta)

    if (recurso) {
      abrir({
        ...recurso,
        title: t(
          recurso.esPlaylist
            ? 'youtube.playlist'
            : 'youtube.video'
        ),
        autoplay: true
      })

      return
    }

    window.open(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(consulta)}`,
      '_blank',
      'noopener,noreferrer'
    )
  }

  const coincideTitulo = (video: Video) =>
    user?.rol !== 'student' ||
    video.titulo
      .toLocaleLowerCase()
      .includes(busqueda.trim().toLocaleLowerCase())

  const videosDelCursoVisibles =
    videosDelCurso.filter(coincideTitulo)

  const videosDestacadosVisibles =
    VIDEOS_EDUCATIVOS.filter(coincideTitulo)

  const guardarVideo = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()

    if (!user || user.rol !== 'teacher' || guardandoVideo) {
      return
    }

    if (!isSupabaseConfigured) {
      setEstadoVideo(t('youtube.supabase_required'))
      return
    }

    const titulo = tituloNuevo.trim()
    const recurso = extraerRecursoYoutube(urlNueva.trim())

    const clase = CLASES_EDUAI.find(
      (opcion) => String(opcion.id) === cursoSeleccionado
    )

    const todos = cursoSeleccionado === 'all'

    const grado = todos
      ? '__all__'
      : clase?.grado ??
        (cursoSeleccionado === 'original'
          ? editandoVideo?.classGrade
          : undefined)

    const seccion = todos
      ? '__all__'
      : clase?.seccion ??
        (cursoSeleccionado === 'original'
          ? editandoVideo?.classSection
          : undefined)

    if (!titulo) {
      setEstadoVideo(t('youtube.title_required'))
      return
    }

    if (!recurso) {
      setEstadoVideo(t('youtube.invalid_link'))
      return
    }

    if (!grado || !seccion) {
      setEstadoVideo(t('youtube.course_required'))
      return
    }

    setGuardandoVideo(true)
    setEstadoVideo('')

    try {
      const datos = {
        class_grade: grado,
        class_section: seccion,
        title: titulo,
        youtube_id: recurso.id,
        is_playlist: recurso.esPlaylist,

        ...(todos || editandoVideo?.audience === 'all'
          ? { audience: todos ? 'all' : 'class' }
          : {}),
      }

      const consulta = editandoVideo
        ? supabase
            .from('youtube_class_videos')
            .update(datos)
            .eq('id', editandoVideo.id)
            .eq('teacher_id', user.id)
        : supabase
            .from('youtube_class_videos')
            .insert({
              ...datos,
              teacher_id: user.id
            })

      const { data, error } = await consulta
        .select('*')
        .single()

      if (error) {
        setEstadoVideo(
          /audience/.test(error.message) &&
          ['42703', 'PGRST204'].includes(error.code)
            ? t('youtube.global_schema_missing')
            : error.code === 'PGRST205'
              ? t('youtube.schema_missing')
              : t('youtube.save_error', {
                  error: error.message
                })
        )

        return
      }

      const guardado = mapearVideoCurso(
        data as VideoCursoGuardado
      )

      setVideosDelCurso((actuales) =>
        editandoVideo
          ? actuales.map((video) =>
              video.id === editandoVideo.id
                ? guardado
                : video
            )
          : [guardado, ...actuales]
      )

      setTituloNuevo('')
      setUrlNueva('')
      setMostrarFormulario(false)

      setEstadoVideo(
        t(
          editandoVideo
            ? 'youtube.video_updated'
            : 'youtube.video_added'
        )
      )

      setEditandoVideo(null)

    } catch (error) {
      setEstadoVideo(
        t('youtube.save_error', {
          error:
            error instanceof Error
              ? error.message
              : t('youtube.unknown_error'),
        })
      )

    } finally {
      setGuardandoVideo(false)
    }
  }

  const editarVideo = (video: Video) => {
    const clase = CLASES_EDUAI.find(
      (item) =>
        item.grado === video.classGrade &&
        item.seccion === video.classSection
    )

    setEditandoVideo(video)
    setTituloNuevo(video.titulo)

    setUrlNueva(
      urlRecursoYoutube(
        video.youtubeId,
        Boolean(video.esPlaylist)
      )
    )

    setCursoSeleccionado(
      video.audience === 'all'
        ? 'all'
        : clase
          ? String(clase.id)
          : 'original'
    )

    setMenuVideo(null)
    setEstadoVideo('')
    setMostrarFormulario(true)

    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    })
  }

  const eliminarVideo = async (video: Video) => {
    if (
      !user ||
      user.rol !== 'teacher' ||
      guardandoVideo ||
      !window.confirm(
        t('youtube.delete_confirm', {
          title: video.titulo
        })
      )
    ) return

    setGuardandoVideo(true)
    setMenuVideo(null)
    setEstadoVideo('')

    try {
      const { error } = await supabase
        .from('youtube_class_videos')
        .delete()
        .eq('id', video.id)
        .eq('teacher_id', user.id)
        .select('id')
        .single()

      if (error) throw new Error(error.message)

      setVideosDelCurso((actuales) =>
        actuales.filter((item) => item.id !== video.id)
      )

      if (editandoVideo?.id === video.id) {
        setEditandoVideo(null)
        setMostrarFormulario(false)
      }

      setEstadoVideo(t('youtube.video_deleted'))

    } catch (error) {
      setEstadoVideo(
        t('youtube.delete_error', {
          error:
            error instanceof Error
              ? error.message
              : t('youtube.unknown_error')
        })
      )

    } finally {
      setGuardandoVideo(false)
    }
  }

  const renderVideoCard = (video: Video) => (
    <article
      key={video.id}
      className="yt-card relative min-w-0"
    >

      <button
        type="button"
        onClick={() =>
          abrir({
            id: video.youtubeId,
            esPlaylist: Boolean(video.esPlaylist),
            title: video.titulo,
            autoplay: true
          })
        }
        className="yt-video group w-full cursor-pointer overflow-hidden rounded-2xl border border-gray-100 bg-white text-left shadow-sm transition-all hover:shadow-lg dark:border-gray-700 dark:bg-eduai-surface"
      >

        <div className="relative aspect-video overflow-hidden bg-gradient-to-br from-gray-900 to-gray-700">

          {video.esPlaylist ? (

            <div className="flex h-full flex-col items-center justify-center gap-2 text-white/80">

              <YoutubeIcon className="h-10 w-10 text-red-500" />

              <span className="text-sm font-semibold">
                {t('youtube.playlist')}
              </span>

            </div>

          ) : (

            <img
              src={`https://img.youtube.com/vi/${video.youtubeId}/hqdefault.jpg`}
              alt={video.titulo}
              onError={(event) => {
                event.currentTarget.style.visibility = 'hidden'
              }}
              className="h-full w-full object-cover opacity-90 transition-opacity group-hover:opacity-100"
            />

          )}

          <div className="absolute inset-0 flex items-center justify-center">

            <div className="yt-play flex h-12 w-12 items-center justify-center rounded-full bg-red-600 shadow-lg transition-transform group-hover:scale-110">

              <Play className="ml-1 h-5 w-5 fill-current text-white" />

            </div>

          </div>

          <span
            className={`absolute left-3 top-3 rounded-md px-2 py-1 text-xs font-bold ${video.color}`}
          >
            {video.categoria}
          </span>

        </div>

        <div className="yt-video-info p-4">

          <h3 className="mb-1 line-clamp-2 font-bold text-gray-800 dark:text-white">
            {video.titulo}
          </h3>

          {(video.curso || video.audience === 'all') && (

            <p className="mb-2 text-xs font-semibold text-eduai-primary">

              {video.audience === 'all'
                ? t('youtube.all_students')
                : video.curso}

            </p>

          )}

          <div className="flex justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">

            <span>{video.canal}</span>

            <span>
              {video.esPlaylist
                ? t('youtube.playlist_short')
                : t('youtube.video')}
            </span>

          </div>

        </div>

      </button>

      {user?.rol === 'teacher' && video.classGrade && (

        <div
          className="absolute right-2 top-2 z-10"
          onBlur={(event) => {
            if (
              !event.currentTarget.contains(event.relatedTarget)
            ) {
              setMenuVideo(null)
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setMenuVideo(null)
              event.currentTarget
                .querySelector('button')
                ?.focus()
            }
          }}
        >

          <button
            type="button"
            disabled={guardandoVideo}
            aria-label={t('youtube.video_options', {
              title: video.titulo
            })}
            aria-expanded={menuVideo === video.id}
            onClick={() =>
              setMenuVideo(
                menuVideo === video.id ? null : video.id
              )
            }
            className="rounded-full bg-gray-900/80 p-2 text-white hover:bg-gray-800 disabled:opacity-50"
          >

            <MoreVertical className="h-5 w-5" />

          </button>

          {menuVideo === video.id && (

            <div className="absolute right-0 mt-1 w-36 rounded-xl border border-gray-200 bg-white p-1 text-sm shadow-lg dark:border-gray-600 dark:bg-gray-800">

              <button
                type="button"
                onClick={() => editarVideo(video)}
                className="block w-full rounded-lg px-3 py-2 text-left text-gray-700 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700"
              >
                {t('youtube.edit')}
              </button>

              <button
                type="button"
                onClick={() => void eliminarVideo(video)}
                className="block w-full rounded-lg px-3 py-2 text-left text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-gray-700"
              >
                {t('youtube.delete')}
              </button>

            </div>

          )}

        </div>

      )}

    </article>
  )

  return (
    <div className="edu-youtube p-6 max-w-7xl mx-auto relative">

      {/* BANNER PRINCIPAL */}

      <header className="yt-banner">

        <div className="yt-banner-copy">

          <h1 className="yt-title">
            {t('youtube.title')}
          </h1>

          <div className="yt-line" aria-hidden="true" />

          <p>
            {t('youtube.description')}
          </p>

        </div>

        <span
          className="yt-star yt-star-one"
          aria-hidden="true"
        >
          ✦
        </span>

        <span
          className="yt-star yt-star-two"
          aria-hidden="true"
        >
          ✧
        </span>

        <span
          className="yt-star yt-star-three"
          aria-hidden="true"
        >
          ✦
        </span>

        <div className="yt-illustration">

          <div className="yt-orbit yt-orbit-one" />
          <div className="yt-orbit yt-orbit-two" />

          <img
            className="yt-banner-image"
            src={youtubeBanner}
            alt=""
          />

        </div>

      </header>

      {/* BUSCADOR */}

      <div className="yt-toolbar">

        <div className="yt-search-row flex w-full flex-col gap-3 md:flex-row md:items-start">

          <form
            onSubmit={buscarEnYoutube}
            className="w-full"
          >

            <label
              className="sr-only"
              htmlFor="youtube-search"
            >
              {t('youtube.search')}
            </label>

            <div className="flex gap-2">

              <div className="relative min-w-0 flex-1">

                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />

                <input
                  id="youtube-search"
                  type="search"
                  placeholder={t('youtube.search')}
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  className="w-full pl-10 pr-3 py-3 border border-gray-200 rounded-xl outline-none shadow-sm"
                />

              </div>

              {user?.rol !== 'student' && (

                <button
                  type="submit"
                  disabled={!busqueda.trim()}
                  className="yt-action rounded-xl bg-red-600 px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t('youtube.search_button')}
                </button>

              )}

            </div>

            <p className="mt-2 text-xs text-gray-500">

              {t(
                user?.rol === 'student'
                  ? 'youtube.search_title_hint'
                  : 'youtube.search_hint'
              )}

            </p>

          </form>

          {user?.rol === 'teacher' && (

            <button
              type="button"
              disabled={guardandoVideo}
              onClick={() => {
                setMostrarFormulario((visible) => !visible)
                setEditandoVideo(null)
                setTituloNuevo('')
                setUrlNueva('')
                setCursoSeleccionado('all')
                setEstadoVideo('')
              }}
              className="yt-action inline-flex items-center justify-center gap-2 rounded-xl bg-eduai-primary px-4 py-3 text-sm font-semibold text-white hover:opacity-90"
            >

              <Plus className="h-5 w-5" />

              {t('youtube.publish')}

            </button>

          )}

        </div>

      </div>

      {/* FORMULARIO DEL DOCENTE */}

      {mostrarFormulario && user?.rol === 'teacher' && (

        <section className="mb-8 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-blue-900 dark:bg-eduai-surface">

          <div className="mb-4 flex items-center justify-between gap-3">

            <h2 className="text-lg font-bold text-eduai-deep dark:text-white">

              {t(
                editandoVideo
                  ? 'youtube.edit_video_title'
                  : 'youtube.add_video_title'
              )}

            </h2>

            <button
              type="button"
              disabled={guardandoVideo}
              onClick={() => {
                setMostrarFormulario(false)
                setEditandoVideo(null)
              }}
              aria-label={t('youtube.close')}
              className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"
            >

              <X className="h-5 w-5" />

            </button>

          </div>

          <form onSubmit={guardarVideo}>

            <fieldset
              disabled={guardandoVideo}
              className="grid gap-4 md:grid-cols-2"
            >

              <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">

                {t('youtube.video_title')}

                <input
                  required
                  maxLength={150}
                  value={tituloNuevo}
                  onChange={(event) =>
                    setTituloNuevo(event.target.value)
                  }
                  className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 font-normal dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
                />

              </label>

              <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">

                {t('youtube.course')}

                <select
                  value={cursoSeleccionado}
                  onChange={(event) =>
                    setCursoSeleccionado(event.target.value)
                  }
                  className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 font-normal dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
                >

                  <option value="all">
                    {t('youtube.all_students')}
                  </option>

                  {editandoVideo &&
                    editandoVideo.audience !== 'all' &&
                    !CLASES_EDUAI.some(
                      (clase) =>
                        clase.grado === editandoVideo.classGrade &&
                        clase.seccion === editandoVideo.classSection
                    ) && (

                      <option value="original">
                        {editandoVideo.curso}
                      </option>

                    )}

                  {CLASES_EDUAI.map((clase) => (

                    <option
                      key={clase.id}
                      value={String(clase.id)}
                    >
                      {clase.etiqueta} · {clase.materia}
                    </option>

                  ))}

                </select>

              </label>

              <label className="text-sm font-semibold text-gray-700 dark:text-gray-200 md:col-span-2">

                {t('youtube.video_link')}

                <input
                  required
                  value={urlNueva}
                  onChange={(event) =>
                    setUrlNueva(event.target.value)
                  }
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 font-normal dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
                />

              </label>

              <div className="md:col-span-2">

                <button
                  type="submit"
                  disabled={guardandoVideo}
                  className="yt-action inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >

                  {guardandoVideo && (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  )}

                  {guardandoVideo
                    ? t('youtube.saving_video')
                    : t(
                        cursoSeleccionado === 'all' && !editandoVideo
                          ? 'youtube.publish'
                          : 'youtube.save_video'
                      )}

                </button>

              </div>

            </fieldset>

          </form>

        </section>

      )}

      {/* AVISOS */}

      {estadoVideo && (

        <p
          role="status"
          className="yt-notice mb-5 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800 dark:bg-blue-900/20 dark:text-blue-200"
        >
          {estadoVideo}
        </p>

      )}

      {/* VIDEOS PUBLICADOS */}

      <section className="yt-section mb-8">

        <h2 className="yt-section-title">

          <YoutubeIcon size={23} />

          {t('youtube.course_videos')}

        </h2>

        {cargandoVideos ? (

          <p
            role="status"
            className="flex items-center gap-2 py-6 text-sm text-gray-500"
          >

            <LoaderCircle className="h-4 w-4 animate-spin" />

            {t('youtube.loading_course_videos')}

          </p>

        ) : videosDelCursoVisibles.length > 0 ? (

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">

            {videosDelCursoVisibles.map(renderVideoCard)}

          </div>

        ) : (

          <div className="yt-empty">

            <div className="yt-empty-art">

              <div className="yt-empty-orbit" />

              <span className="yt-empty-star">✦</span>

              <div className="yt-empty-icon">

                <YoutubeIcon size={34} />

              </div>

            </div>

            <p>
              {t(
                videosDelCurso.length > 0
                  ? 'youtube.no_search_results'
                  : 'youtube.no_course_videos'
              )}
            </p>

          </div>

        )}

      </section>

      {/* VIDEOS SELECCIONADOS */}

      <section className="yt-section">

        <h2 className="yt-section-title">

          <span aria-hidden="true">✦</span>

          {t('youtube.featured_videos')}

        </h2>

        {videosDestacadosVisibles.length > 0 ? (

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">

            {videosDestacadosVisibles.map(renderVideoCard)}

          </div>

        ) : (

          <p className="yt-empty text-sm text-gray-500">

            {t('youtube.no_search_results')}

          </p>

        )}

      </section>

    </div>
  )
}
