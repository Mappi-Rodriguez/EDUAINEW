import { useCallback, useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

export interface GradeRequest {
  student_id: string
  source: 'assignment' | 'content'
  target_id: string
  teacher_id: string
  requested_at: string
  reviewed_at: string | null
  student_seen_at: string | null
  submitted_at: string | null
  student_name: string
  title: string
  response_text: string | null
  response_name: string | null
  response_path: string | null
  class_grade: string | null
  class_section: string | null
  score: number | null
}

export const gradeRequestChanged = () => window.dispatchEvent(new Event('eduai-grade-requests-changed'))
export const gradeRequestNeedsReview = (request: GradeRequest) => request.score === null
  || Boolean(request.submitted_at && request.reviewed_at && new Date(request.submitted_at) > new Date(request.reviewed_at))

function isGradeRequest(value: unknown): value is GradeRequest {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  const nullableText = (item: unknown) => item === null || typeof item === 'string'
  return typeof row.student_id === 'string' && (row.source === 'assignment' || row.source === 'content')
    && typeof row.target_id === 'string' && typeof row.teacher_id === 'string'
    && typeof row.requested_at === 'string' && nullableText(row.reviewed_at) && nullableText(row.student_seen_at) && nullableText(row.submitted_at)
    && typeof row.student_name === 'string' && typeof row.title === 'string'
    && nullableText(row.response_text) && nullableText(row.response_name) && nullableText(row.response_path)
    && nullableText(row.class_grade) && nullableText(row.class_section)
    && (row.score === null || typeof row.score === 'number')
}

export function useGradeRequests(userId?: string, role?: string) {
  const [requests, setRequests] = useState<GradeRequest[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion(value => value + 1), [])

  useEffect(() => {
    let active = true
    let running = false
    async function load() {
      if (!userId || !['teacher', 'student'].includes(role || '')) {
        setRequests([])
        setError('')
        setLoading(false)
        return
      }
      if (!isSupabaseConfigured) {
        setError('Supabase no está configurado.')
        setLoading(false)
        return
      }
      if (running) return
      running = true
      try {
        const { data, error: failure } = await supabase.rpc('grade_request_inbox')
        if (failure) throw new Error(failure.message)
        const result: unknown = data
        if (!Array.isArray(result) || !result.every(isGradeRequest)) throw new Error('Respuesta inválida del servidor.')
        if (active) { setRequests(result); setError('') }
      } catch (failure) {
        if (active) { setRequests([]); setError(failure instanceof Error ? failure.message : String(failure)) }
      } finally {
        running = false
        if (active) setLoading(false)
      }
    }
    void load()
    const interval = window.setInterval(() => void load(), 30_000)
    const onFocus = () => void load()
    window.addEventListener('focus', onFocus)
    window.addEventListener('eduai-grade-requests-changed', onFocus)
    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('eduai-grade-requests-changed', onFocus)
    }
  }, [userId, role, version])

  return { requests, error, loading, refresh }
}
