export interface Profile {
  id: string
  username: string
  displayName?: string
  avatarUrl?: string
  email?: string
}

export interface VisionAnalysis {
  summary: string
  details: string[]
  tags: string[]
  confidence: number | null
}

export interface VisionRecord {
  id: string
  key: string
  imageUrl: string | null
  fileName: string
  mimeType: string
  prompt: string | null
  analysis: string
  tags: string[]
  confidence: number | null
  createdAt: number
}

type Result<T> = { status: 'ok', data: T } | { status: 'guest' | 'failed' }

/** 只有 HTTP 与业务返回均成功才能使用数据，未登录时单独引导。 */
async function request<T>(path: string, init?: RequestInit): Promise<Result<T>> {
  try {
    const response = await fetch(path, init)
    if (response.status === 401)
      return { status: 'guest' }
    if (response.ok) {
      const body: { success: boolean, data?: T } = await response.json()
      if (body.success === true && body.data != null)
        return { status: 'ok', data: body.data }
    }
  }
  catch {
    // 网络中断和非 JSON 响应均由页面提供重试入口。
  }
  return { status: 'failed' }
}

export function getProfile() {
  return request<Profile>('/api/user/profile')
}

export function signOut() {
  return request<{ loggedOut: boolean }>('/api/auth/logout', { method: 'POST' })
}

export function uploadPhoto(file: File) {
  const body = new FormData()
  body.append('file', file)
  return request<{ key: string }>('/api/upload', { method: 'POST', body })
}

export function getHistory() {
  return request<VisionRecord[]>('/api/vision/history')
}

export function recognize(file: File, prompt: string) {
  const body = new FormData()
  body.append('file', file)
  body.append('prompt', prompt)
  return request<{ analysis: VisionAnalysis }>('/api/vision/recognize', { method: 'POST', body })
}
