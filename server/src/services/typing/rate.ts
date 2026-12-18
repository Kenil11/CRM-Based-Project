/** Fixed-window account limits shared by all connections for one action. */
export class RateLimit {
  private windows = new Map<string, { count: number; expires: number }>()
  private sweepAt = 0

  constructor(private readonly limit: number, private readonly durationMs: number) {}

  allow(key: string, now = Date.now()) {
    if (now >= this.sweepAt) {
      for (const [id, window] of this.windows) {
        if (window.expires <= now) this.windows.delete(id)
      }
      this.sweepAt = now + this.durationMs
    }
    const current = this.windows.get(key)
    if (!current || now >= current.expires) {
      this.windows.set(key, { count: 1, expires: now + this.durationMs })
      return true
    }
    return ++current.count <= this.limit
  }
}

/** Absorb short network bursts without permitting an entire pasted passage. */
export class KeyBudget {
  private remaining = 8
  constructor(private at: number) {}

  allow(count: number, now: number) {
    const available = Math.min(32, this.remaining + Math.max(0, now - this.at) * 0.035)
    if (count > available) return false
    this.remaining = available - count
    this.at = now
    return true
  }
}
