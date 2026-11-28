import { createContext, useContext, useEffect, useReducer, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { countdownReducer, type CountdownState } from '../lib/countdown'

interface StopwatchState {
  elapsed: number
  startedAt: number | null
}

interface StopwatchContextValue {
  state: StopwatchState
  start: () => void
  pause: () => void
  reset: () => void
  mode: 'stopwatch' | 'countdown'
  setMode: (mode: 'stopwatch' | 'countdown') => void
  countdown: CountdownState
  startCountdown: (duration: number) => void
  pauseCountdown: () => void
  resetCountdown: () => void
}

const StopwatchContext = createContext<StopwatchContextValue | null>(null)

export function StopwatchProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const location = useLocation()
  const [state, setState] = useState<StopwatchState>({ elapsed: 0, startedAt: null })
  const [mode, setMode] = useState<'stopwatch' | 'countdown'>('stopwatch')
  const [countdown, dispatch] = useReducer(countdownReducer, { duration: 300000, remaining: 300000, startedAt: null, finished: false })
  const [noticeDismissed, setNoticeDismissed] = useState(false)

  useEffect(() => {
    if (countdown.startedAt === null) return
    const tick = () => dispatch({ type: 'tick', now: Date.now() })
    const interval = window.setInterval(tick, 200)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [countdown.startedAt])

  return <StopwatchContext.Provider value={{
    state, mode, setMode, countdown,
    start: () => setState(current => current.startedAt === null ? { ...current, startedAt: Date.now() } : current),
    pause: () => setState(current => current.startedAt === null ? current : {
      elapsed: current.elapsed + Math.max(0, Date.now() - current.startedAt),
      startedAt: null,
    }),
    reset: () => setState({ elapsed: 0, startedAt: null }),
    startCountdown: duration => { dispatch({ type: 'start', duration, now: Date.now() }); setNoticeDismissed(false) },
    pauseCountdown: () => dispatch({ type: 'pause', now: Date.now() }),
    resetCountdown: () => { dispatch({ type: 'reset' }); setNoticeDismissed(false) },
  }}>
    {children}
    {countdown.finished && !noticeDismissed && location.pathname !== '/cronometro' && <div role="alert" className="fixed bottom-6 left-4 right-4 z-[90] flex items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-xl sm:left-auto sm:max-w-sm">
      <div><p className="font-bold">{t('stopwatch.finished')}</p><Link to="/cronometro" className="mt-1 inline-block text-sm font-semibold underline">{t('stopwatch.open_timer')}</Link></div>
      <button type="button" onClick={() => setNoticeDismissed(true)} aria-label={t('stopwatch.dismiss')} className="rounded-lg p-2"><X className="h-5 w-5" /></button>
    </div>}
  </StopwatchContext.Provider>
}

export function useStopwatch() {
  const value = useContext(StopwatchContext)
  if (!value) throw new Error('useStopwatch requires StopwatchProvider')
  return value
}
