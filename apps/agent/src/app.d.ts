declare global {
  namespace App {
    interface Locals {
      requestId?: string
      traceId?: string
      agentUser?: { id: string, name: string }
    }
  }
}
export {}
