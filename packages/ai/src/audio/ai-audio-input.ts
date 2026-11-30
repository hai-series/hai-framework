/**
 * 等待异步输入时同时监听取消。
 * @example 模块内部上下文
 * ```ts
 * const value = await waitForAudioInput(async () => 'input', new AbortController().signal)
 * void value
 * ```
 */
export async function waitForAudioInput<T>(read: () => T | PromiseLike<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted()
  let abort!: () => void
  const cancellation = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  const value = await Promise.race([
    Promise.resolve().then(() => {
      signal.throwIfAborted()
      return read()
    }),
    cancellation,
  ]).finally(() => signal.removeEventListener('abort', abort))
  signal.throwIfAborted()
  return value
}

/**
 * 等待下一项输入时同时监听取消，并通知可协作的上游迭代器释放资源。
 * @example 模块内部上下文
 * ```ts
 * async function* segments() { yield 'input' }
 * for await (const value of readAudioInput(segments(), new AbortController().signal)) void value
 * ```
 */
export async function* readAudioInput<T>(input: AsyncIterable<T>, signal: AbortSignal): AsyncIterable<T> {
  const iterator = input[Symbol.asyncIterator]()
  let completed = false
  try {
    while (true) {
      const next = await waitForAudioInput(() => iterator.next(), signal)
      if (next.done) {
        completed = true
        return
      }
      yield next.value
    }
  }
  finally {
    // 上游可能还卡在 next()。请求其关闭，但不让上游阻塞本次取消或掩盖原错误。
    if (!completed)
      void Promise.resolve().then(() => iterator.return?.()).catch(() => {})
  }
}

/**
 * 双工传输在发送失败时立即关闭连接，唤醒接收方并保留原始输入错误。
 * @example 模块内部上下文
 * ```ts
 * const connection = { async* messages() { yield 'ack' }, close() {} }
 * for await (const value of receiveAudioWhileSending(connection, async () => {})) void value
 * ```
 */
export async function* receiveAudioWhileSending<T>(
  connection: { messages: () => AsyncIterable<T>, close: () => void },
  send: (signal: AbortSignal) => Promise<void>,
): AsyncIterable<T> {
  const sender = new AbortController()
  let failure: { cause: unknown } | undefined
  void send(sender.signal).catch((cause: unknown) => {
    if (!sender.signal.aborted) {
      failure = { cause }
      connection.close()
    }
  })

  try {
    for await (const message of connection.messages()) {
      if (failure)
        throw failure.cause
      yield message
    }
    if (failure)
      throw failure.cause
  }
  catch (error) {
    throw failure ? failure.cause : error
  }
  finally {
    sender.abort()
  }
}
