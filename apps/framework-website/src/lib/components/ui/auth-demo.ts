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
    login: action('login'),
    register: action('register'),
    sendOtp: action('sendOtp'),
    requestPasswordReset: action('requestPasswordReset'),
    confirmPasswordReset: action('confirmPasswordReset'),
    renewPassword: action('renewPassword'),
  }
}
