import { AlertTriangle, Info } from 'lucide-react'

export default function AvisoPlataforma({ mensaje, nivel }: { mensaje: string; nivel: 'info' | 'warning' }) {
  if (!mensaje.trim()) return null
  const advertencia = nivel === 'warning'
  const Icono = advertencia ? AlertTriangle : Info
  return (
    <div role={advertencia ? 'alert' : 'status'} className={`flex items-start gap-2 px-4 py-2 text-sm ${advertencia ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100' : 'bg-blue-50 text-blue-900 dark:bg-blue-900/30 dark:text-blue-100'}`}>
      <Icono className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="whitespace-pre-line break-words">{mensaje}</p>
    </div>
  )
}
