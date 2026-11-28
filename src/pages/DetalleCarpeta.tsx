import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { 
  ArrowLeft, FileText, Plus, Upload, X, Download, Eye, 
  CheckCircle2, XCircle, Clock, Users as UsersIcon, Calendar, AlertCircle
} from 'lucide-react'

// TIPO DE DATOS PARA ARCHIVOS
type Archivo = {
  id: number;
  nombre: string;
  tipo: 'pdf' | 'word' | 'img' | 'other';
  fechaSubida: string;
  tamaño: string;
  url: string; // URL real o simulada para descarga/vista
  disponibleDesde: string;
  disponibleHasta: string;
}

// SIMULACIÓN INICIAL
const ARCHIVOS_INICIALES: Archivo[] = [
  { id: 1, nombre: 'Fundamentos_Sostenibilidad.pdf', tipo: 'pdf', fechaSubida: '08 Sep 2026', tamaño: '2.4 MB', url: '#', disponibleDesde: '08/09/2026', disponibleHasta: '22/12/2026' },
  { id: 2, nombre: 'Guia_Actividad_1.docx', tipo: 'word', fechaSubida: '08 Sep 2026', tamaño: '1.1 MB', url: '#', disponibleDesde: '08/09/2026', disponibleHasta: '15/10/2026' },
  { id: 3, nombre: 'Esquema_Tema_3.png', tipo: 'img', fechaSubida: '02 Nov 2026', tamaño: '450 KB', url: 'https://placehold.co/600x400/e2e8f0/64748b?text=Esquema+Tema+3', disponibleDesde: '02/11/2026', disponibleHasta: '30/11/2026' },
]

const ESTUDIANTES_TAREA = [
  { id: 1, nombre: 'GÓMEZ VILCA, Ángel Jesús', estado: 'entregado', nota: '18', hora: '08 Sep, 10:30 AM' },
  { id: 2, nombre: 'MAMANI QUISPE, María Paz', estado: 'entregado', nota: '20', hora: '08 Sep, 11:15 AM' },
  { id: 3, nombre: 'RODRIGUEZ LOPEZ, Carlos', estado: 'visto_pendiente', nota: '-', hora: '09 Sep' },
  { id: 4, nombre: 'TORRES DIAZ, Sofia', estado: 'entregado', nota: '15', hora: '09 Sep, 09:00 AM' },
  { id: 5, nombre: 'VARGAS PEREZ, Luis', estado: 'no_visto', nota: '-', hora: '-' },
  { id: 6, nombre: 'FLORES RAMOS, Ana', estado: 'visto_pendiente', nota: '-', hora: '10 Sep' },
]

