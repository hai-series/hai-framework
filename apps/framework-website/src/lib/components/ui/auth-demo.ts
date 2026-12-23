import type { AuthPanelActions, AuthPanelConfig } from '@h-ai/ui'
import { core } from '@h-ai/core'

export const demoConfig: AuthPanelConfig = {
  login: {
    password: true,
    ldap: false,
    email: true,
    sms: false,
  },
  register: { enabled: true },
  passwordReset: { enabled: true },
  password: {
    minLength: 8,
    maxLength: 128,
    requireUppercase: false,
    requireLowercase: false,
    requireNumber: false,
    requireSpecialChar: false,
  },
  otp: { length: 6, resendInterval: 60 },
  agreements: { showOnLogin: false, showOnRegister: false },
  ui: { variant: 'card' },
}

/** 只模拟面板交互。密码不参与判断，操作记录只接收事件名。 */
export function demoActions(report: (event: string) => void): AuthPanelActions {
  const action = (name: string) => async () => {
    report(name)
    return core.ok(undefined)
  }
  return {
    async login({ method, providerId, identifier }) {
      report('login')
      // 只有合作方目录的 alex 与本地账号同名。固定示例票据仅在预览内使用。
      if (method === 'ldap' && providerId === 'partners' && identifier === 'alex')
        return core.ok({ bindingRequired: true, username: 'alex', ticket: 'demo' })
      return core.ok(undefined)
    },
    bindExternal: action('bindExternal'),
    register: action('register'),
    sendOtp: action('sendOtp'),
    requestPasswordReset: action('requestPasswordReset'),
    confirmPasswordReset: action('confirmPasswordReset'),
    renewPassword: action('renewPassword'),
  }
}
