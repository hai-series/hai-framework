import type { APIResponse, Route } from '@playwright/test'
import type { TaskView } from '../src/lib/client.js'

export function viewAfter(route: Route) {
  const request = route.request()
  const resume = request.headers()['last-event-id']?.split(':').at(-1)
  const url = new URL(request.url())
  return Number(resume ?? url.searchParams.get('after') ?? 0)
}

export function fetchTaskSnapshot(route: Route) {
  const url = new URL(route.request().url())
  url.searchParams.delete('stream')
  url.searchParams.delete('receipt')
  return route.fetch({ url: url.href })
}

export function fulfillTaskView(route: Route, response: APIResponse, view: TaskView) {
  if (new URL(route.request().url()).searchParams.get('stream') !== '1')
    return route.fulfill({ response, json: view })
  const receipt = view.turns.at(-1)?.receipt
  const resume = receipt
    ? `id: ${receipt}:${view.events.at(-1)?.sequence ?? viewAfter(route)}\n`
    : ''
  // 事件夹具每次返回一帧，客户端在下一次连接时携带 Last-Event-ID。
  return route.fulfill({
    status: response.status(),
    contentType: 'text/event-stream',
    body: `retry: 100\n${resume}event: workspace\ndata: ${JSON.stringify(view)}\n\n`,
  })
}