export default function DetalleCarpeta() {
  const { t, i18n } = useTranslation()
  const { idCarpeta } = useParams() 
  const navigate = useNavigate()
  
  // Estado para los archivos (ahora es dinámico)
  const [archivos, setArchivos] = useState<Archivo[]>(ARCHIVOS_INICIALES)
  const [mostrarModal, setMostrarModal] = useState(false)
  
  // Estados del formulario de subida
  const [nombreArchivo, setNombreArchivo] = useState('')
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')
  const [archivoSeleccionado, setArchivoSeleccionado] = useState<File | null>(null)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setArchivoSeleccionado(e.target.files[0])
      // Sugerir nombre basado en el archivo real si el usuario no escribió uno
      if (!nombreArchivo) setNombreArchivo(e.target.files[0].name)
    }
  }

  const handlePublicar = () => {
    if (!archivoSeleccionado || !nombreArchivo || !fechaDesde || !fechaHasta) {
      alert(t('folder_detail.required_fields'))
      return
    }

    // Determinar tipo por extensión
    let tipo: 'pdf' | 'word' | 'img' | 'other' = 'other'
    if (nombreArchivo.endsWith('.pdf')) tipo = 'pdf'
    else if (nombreArchivo.match(/\.(doc|docx)$/)) tipo = 'word'
    else if (nombreArchivo.match(/\.(png|jpg|jpeg|gif)$/)) tipo = 'img'

    // Crear objeto nuevo
    const nuevoArchivo: Archivo = {
      id: Date.now(),
      nombre: nombreArchivo,
      tipo: tipo,
      fechaSubida: new Date().toLocaleDateString(i18n.resolvedLanguage, { day: 'numeric', month: 'short', year: 'numeric' }),
      tamaño: `${(archivoSeleccionado.size / (1024*1024)).toFixed(2)} MB`,
      url: URL.createObjectURL(archivoSeleccionado), // URL temporal real para ver/descargar
      disponibleDesde: fechaDesde,
      disponibleHasta: fechaHasta
    }

    // Actualizar lista (agregar al principio)
    setArchivos([nuevoArchivo, ...archivos])
    
    // Limpiar y cerrar
    setMostrarModal(false)
    setNombreArchivo('')
    setFechaDesde('')
    setFechaHasta('')
    setArchivoSeleccionado(null)
  }

  // Funciones para botones de acción
  const handleVer = (url: string) => {
    window.open(url, '_blank')
  }

  const handleDescargar = (archivo: Archivo) => {
    const link = document.createElement('a')
    link.href = archivo.url
    link.download = archivo.nombre
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Helper para estilos de estudiantes
  const getEstadoStyles = (estado: string) => {
    switch(estado) {
      case 'entregado': return { bg: 'bg-green-500', icon: <CheckCircle2 className="w-6 h-6 text-green-500" />, text: 'text-gray-800' };
      case 'visto_pendiente': return { bg: 'bg-red-500', icon: <XCircle className="w-6 h-6 text-red-500" />, text: 'text-gray-800' };
      case 'no_visto': return { bg: 'bg-gray-300', icon: <Clock className="w-6 h-6 text-gray-400" />, text: 'text-gray-400' };
      default: return { bg: 'bg-gray-300', icon: <Clock className="w-6 h-6 text-gray-400" />, text: 'text-gray-400' };
    }
  }

  return (
    <div className="p-6 max-w-[1600px] mx-auto">
      
      {/* BARRA SUPERIOR */}
      <div className="flex items-center gap-4 mb-8">
        <button onClick={() => navigate(-1)} className="p-2 hover:bg-gray-100 rounded-full transition">
          <ArrowLeft className="w-6 h-6 text-gray-600" />
        </button>
        <div>
          <h1 className="text-3xl font-black text-eduai-deep tracking-tight">
            {t('folder_detail.separator_title', { id: idCarpeta })}
          </h1>
          <p className="text-gray-500 font-medium">{t('folder_detail.description')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* COLUMNA IZQUIERDA: ARCHIVOS (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          
          {/* BARRA DE ACCIONES CON CONTADOR ACTUALIZADO */}
          <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex justify-between items-center">
            <span className="font-bold text-gray-700 flex items-center gap-2">
              {t('folder_detail.files_available')} <span className="bg-eduai-primary text-white px-2 py-0.5 rounded-md text-sm">{archivos.length}</span>
            </span>
            <button 
              onClick={() => setMostrarModal(true)}
              className="bg-eduai-primary hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg font-bold flex items-center gap-2 transition shadow-md"
            >
              <Plus className="w-5 h-5" /> {t('folder_detail.add_content')}
            </button>
          </div>

          {/* LISTA DE ARCHIVOS CON MINIATURAS */}
          <div className="space-y-4">
            {archivos.map((doc) => (
              <div key={doc.id} className="group bg-white p-0 rounded-2xl border border-gray-100 hover:border-eduai-primary/30 hover:shadow-lg transition-all overflow-hidden flex flex-col sm:flex-row">
                
                {/* 👇 MINIATURA VISUAL (MITAD DE IMAGEN O ICONO GRANDE) */}
                <div className="sm:w-48 h-32 sm:h-auto bg-gray-100 relative flex items-center justify-center overflow-hidden border-b sm:border-b-0 sm:border-r border-gray-100">
                  {doc.tipo === 'img' ? (
                    <img src={doc.url} alt={doc.nombre} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                  ) : (
                    <div className={`w-20 h-20 rounded-2xl flex items-center justify-center ${
                      doc.tipo === 'pdf' ? 'bg-red-100 text-red-600' : 
                      doc.tipo === 'word' ? 'bg-blue-100 text-blue-600' : 'bg-purple-100 text-purple-600'
                    }`}>
                      <FileText className="w-10 h-10" />
                    </div>
                  )}
                  
                  {/* Etiqueta de tipo sobre la imagen */}
                  <span className="absolute top-2 left-2 bg-black/60 text-white text-[10px] font-bold px-2 py-1 rounded uppercase backdrop-blur-sm">
                    {doc.tipo}
                  </span>
                </div>

                {/* INFO DEL ARCHIVO */}
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-lg font-black text-gray-800 group-hover:text-eduai-primary transition-colors mb-2 line-clamp-1">
                      {doc.nombre}
                    </h3>
                    
                    {/* FECHAS DE DISPONIBILIDAD (LO QUE PEDISTE) */}
                    <div className="flex flex-wrap gap-3 text-xs font-medium text-gray-500 mb-3 bg-gray-50 p-2 rounded-lg border border-gray-100">
                      <span className="flex items-center gap-1 text-green-700">
                        <Calendar className="w-3 h-3" /> {t('folder_detail.available_from')}: {doc.disponibleDesde}
                      </span>
                      <span className="flex items-center gap-1 text-red-700">
                        <AlertCircle className="w-3 h-3" /> {t('folder_detail.available_until')}: {doc.disponibleHasta}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-sm text-gray-400">
                      <span>{t('folder_detail.uploaded')} {doc.fechaSubida}</span>
                      <span className="w-1 h-1 bg-gray-300 rounded-full"></span>
                      <span>{doc.tamaño}</span>
                    </div>
                  </div>

                  {/* BOTONES DE ACCIÓN FUNCIONALES */}
                  <div className="flex items-center gap-2 mt-4 pt-4 border-t border-gray-50">
                    <button 
                      onClick={() => handleVer(doc.url)}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
                    >
                      <Eye className="w-3 h-3" /> {t('folder_detail.view_file')}
                    </button>
                    <button 
                      onClick={() => handleDescargar(doc)}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold text-white bg-eduai-primary hover:bg-blue-700 rounded-lg transition shadow-sm"
                    >
                      <Download className="w-3 h-3" /> {t('folder_detail.download')}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* COLUMNA DERECHA: ENTREGAS (4 cols) */}
        <div className="lg:col-span-4">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sticky top-6">
            <div className="flex items-center justify-between mb-6">
              <h3 className="font-black text-lg text-eduai-deep flex items-center gap-2">
                <UsersIcon className="w-5 h-5" /> {t('folder_detail.delivery_status')}
              </h3>
              <span className="text-xs font-bold bg-gray-100 px-2 py-1 rounded-full text-gray-600">
                {ESTUDIANTES_TAREA.filter(e => e.estado === 'entregado').length}/{ESTUDIANTES_TAREA.length}
              </span>
            </div>

            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
              {ESTUDIANTES_TAREA.map((estudiante) => {
                const styles = getEstadoStyles(estudiante.estado);
                const isNotViewed = estudiante.estado === 'no_visto';
                
                return (
                  <div key={estudiante.id} className={`flex items-center justify-between p-3 rounded-xl border transition ${isNotViewed ? 'border-gray-100 bg-gray-50/50 opacity-60' : 'border-gray-100 hover:bg-gray-50'}`}>
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm ${styles.bg}`}>
                        {estudiante.nombre.charAt(0)}
                      </div>
                      <div className={isNotViewed ? 'opacity-70' : ''}>
                        <p className={`font-bold text-sm line-clamp-1 ${styles.text}`}>{estudiante.nombre}</p>
                        <p className="text-xs text-gray-500">
                          {estudiante.estado === 'entregado'
                            ? `${t('folder_detail.grade')} ${estudiante.nota} • ${estudiante.hora}`
                            : estudiante.estado === 'visto_pendiente'
                              ? `${t('folder_detail.viewed_on')} ${estudiante.hora} · ${t('folder_detail.viewed_not_submitted')}`
                              : t('folder_detail.folder_not_opened')}
                        </p>
                      </div>
                    </div>
                    {styles.icon}
                  </div>
                );
              })}
            </div>
            
            <div className="mt-6 pt-4 border-t border-gray-100 space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-gray-600"><div className="w-3 h-3 rounded-full bg-green-500"></div> {t('folder_detail.delivered')}</div>
              <div className="flex items-center gap-2 text-xs font-medium text-gray-600"><div className="w-3 h-3 rounded-full bg-red-500"></div> {t('folder_detail.viewed_pending')}</div>
              <div className="flex items-center gap-2 text-xs font-medium text-gray-400"><div className="w-3 h-3 rounded-full bg-gray-300"></div> {t('folder_detail.not_viewed')}</div>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL DE SUBIDA MEJORADO */}
      {mostrarModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden border-t-8 border-eduai-primary">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center">
              <h3 className="text-xl font-bold text-gray-800">{t('folder_detail.add_new_content')}</h3>
              <button type="button" onClick={() => setMostrarModal(false)} aria-label={t('folder_detail.close')} className="text-gray-400 hover:text-red-500"><X className="w-6 h-6" /></button>
            </div>
            
            <div className="p-6 space-y-4">
              {/* Nombre Personalizado */}
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t('folder_detail.file_or_task_name')}</label>
                <input 
                  type="text" 
                  value={nombreArchivo}
                  onChange={(e) => setNombreArchivo(e.target.value)}
                  placeholder={t('folder_detail.name_placeholder')}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-eduai-primary outline-none font-medium"
                />
              </div>

              {/* Fechas de Disponibilidad */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t('folder_detail.available_from')}</label>
                  <input 
                    type="date" 
                    value={fechaDesde}
                    onChange={(e) => setFechaDesde(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-eduai-primary outline-none text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t('folder_detail.available_until')}</label>
                  <input 
                    type="date" 
                    value={fechaHasta}
                    onChange={(e) => setFechaHasta(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-eduai-primary outline-none text-sm"
                  />
                </div>
              </div>

              {/* Selector de Archivo */}
              <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:bg-blue-50/30 hover:border-blue-300 transition cursor-pointer relative group">
                <input type="file" onChange={handleFileChange} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                <Upload className="w-8 h-8 text-gray-400 mx-auto mb-2 group-hover:text-eduai-primary transition" />
                <p className="font-bold text-gray-700 group-hover:text-eduai-primary">
                  {archivoSeleccionado ? archivoSeleccionado.name : t('folder_detail.select_file')}
                </p>
                <p className="text-xs text-gray-500 mt-1">{t('folder_detail.file_size_limit')}</p>
              </div>
            </div>

            <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-3">
              <button onClick={() => setMostrarModal(false)} className="px-4 py-2 text-gray-600 font-bold hover:bg-gray-200 rounded-lg">{t('folder_detail.cancel')}</button>
              <button onClick={handlePublicar} className="px-6 py-2 bg-eduai-primary text-white font-bold rounded-lg hover:bg-blue-700 shadow-md">{t('folder_detail.publish_now')}</button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}