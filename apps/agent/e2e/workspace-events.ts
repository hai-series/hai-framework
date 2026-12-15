import type { APIResponse, Route } from '@playwright/test'
import type { TaskView } from '../src/lib/client.js'

export function viewAfter(route: Route) {
  const request = route.request()
  const url = new URL(request.url())
  const checkpoint = request.headers()['last-event-id'] ?? url.searchParams.get('checkpoint')
  return Number(checkpoint?.split(':').at(-2) ?? url.searchParams.get('after') ?? 0)
}

export function fetchTaskSnapshot(route: Route) {
  const url = new URL(route.request().url())
  url.searchParams.delete('stream')
  url.searchParams.delete('checkpoint')
  url.searchParams.set('after', String(viewAfter(route)))
  return route.fetch({ url: url.href })
}

export function fulfillTaskView(route: Route, response: APIResponse, view: TaskView) {
  if (new URL(route.request().url()).searchParams.get('stream') !== '1')
    return route.fulfill({ response, json: view })
  const receipt = view.turns.at(-1)?.receipt
  const resume = receipt
    ? `id: ${receipt}:${view.generation ?? '-'}:${view.events.at(-1)?.sequence ?? viewAfter(route)}:0\n`
    : ''
  // 事件夹具每次返回一帧，客户端在下一次连接时携带 Last-Event-ID。
  return route.fulfill({
    status: response.status(),
    contentType: 'text/event-stream',
    body: `retry: 100\n${resume}event: workspace\ndata: ${JSON.stringify(view)}\n\n`,
  })
}

/** 识别 route 或响应已被 Playwright 生命周期释放的竞态错误（reload、导航或页面关闭）。 */
function isRouteLifecycleGoneError(error: unknown): boolean {
  return error instanceof Error
    && /has been disposed|has been closed|was detached|got detached/i.test(error.message)
}

/**
 * 包装 route 回调：reload 与进行中的 route.fetch 并发时，请求会被导航释放，
 * 回包前再读取响应即抛生命周期错误。这类夹具竞态不反映被测行为，直接忽略；
 * 其余错误继续抛出，避免掩盖真实的夹具问题。
 */
export function guardRoute(handler: (route: Route) => Promise<unknown>): (route: Route) => Promise<void> {
  return async (route) => {
    try {
      await handler(route)
    }
    catch (error) {
      if (!isRouteLifecycleGoneError(error)) {
        throw error
      }
    }
  }
}
