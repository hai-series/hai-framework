/// <reference types="@sveltejs/kit" />

import '@h-ai/ui/auto-import'

/**
 * hai Admin Console - 类型声明
 */

declare global {
  const __HAI_BUILD_METADATA__: { appVersion: string, buildId: string, commit: string }
  namespace App {
    interface Error {
      code?: string
      message: string
    }

    interface Locals {
      /** 请求 ID */
      requestId: string
      traceId?: string
      /** 原始 Access Token（由 session guard 注入，受保护路由可直接使用） */
      accessToken?: string
      /** 用户会话 */
      session?: {
        userId: string
        username: string
        displayName?: string
        avatarUrl?: string
        roles: string[]
        permissions: string[]
      }
      /** 当前语言 */
      locale?: string
    }

    interface PageData {
      /** 用户信息 */
      user?: {
        id: string
        username: string
        displayName?: string
        avatarUrl?: string
        roles: string[]
        permissions: string[]
      }
    }

    // interface PageState {}
    // interface Platform {}
  }
}

export { }
