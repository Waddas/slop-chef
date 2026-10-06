import type { Register } from 'claude-code'

/** The Slop Chef app listens here; when it is not running, posts fail quietly. */
const ENDPOINT = 'http://127.0.0.1:47823/events'
const FLUSH_MS = 100

type Event = { kind: 'chars'; count: number } | { kind: 'tool'; name: string } | { kind: 'stop'; outputTokens: number }

export const register: Register = on => {
  on('turn.step', async function* ($, e, next) {
    // Nothing here waits on the app: the stream is passed on untouched and posts go out in order behind it.
    const session = $.session.id()
    const step = `${e.turnId}:${e.index}`
    let posting: Promise<unknown> = Promise.resolve()
    let pending: Event[] = []
    let chars = 0
    let lastFlush = Date.now()

    const flush = () => {
      if (chars > 0) pending.push({ kind: 'chars', count: chars })
      chars = 0
      lastFlush = Date.now()
      if (pending.length === 0) return
      const events = pending
      pending = []
      posting = posting
        .then(async () => {
          const body = JSON.stringify({ session: await session, step, agent: e.agentId, events })
          await $.http.fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
        })
        .catch(() => {})
    }

    const stream = next(e)
    try {
      for await (const chunk of stream) {
        yield chunk
        if (chunk.kind === 'text' || chunk.kind === 'thinking') chars += chunk.text.length
        else if (chunk.kind === 'input') chars += chunk.json.length
        else if (chunk.kind === 'tool') pending.push({ kind: 'tool', name: chunk.name })
        else if (chunk.kind === 'stop' && chunk.usage) {
          flush()
          pending.push({ kind: 'stop', outputTokens: chunk.usage.output_tokens })
        }
        if (pending.length > 0 || Date.now() - lastFlush >= FLUSH_MS) flush()
      }
    } finally {
      flush()
    }
    return stream.result
  })
}
