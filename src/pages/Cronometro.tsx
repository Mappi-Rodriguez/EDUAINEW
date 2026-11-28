import './Cronometro.css'
import { useEffect, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useStopwatch } from '../contexts/StopwatchContext'
import { countdownRemaining, parseCountdownDuration } from '../lib/countdown'

export default function Cronometro() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { state, start, pause, reset, mode, setMode, countdown, startCountdown, pauseCountdown, resetCountdown } = useStopwatch()
  const [now, setNow] = useState(Date.now)
  const [minutes, setMinutes] = useState(() => String(Math.floor(countdown.duration / 60000)))
  const [inputSeconds, setInputSeconds] = useState(() => String(countdown.duration / 1000 % 60))
  const [error, setError] = useState('')

  useEffect(() => {
    if (state.startedAt === null && countdown.startedAt === null) return
    setNow(Date.now())
    const interval = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(interval)
  }, [state.startedAt, countdown.startedAt])

  if (user?.rol !== 'teacher') return <p role="status">{t('stopwatch.teacher_only')}</p>

  const isCountdown = mode === 'countdown'
  const running = (isCountdown ? countdown.startedAt : state.startedAt) !== null

  const seconds = isCountdown
    ? Math.ceil(countdownRemaining(countdown, now) / 1000)
    : Math.floor((state.elapsed + (state.startedAt === null ? 0 : Math.max(0, now - state.startedAt))) / 1000)

  const display = [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60
  ].map(value => String(value).padStart(2, '0')).join(':')

  const toggle = () => {
    if (!isCountdown) {
      if (running) pause()
      else start()
      return
    }

    if (running) {
      pauseCountdown()
      return
    }

    try {
      startCountdown(parseCountdownDuration(minutes, inputSeconds))
      setError('')
    } catch {
      setError(t('stopwatch.invalid_duration'))
    }
  }

  const resetTimer = () => {
    if (!isCountdown) {
      reset()
      return
    }

    resetCountdown()
    setMinutes(String(Math.floor(countdown.duration / 60000)))
    setInputSeconds(String(countdown.duration / 1000 % 60))
    setError('')
  }

  return (
    <div className="edu-cronometro mx-auto max-w-4xl space-y-6 p-4 sm:p-6">

      <header className="cr-banner">
        <div className="cr-content">
          <h1 className="cr-title">{t('stopwatch.title')}</h1>
          <div className="cr-line" />
        </div>

        <div className="cr-stars" aria-hidden="true">
          <span>✦</span>
          <span>✧</span>
          <span>✦</span>
          <span>✧</span>
          <span>✦</span>
          <span>✧</span>
        </div>
      </header>

      <section className={`cr-panel ${running ? 'cr-running' : ''}`}>

        <label className="cr-label mx-auto mb-6 block max-w-sm text-left">
          {t('stopwatch.mode')}

          <select
            value={mode}
            onChange={event => {
              if (
                event.target.value === 'stopwatch' ||
                event.target.value === 'countdown'
              ) {
                setMode(event.target.value)
                setError('')
              }
            }}
            className="mt-2 w-full rounded-xl p-3"
          >
            <option value="stopwatch">
              {t('stopwatch.title')}
            </option>

            <option value="countdown">
              {t('stopwatch.countdown')}
            </option>
          </select>
        </label>

        {isCountdown && (
          <div className="mx-auto mb-6 grid max-w-sm grid-cols-2 gap-3 text-left">

            <label className="cr-label min-w-0">
              {t('stopwatch.minutes')}

              <input
                type="number"
                min={0}
                step={1}
                value={minutes}
                disabled={running}
                onChange={event => setMinutes(event.target.value)}
                className="mt-2 w-full rounded-xl p-3"
              />
            </label>

            <label className="cr-label min-w-0">
              {t('stopwatch.seconds')}

              <input
                type="number"
                min={0}
                max={59}
                step={1}
                value={inputSeconds}
                disabled={running}
                onChange={event => setInputSeconds(event.target.value)}
                className="mt-2 w-full rounded-xl p-3"
              />
            </label>

          </div>
        )}

        {error && (
          <p role="alert" className="cr-error">
            {error}
          </p>
        )}

        <div className="cr-display">

          <div className="cr-display-top">
            <span className="cr-indicator" />

            <span>
              {t(isCountdown ? 'stopwatch.countdown' : 'stopwatch.title')}
            </span>
          </div>

          <p
            className="cr-numbers"
            aria-label={t(isCountdown ? 'stopwatch.remaining' : 'stopwatch.elapsed')}
          >
            {display}
          </p>

          <div className="cr-time-labels" aria-hidden="true">
            <span>HORAS</span>
            <span>MINUTOS</span>
            <span>SEGUNDOS</span>
          </div>

        </div>

        {countdown.finished && (
          <p role="alert" className="cr-finished">
            {t('stopwatch.finished')}
          </p>
        )}

        <div className="cr-buttons">

          <button
            type="button"
            onClick={toggle}
            className="cr-start"
          >
            {running
              ? <Pause className="h-5 w-5" />
              : <Play className="h-5 w-5" />
            }

            {t(running ? 'stopwatch.pause' : 'stopwatch.start')}
          </button>

          <button
            type="button"
            onClick={resetTimer}
            className="cr-reset"
          >
            <RotateCcw className="h-5 w-5" />

            {t('stopwatch.reset')}
          </button>

        </div>

        <p className="cr-note">
          {t('stopwatch.navigation')}
        </p>

      </section>
    </div>
  )
}