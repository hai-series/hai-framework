import { refreshAll } from '$app/navigation'
import { apiContract } from '@h-ai/api-contract'
import { ui } from '@h-ai/ui'
import { z } from 'zod'
import * as m from '#lib/paraglide/messages.js'
import { apiFetch } from '#lib/utils/api.js'
import { sensitiveFetch } from './sensitive-actions.svelte.js'

export async function saveExternalSettings(operation: string, body: object) {
  try {
    const response = await sensitiveFetch(operation, operation.startsWith('credential.')
      ? '/api/credentials'
      : '/api/iam/providers', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const result = apiContract.haiResultSchema(z.object({
      saved: z.boolean(),
    })).parse(await response.json())
    if (!result.success) {
      ui.toast.error(ui.errorMessage(result.error, m.common_error()))
      return false
    }
    await refreshAll()
    ui.toast.success(m.common_success())
    return true
  }
  catch {
    ui.toast.error(m.common_network_error())
    return false
  }
}

// 凭证选择器只保存提示所需字段。继续输入 ID 可定位默认第一页以外的凭证。
const suggestions = apiContract.haiResultSchema(z.object({
  items: z.array(z.object({
    id: z.string(),
    name: z.string(),
    target: z.string(),
  })),
}))

export async function findLoginCredentials(service: string, target: string, keyword: string, signal: AbortSignal) {
  const query = new URLSearchParams({
    service,
    purpose: 'login',
    type: service === 'ldap'
      ? 'password'
      : 'clientSecret',
    enabled: 'true',
    authorized: 'true',
    keyword,
  })
  if (target)
    query.set('target', target)
  try {
    const response = await apiFetch(`/api/credentials?${query}`, { signal })
    const result = suggestions.parse(await response.json())
    if (signal.aborted)
      return []
    if (result.success)
      return result.data.items
    ui.toast.error(ui.errorMessage(result.error, m.common_error()))
  }
  catch {
    if (!signal.aborted)
      ui.toast.error(m.common_network_error())
  }
  return []
}
