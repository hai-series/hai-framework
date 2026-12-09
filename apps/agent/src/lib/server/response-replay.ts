import type { ACPPlatformPolicy } from '@h-ai/ai'
import type { CacheConfig } from '@h-ai/cache'
import { cache } from '@h-ai/cache'

const ttlMs = 60 * 60_000
const maxLength = 1024
let replay: ReturnType<typeof cache.createRedisReplay> | undefined

export function startResponseReplay(config: CacheConfig) {
  if (config.type === 'redis')
    replay = cache.createRedisReplay(config, { ttlMs, maxLength })
}

export function stopResponseReplay() {
  replay?.close()
  replay = undefined
}

function key(receipt: string, generation: string) {
  return `hai:agent:response:${receipt}:${generation}`
}

export function responsePublisher(): ACPPlatformPolicy['publishText'] {
  const active = replay
  if (active) {
    return ({ executionId, generation, sequence, text }, signal) => signal.aborted
      ? Promise.resolve(false)
      : active.append(key(executionId, generation), sequence, text)
  }
}

export function readResponseFragments(receipt: string, generation: string, after: number) {
  return replay?.read(key(receipt, generation), after, 32)
}
