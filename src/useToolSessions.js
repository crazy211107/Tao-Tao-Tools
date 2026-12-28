import { useLayoutEffect, useSyncExternalStore } from 'react'
import { createToolSessions } from './toolSessions'

const key = 'tao:session-hours'
function preference() {
  try {
    const value = localStorage.getItem(key)
    return value == null ? 8 : Number(value)
  } catch {
    return 8
  }
}
export const sessions = createToolSessions({ hours: preference() })
export function configureRetention(hours, page) {
  sessions.configure(hours, page)
  try {
    localStorage.setItem(key, String(hours))
  } catch {}
}
// Only connected views supply a snapshot. Login forms, confirmations and requests are never retained.
export function useKeepSession(id, value) {
  const generation = sessions.snapshot().generation[id]
  useLayoutEffect(() => {
    sessions.save(id, value, generation)
  })
  useLayoutEffect(() => () => sessions.leave(id), [id])
}
export function useToolSessions(page) {
  const state = useSyncExternalStore(sessions.subscribe, sessions.snapshot)
  useLayoutEffect(() => {
    sessions.touch(page)
    const input = (e) => {
      const before = sessions.snapshot().generation[page]
      sessions.touch(page)
      if (before !== sessions.snapshot().generation[page]) {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }
    const clear = () => sessions.clear()
    const events = ['pointerdown', 'keydown', 'wheel', 'click']
    for (const type of events) window.addEventListener(type, input, { capture: true, passive: false })
    window.addEventListener('focus', sessions.expire)
    document.addEventListener('visibilitychange', sessions.expire)
    window.addEventListener('pagehide', clear)
    return () => {
      for (const type of events) window.removeEventListener(type, input, true)
      window.removeEventListener('focus', sessions.expire)
      document.removeEventListener('visibilitychange', sessions.expire)
      window.removeEventListener('pagehide', clear)
    }
  }, [page])
  return state
}
