export interface CountdownState {
  duration: number
  remaining: number
  startedAt: number | null
  finished: boolean
}

type CountdownAction =
  | { type: 'start'; duration: number; now: number }
  | { type: 'pause' | 'tick'; now: number }
  | { type: 'reset' }

export function parseCountdownDuration(minutes: string, seconds: string): number {
  const mins = Number(minutes), secs = Number(seconds)
  const duration = (mins * 60 + secs) * 1000
  if (!minutes.trim() || !seconds.trim() || !Number.isInteger(mins) || mins < 0
    || !Number.isInteger(secs) || secs < 0 || secs > 59 || !Number.isSafeInteger(duration) || duration <= 0) {
    throw new RangeError('invalid_duration')
  }
  return duration
}

export function countdownRemaining(state: CountdownState, now: number): number {
  return Math.max(0, state.remaining - (state.startedAt === null ? 0 : Math.max(0, now - state.startedAt)))
}

export function countdownReducer(state: CountdownState, action: CountdownAction): CountdownState {
  if (action.type === 'reset') return { ...state, remaining: state.duration, startedAt: null, finished: false }
  if (action.type === 'start') {
    if (!Number.isSafeInteger(action.duration) || action.duration <= 0) throw new RangeError('invalid_duration')
    if (state.startedAt !== null) return state
    return {
      duration: action.duration,
      remaining: action.duration !== state.duration || state.finished ? action.duration : state.remaining,
      startedAt: action.now,
      finished: false,
    }
  }
  if (state.startedAt === null) return state
  const remaining = countdownRemaining(state, action.now)
  if (action.type === 'tick' && remaining > 0) return state
  return { ...state, remaining, startedAt: null, finished: remaining === 0 }
}