// In-memory only. The clock is independent for each service and never renewed by polling.
export const durations = [0, 1, 8, 24, 72]
export function createToolSessions({
  now = Date.now,
  hours = 8,
  schedule = setTimeout,
  cancel = clearTimeout,
} = {}) {
  const entries = new Map(),
    subs = new Set()
  let timer
  let state = {
    hours: durations.includes(hours) ? hours : 8,
    active: [],
    generation: { kafka: 0, tdengine: 0, mongo: 0 },
  }
  const publish = (removed = []) => {
    const generation = { ...state.generation }
    for (const id of removed) generation[id]++
    state = { ...state, active: [...entries.keys()], generation }
    for (const sub of subs) sub()
  }
  const until = (entry) => (state.hours === 0 ? Infinity : entry.last + state.hours * 3600000)
  function arm() {
    cancel(timer)
    const next = Math.min(...Array.from(entries.values(), until))
    if (Number.isFinite(next))
      timer = schedule(
        () => {
          expire()
          arm()
        },
        Math.max(1, next - now()),
      )
  }
  function clear(ids = [...entries.keys()]) {
    const removed = ids.filter((id) => entries.delete(id))
    if (removed.length) {
      publish(removed)
      arm()
    }
  }
  function expire() {
    const t = now()
    clear([...entries.keys()].filter((id) => until(entries.get(id)) <= t))
  }
  function touch(id) {
    expire()
    const row = entries.get(id)
    if (row) row.last = now()
  }
  return {
    subscribe(fn) {
      subs.add(fn)
      return () => subs.delete(fn)
    },
    snapshot: () => state,
    get(id) {
      const row = entries.get(id)
      return row && until(row) > now() ? row.value : undefined
    },
    save(id, value, generation) {
      // Ignore any last render from a session that was explicitly removed or timed out.
      if (generation !== state.generation[id]) return
      const old = entries.get(id)
      if (!value) {
        if (old) clear([id])
        return
      }
      if (old) {
        old.value = value
        return
      }
      entries.set(id, { value, last: now() })
      publish()
      arm()
    },
    leave(id) {
      if (!state.hours) clear([id])
    },
    configure(hours, current) {
      if (!durations.includes(hours)) return
      expire()
      state = { ...state, hours }
      if (hours === 0) clear([...entries.keys()].filter((id) => id !== current))
      expire()
      publish()
      arm()
    },
    clear,
    expire,
    touch,
  }
}
