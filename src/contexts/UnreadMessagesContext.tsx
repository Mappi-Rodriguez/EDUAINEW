import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

interface UnreadState {
  counts: Record<string, number>
  total: number
  error: string
  refresh: () => Promise<void>
  markRead: (conversationId: string, messageId: string) => Promise<boolean>
}
const Context = createContext<UnreadState | null>(null)

export function UnreadMessagesProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const { t } = useTranslation()
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [error, setError] = useState('')
  const alive = useRef(false)
  const sequence = useRef(0)
  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) return
    const current = ++sequence.current
    try {
      const { data, error: failure } = await supabase.rpc('get_direct_unread_counts')
      if (failure) throw failure
      if (!Array.isArray(data) || !data.every(row => typeof row.conversation_id === 'string'
        && Number.isSafeInteger(row.unread_count) && row.unread_count >= 0)) throw new Error('invalid_unread_counts')
      if (!alive.current || current !== sequence.current) return
      const next = Object.fromEntries(data.map(row => [row.conversation_id, row.unread_count]))
      setCounts(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
      setError('')
    } catch {
      console.error('Messaging: unread counts unavailable')
      if (alive.current && current === sequence.current) setError(t('messages.unread_error'))
    }
  }, [t])

  const markRead = useCallback(async (conversationId: string, messageId: string) => {
    try {
      const { error: failure } = await supabase.rpc('mark_direct_conversation_read', {
        p_conversation_id: conversationId, p_message_id: messageId,
      })
      if (failure) throw failure
      await refresh()
      return true
    } catch {
      console.error('Messaging: read receipt could not be saved')
      if (alive.current) setError(t('messages.read_error'))
      return false
    }
  }, [refresh, t])

  useEffect(() => {
    alive.current = true
    void refresh()
    const update = () => { if (document.visibilityState === 'visible') void refresh() }
    const channel = supabase.channel(`unread-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, update)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'direct_participants', filter: `user_id=eq.${userId}` }, update)
      .subscribe()
    const timer = window.setInterval(update, 10000)
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      alive.current = false; sequence.current++
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
      void supabase.removeChannel(channel)
    }
  }, [refresh, userId])
  return <Context.Provider value={{ counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0), error, refresh, markRead }}>{children}</Context.Provider>
}

export function useUnreadMessages() {
  const context = useContext(Context)
  if (!context) throw new Error('UnreadMessagesProvider is required')
  return context
}
