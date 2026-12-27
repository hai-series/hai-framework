import { ui } from '@h-ai/ui/components/scenes/ai/index'

export function load() {
  const cli = 'pnpm dlx @h-ai/cli@latest'
  const fullstackCommand = `${cli} create my-app --type fullstack --frontends web --defaults`
  const install = [
    '```sh',
    fullstackCommand,
    'cd my-app',
    'pnpm dev',
    '```',
  ].join('\n')
  return {
    cli,
    fullstackCommand,
    install: ui.parseMarkdown(install),
  }
}
