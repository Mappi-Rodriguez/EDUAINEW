
import { useEffect, useRef, useState } from 'react'
import { BookOpen, FileText, LoaderCircle, Paperclip, Trash2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { extraerTextoDeDocumento } from '../services/Documentos'
import { useTranslation } from 'react-i18next'

import './Materiales.css'
import materialesBanner from '../assets/materiales-banner.png'

const CLASES = [
  { grado: '9th', seccion: 'Thinkers — Biología', nombre: '9th Thinkers — Biología' },
  { grado: '8th', seccion: 'Reflective — Matemática', nombre: '8th Reflective — Matemática' },
  { grado: '9th', seccion: 'Communicators — Física', nombre: '9th Communicators — Física' },
]

interface MaterialClase {
  id: string
  title: string
  source_filename: string
  extracted_text: string
  created_at: string
}

export default function Materiales() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()

  const [grado, setGrado] = useState(user?.grado || CLASES[0].grado)
  const [seccion, setSeccion] = useState(user?.seccion || CLASES[0].seccion)
  const [archivo, setArchivo] = useState<File | null>(null)
  const [textoExtraido, setTextoExtraido] = useState('')
  const [materiales, setMateriales] = useState<MaterialClase[]>([])
  const [materialSeleccionado, setMaterialSeleccionado] = useState<MaterialClase | null>(null)
  const [cargandoArchivo, setCargandoArchivo] = useState(false)
  const [publicando, setPublicando] = useState(false)
  const [borrandoId, setBorrandoId] = useState<string | null>(null)
  const [estado, setEstado] = useState('')

  const archivoRef = useRef<HTMLInputElement>(null)
  const seccionesDisponibles = CLASES.filter((opcion) => opcion.grado === grado)

  useEffect(() => {
    if (!user) return

    if (!isSupabaseConfigured) {
      setEstado(t('materials.unconfigured'))
      return
    }

    const cargarMateriales = async () => {
      const gradoConsulta = user.rol === 'student' ? user.grado : grado
      const seccionConsulta = user.rol === 'student' ? user.seccion : seccion

      if (!gradoConsulta || !seccionConsulta) {
        setEstado(t('materials.profile_missing_class'))
        setMateriales([])
        return
      }

      const { data, error } = await supabase
        .from('class_lesson_materials')
        .select('id,title,source_filename,extracted_text,created_at')
        .eq('class_grade', gradoConsulta)
        .eq('class_section', seccionConsulta)
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      if (error) {
        setEstado(
          error.code === 'PGRST205'
            ? t('materials.table_missing')
            : `${t('materials.load_error')}: ${error.message}`
        )

        setMateriales([])
        return
      }

      setEstado('')
      setMateriales((data || []) as MaterialClase[])
    }

    void cargarMateriales()
  }, [user, grado, seccion, t])

  const seleccionarArchivo = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const elegido = event.target.files?.[0]

    if (!elegido) return

    const extension = elegido.name.split('.').pop()?.toLowerCase()

    if (!['txt', 'md', 'csv', 'json', 'pdf', 'docx'].includes(extension || '')) {
      setEstado(t('materials.invalid_format'))
      event.target.value = ''
      return
    }

    if (elegido.size > 10_000_000) {
      setEstado(t('materials.too_large'))
      event.target.value = ''
      return
    }

    setCargandoArchivo(true)
    setEstado('')

    try {
      const texto = await extraerTextoDeDocumento(elegido)

      if (!texto.trim()) {
        setEstado(t('materials.extract_error'))
        setArchivo(null)
        setTextoExtraido('')
        return
      }

      setArchivo(elegido)
      setTextoExtraido(texto.slice(0, 80_000))

    } catch (error) {
      setEstado(
        error instanceof Error
          ? error.message
          : t('materials.read_error')
      )

      setArchivo(null)
      setTextoExtraido('')

    } finally {
      setCargandoArchivo(false)
      event.target.value = ''
    }
  }

  const publicar = async () => {
    if (!user || !archivo || !textoExtraido.trim() || publicando) return

    if (!isSupabaseConfigured) {
      setEstado(t('materials.publish_unconfigured'))
      return
    }

    setPublicando(true)
    setEstado('')

    try {
      const { data, error } = await supabase
        .from('class_lesson_materials')
        .insert({
          teacher_id: user.id,
          class_grade: grado,
          class_section: seccion,
          title: archivo.name,
          source_filename: archivo.name,
          extracted_text: textoExtraido,
          is_active: true,
        })
        .select('id,title,source_filename,extracted_text,created_at')
        .single()

      if (error) {
        setEstado(
          error.code === 'PGRST205'
            ? t('materials.table_missing')
            : `${t('materials.publish_error')}: ${error.message}`
        )

        return
      }

      setMateriales((prev) => [data as MaterialClase, ...prev])
      setArchivo(null)
      setTextoExtraido('')
      setEstado(t('materials.published'))

    } catch (error) {
      setEstado(
        error instanceof Error
          ? `${t('materials.publish_error')}: ${error.message}`
          : t('materials.publish_failed')
      )

    } finally {
      setPublicando(false)
    }
  }

  const borrarMaterial = async (material: MaterialClase) => {
    if (
      !user ||
      user.rol !== 'teacher' ||
      !window.confirm(
        t('materials.confirm_delete', { title: material.title })
      )
    ) return

    setBorrandoId(material.id)

    const { error } = await supabase
      .from('class_lesson_materials')
      .delete()
      .eq('id', material.id)
      .eq('teacher_id', user.id)

    setBorrandoId(null)

    if (error) {
      setEstado(`${t('materials.delete_error')}: ${error.message}`)
      return
    }

    setMateriales((prev) =>
      prev.filter((item) => item.id !== material.id)
    )

    if (materialSeleccionado?.id === material.id) {
      setMaterialSeleccionado(null)
    }

    setEstado(t('materials.deleted'))
  }

  const esDocente = user?.rol === 'teacher'
  const esEstudiante = user?.rol === 'student'

  const gradoActual = esDocente ? grado : user?.grado
  const seccionActual = esDocente ? seccion : user?.seccion

  const claseActual = CLASES.find(
    (opcion) =>
      opcion.grado === gradoActual &&
      opcion.seccion === seccionActual
  )?.nombre

  return (
    <div
      className={`mx-auto max-w-5xl space-y-6 p-6 ${
esEstudiante ? 'edu-materiales' : esDocente ? 'edu-materiales-docente' : ''
      }`}
    >

      {/* BANNER PRINCIPAL */}

      {esEstudiante ? (

        <header className="mat-banner">

          <span className="mat-star mat-star-1" aria-hidden="true">✦</span>
          <span className="mat-star mat-star-2" aria-hidden="true">✧</span>
          <span className="mat-star mat-star-3" aria-hidden="true">✦</span>
          <span className="mat-star mat-star-4" aria-hidden="true">✧</span>

          <div className="mat-banner-content">

            <h1 className="mat-title">
              Materiales <b>de clase</b>
            </h1>

            <div className="mat-title-line" />

            <h2 className="mat-subtitle">
              Descubre, investiga y aprende.
            </h2>

            <p className="mat-description">
              Encuentra los recursos compartidos por tus docentes.
            </p>

          </div>

          <div className="mat-illustration">

            <div className="mat-halo" />
            <div className="mat-orbit mat-orbit-1" />
            <div className="mat-orbit mat-orbit-2" />

            <img
              src={materialesBanner}
              alt=""
              className="mat-banner-image"
            />

          </div>

        </header>

      ) : (

<header className="md-banner">
  <div className="md-banner-content">
    <h1 className="md-title">
      {t('materials.title')}
    </h1>

    <div className="md-line" />
  </div>

  <div className="md-stars" aria-hidden="true">
    <span>✦</span>
    <span>✧</span>
    <span>✦</span>
    <span>✧</span>
    <span>✦</span>
  </div>
</header>

      )}

      {/* PANEL DEL DOCENTE */}

      {esDocente ? (

        <section className="space-y-5 rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-eduai-surface">

          <div className="grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">

            <label className="text-sm font-medium text-gray-700 dark:text-gray-200">

              {t('materials.grade')}

              <select
                value={grado}
                onChange={(event) => {
                  const nuevoGrado = event.target.value

                  setGrado(nuevoGrado)

                  setSeccion(
                    CLASES.find(
                      (opcion) => opcion.grado === nuevoGrado
                    )?.seccion || ''
                  )

                  setMaterialSeleccionado(null)
                }}
                className="mt-2 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
              >

                {[...new Set(CLASES.map((opcion) => opcion.grado))].map(
                  (opcion) => (
                    <option key={opcion} value={opcion}>
                      {opcion}
                    </option>
                  )
                )}

              </select>

            </label>

            <label className="text-sm font-medium text-gray-700 dark:text-gray-200">

              {t('materials.section_class')}

              <select
                value={seccion}
                onChange={(event) => {
                  setSeccion(event.target.value)
                  setMaterialSeleccionado(null)
                }}
                className="mt-2 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
              >

                {seccionesDisponibles.map((opcion) => (
                  <option
                    key={opcion.seccion}
                    value={opcion.seccion}
                  >
                    {opcion.seccion}
                  </option>
                ))}

              </select>

            </label>

          </div>

          <input
            ref={archivoRef}
            type="file"
            accept=".txt,.md,.csv,.json,.pdf,.docx,text/plain,text/csv,application/json,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(event) => void seleccionarArchivo(event)}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-3">

            <button
              type="button"
              onClick={() => archivoRef.current?.click()}
              disabled={cargandoArchivo || publicando}
              className="flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-eduai-deep hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-white dark:hover:bg-eduai-deep/30"
            >

              {cargandoArchivo ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Paperclip className="h-4 w-4" />
              )}

              {cargandoArchivo
                ? t('materials.read_document')
                : t('materials.select_document')}

            </button>

            {archivo && (

              <span className="flex min-w-0 items-center gap-2 text-sm text-gray-600 dark:text-gray-300">

                <FileText className="h-4 w-4 flex-shrink-0" />

                <span className="truncate">
                  {archivo.name}
                </span>

              </span>

            )}

            <button
              type="button"
              onClick={() => void publicar()}
              disabled={
                !archivo ||
                !textoExtraido ||
                publicando ||
                cargandoArchivo
              }
              className="rounded-lg bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >

              {publicando
                ? t('materials.publishing')
                : t('materials.publish_for_class')}

            </button>

          </div>

          {estado && (

            <p
              className={`rounded-lg px-3 py-2 text-sm ${
                estado === t('materials.published') ||
                estado === t('materials.deleted')
                  ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-300'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200'
              }`}
            >

              {estado}

            </p>

          )}

        </section>

      ) : esEstudiante ? (

        /* TARJETA DE LA CLASE DEL ESTUDIANTE */

        <div className="mat-class-card">

          <div className="mat-class-icon">

            <BookOpen size={27} />

          </div>

          <div className="mat-class-info">

            <span>
              {t('materials.class')}
            </span>

            <strong>

              {user?.grado || '—'}

              {user?.seccion ? ` · ${user.seccion}` : ''}

            </strong>

          </div>

          <span className="mat-class-star" aria-hidden="true">✧</span>

        </div>

      ) : (

        <p className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-600 dark:border-gray-700 dark:bg-eduai-surface dark:text-gray-300">

          {t('materials.class')}

          <strong>
            {user?.grado} · {user?.seccion}
          </strong>

        </p>

      )}

      {/* AVISOS DEL ESTUDIANTE */}

      {esEstudiante && estado && (

        <p
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          {estado}
        </p>

      )}

      {/* DOCUMENTOS PUBLICADOS */}

      <section
        className={`space-y-3 ${
          esEstudiante ? 'mat-documents' : ''
        }`}
      >

        <h2
          className={`text-lg font-semibold text-eduai-deep dark:text-white ${
            esEstudiante ? 'mat-documents-title' : ''
          }`}
        >

          {esEstudiante && <FileText size={23} />}

          {t('materials.published_documents', {
            className: claseActual || t('materials.class')
          })}

        </h2>

        {materiales.length === 0 ? (

          esEstudiante ? (

            /* ESTADO SIN DOCUMENTOS */

            <div className="mat-empty">

              <div className="mat-empty-art" aria-hidden="true">

                <div className="mat-empty-orbit mat-empty-orbit-1" />

                <div className="mat-empty-orbit mat-empty-orbit-2" />

                <span className="mat-empty-star-1">✦</span>

                <span className="mat-empty-star-2">✧</span>

                <div className="mat-empty-icon">

                  <BookOpen size={45} />

                </div>

              </div>

              <h3>
                Tu biblioteca está por comenzar
              </h3>

              <p>
                {t('materials.empty')}
              </p>

            </div>

          ) : (

            <p className="rounded-lg border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-gray-700">

              {t('materials.empty')}

            </p>

          )

        ) : (

          /* LISTA DE DOCUMENTOS REALES */

          materiales.map((material) => (

            <article
              key={material.id}
              className={`border-b border-gray-200 py-3 dark:border-gray-700 ${
                esEstudiante ? 'mat-document-card' : ''
              }`}
            >

              <div className="flex items-center justify-between gap-4">

                <button
                  type="button"
                  onClick={() =>
                    setMaterialSeleccionado((actual) =>
                      actual?.id === material.id
                        ? null
                        : material
                    )
                  }
                  aria-expanded={
                    materialSeleccionado?.id === material.id
                  }
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >

                  <FileText className="h-5 w-5 flex-shrink-0 text-eduai-primary" />

                  <span className="min-w-0">

                    <span className="block truncate text-sm font-semibold text-gray-800 dark:text-white">

                      {material.title}

                    </span>

                    <span className="block text-xs text-gray-500">

                      {t('materials.published_at', {
                        date: new Date(
                          material.created_at
                        ).toLocaleDateString(i18n.resolvedLanguage)
                      })}

                    </span>

                  </span>

                </button>

                {esDocente && (

                  <button
                    type="button"
                    onClick={() => void borrarMaterial(material)}
                    disabled={borrandoId === material.id}
                    title={t('materials.delete')}
                    aria-label={t('materials.delete')}
                    className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                  >

                    {borrandoId === material.id ? (

                      <LoaderCircle className="h-4 w-4 animate-spin" />

                    ) : (

                      <Trash2 className="h-4 w-4" />

                    )}

                  </button>

                )}

              </div>

              {materialSeleccionado?.id === material.id && (

                <div className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg bg-gray-50 p-4 text-sm leading-relaxed text-gray-700 dark:bg-eduai-deep/30 dark:text-gray-200">

                  {material.extracted_text}

                </div>

              )}

            </article>

          ))

        )}

      </section>

    </div>
  )
}
