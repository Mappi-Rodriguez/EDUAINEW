import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countdownReducer, countdownRemaining, parseCountdownDuration } from '../src/lib/countdown.ts'

const initial = () => ({ duration: 5000, remaining: 5000, startedAt: null, finished: false })

test('duration accepts minutes and seconds, rejecting empty, fractional and unsafe values', () => {
  assert.equal(parseCountdownDuration('2', '15'), 135000)
  assert.equal(parseCountdownDuration('0', '1'), 1000)
  for (const [minutes, seconds] of [['', '1'], ['1', ''], ['0', '0'], ['-1', '0'], ['1.5', '0'], ['0', '60'], ['0', '-1'], ['0', '1.5'], ['Infinity', '0'], [String(Number.MAX_SAFE_INTEGER), '0']]) {
    assert.throws(() => parseCountdownDuration(minutes, seconds), RangeError)
  }
})

test('pause and resume preserve remaining time across navigation-length gaps', () => {
  let state = countdownReducer(initial(), { type: 'start', duration: 5000, now: 1000 })
  assert.equal(countdownRemaining(state, 2500), 3500)
  state = countdownReducer(state, { type: 'pause', now: 2500 })
  assert.equal(countdownRemaining(state, 100000), 3500)
  state = countdownReducer(state, { type: 'start', duration: 5000, now: 100000 })
  assert.equal(countdownRemaining(state, 101000), 2500)
})

test('expiry clamps to zero after browser suspension and restart restores the duration', () => {
  let state = countdownReducer(initial(), { type: 'start', duration: 5000, now: 1000 })
  assert.equal(countdownRemaining(state, 500), 5000)
  assert.equal(countdownRemaining(state, 100000), 0)
  state = countdownReducer(state, { type: 'tick', now: 100000 })
  assert.equal(state.finished, true)
  assert.equal(state.startedAt, null)
  assert.equal(state.remaining, 0)
  state = countdownReducer(state, { type: 'start', duration: 5000, now: 200000 })
  assert.equal(countdownRemaining(state, 200000), 5000)
})

test('changing duration starts fresh, reset restores it, and running countdown ignores another start', () => {
  let state = countdownReducer(initial(), { type: 'start', duration: 5000, now: 1000 })
  assert.equal(countdownReducer(state, { type: 'start', duration: 10000, now: 2000 }), state)
  state = countdownReducer(state, { type: 'pause', now: 3000 })
  state = countdownReducer(state, { type: 'start', duration: 10000, now: 4000 })
  assert.equal(countdownRemaining(state, 5000), 9000)
  state = countdownReducer(state, { type: 'reset' })
  assert.deepEqual(state, { duration: 10000, remaining: 10000, startedAt: null, finished: false })
})