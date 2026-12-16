export function calendarQueue(poll: boolean, refresh: () => Promise<unknown>) {
  let tail = Promise.resolve()
  function run<T>(operation: () => T | Promise<T>) {
    const result = tail.then(operation)
    tail = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }
  let pending: NodeJS.Timeout | undefined
  function pollOnce() {
    void run(refresh).catch(() => console.warn('Sync failed. Retrying on next poll.'))
  }
  function afterChange() {
    if (!poll) return
    clearTimeout(pending)
    pending = setTimeout(pollOnce, 3000)
  }
  const timer = poll ? setInterval(pollOnce, 180000) : undefined
  afterChange()
  async function close() {
    clearInterval(timer)
    clearTimeout(pending)
    await tail
  }
  return { run, afterChange, close }
}
