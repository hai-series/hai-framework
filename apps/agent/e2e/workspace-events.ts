import type { APIResponse, Frame, Page, Route } from '@playwright/test'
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

/** 只匹配 Playwright 路由和响应 API 的释放错误，断言和业务错误仍要暴露。 */
function isRouteLifecycleGoneError(error: unknown): boolean {
  if (!(error instanceof Error))
    return false
  const message = error.message.split('\n', 1)[0]!.replace(/^(?:route\.(?:fetch|fulfill|continue)|apiResponse\.(?:body|json)): /i, '')
  return [
    'Response has been disposed',
    'Fetch response has been disposed',
    'Request context disposed.',
    'Target page, context or browser has been closed',
    'Frame was detached',
  ].includes(message)
}

/** 在 Playwright 释放页面和响应前停止拦截，等待已经开始的轮询处理完毕。 */
export async function drainWorkspaceRoutes({ page }: { page: Page }): Promise<void> {
  await page.unrouteAll({ behavior: 'wait' })
}

/** 仅在请求所属页面关闭或同一帧已导航、移除时容忍已释放的请求。 */
export function guardRoute(handler: (route: Route) => Promise<unknown>): (route: Route) => Promise<void> {
  return async (route) => {
    const frame = route.request().frame()
    const page = frame.page()
    let navigated = false
    const trackNavigation = (changed: Frame) => {
      if (changed === frame)
        navigated = true
    }
    page.on('framenavigated', trackNavigation)
    try {
      await handler(route)
    }
    catch (error) {
      if (!(navigated || frame.isDetached() || page.isClosed()) || !isRouteLifecycleGoneError(error))
        throw error
    }
    finally {
      page.off('framenavigated', trackNavigation)
    }
  }
}
