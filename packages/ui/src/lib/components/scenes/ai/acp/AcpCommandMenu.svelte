<!--
  @component AcpCommandMenu
  列出当前会话的斜杠命令，选中后由宿主填充输入内容。

  @example
  ```svelte
  <script lang="ts">
    import { AcpCommandMenu } from '@h-ai/ui/components/scenes/ai/index'
    let prompt = $state('')
  </script>
  <AcpCommandMenu commands={[{ name: 'review', description: '审查当前变更' }]} onselect={command => { prompt = '/' + command.name }} />
  ```
-->
<script lang='ts'>
  import type { AcpCommand } from './acp-types.js'
  import { uiM } from '../../../../messages.js'
  import Button from '../../../primitives/Button.svelte'

  const {
    commands,
    onselect,
    disabled = false,
  }: {
    commands: readonly AcpCommand[]
    onselect: (command: AcpCommand) => void
    disabled?: boolean
  } = $props()

  let menu = $state<HTMLDetailsElement>()

  function close() {
    if (menu) {
      menu.open = false
      menu.querySelector('summary')?.focus()
    }
  }

  function select(command: AcpCommand) {
    close()
    onselect(command)
  }
</script>

<svelte:window onkeydown={(event) => {
  if (event.key === 'Escape' && menu?.open && event.target instanceof Node && menu.contains(event.target)) {
    event.preventDefault()
    close()
  }
}} />

{#if commands.length && !disabled}
  <details bind:this={menu} class='relative w-fit'>
    <summary class='btn btn-ghost btn-sm list-none'>{uiM('acp_commands')}</summary>
    <ul aria-label={uiM('acp_commands')} class='max-h-60 w-full min-w-48 overflow-auto rounded-box border border-base-300 bg-base-100 p-1 sm:absolute sm:bottom-full sm:z-10 sm:w-72'>
      {#each commands as command (command.name)}
        <li>
          <Button variant='ghost' class='h-auto w-full flex-col items-start gap-0.5 px-2 py-1.5 text-left whitespace-normal' onclick={() => select(command)}>
            <span class='font-mono text-sm break-all'>/{command.name.replace(/^\//, '')}{#if command.inputHint} <span class='text-base-content/65'>{command.inputHint}</span>{/if}</span>
            {#if command.description}
              <span class='text-xs font-normal break-words text-base-content/70'>{command.description}</span>
            {/if}
          </Button>
        </li>
      {/each}
    </ul>
  </details>
{/if}
