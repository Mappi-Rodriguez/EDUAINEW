import { createContext, useContext, useState, type ReactNode } from 'react'

export interface VideoSelection {
  id: string
  esPlaylist: boolean
  title: string
  autoplay?: boolean
  siguientes?: string[]
}

interface VideoPlayerContextValue {
  activo: VideoSelection | null
  abrir: (video: VideoSelection) => void
  cerrar: () => void
}

const VideoPlayerContext = createContext<VideoPlayerContextValue | null>(null)

export function VideoPlayerProvider({ children }: { children: ReactNode }) {
  const [activo, setActivo] = useState<VideoSelection | null>(null)
  const abrir = (video: VideoSelection) => setActivo(video)
  return <VideoPlayerContext.Provider value={{ activo, abrir, cerrar: () => setActivo(null) }}>
    {children}
  </VideoPlayerContext.Provider>
}

export function useVideoPlayer() {
  const context = useContext(VideoPlayerContext)
  if (!context) throw new Error('useVideoPlayer requiere VideoPlayerProvider')
  return context
}
