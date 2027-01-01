<!--
  @component AcpConfigOptions
  展示智能体公布的会话配置。宿主提交变更并回传最新配置。

  @example
  ```svelte
  <script lang="ts">
    import { AcpConfigOptions } from '@h-ai/ui/components/scenes/ai/index'
    let enabled = $state(true)
  </script>
  <AcpConfigOptions options={[{ id: 'preview', label: '预览', type: 'boolean', value: enabled }]} onchange={(_, value) => { enabled = value === true }} />
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../../../types.js'
  import type { AcpConfigOption } from './acp-types.js'
  import { SvelteMap } from 'svelte/reactivity'
  import { uiM } from '../../../../messages.js'
  import { getDataAttributes } from '../../../../utils.js'
  import FormField from '../../../compounds/FormField.svelte'
  import Switch from '../../../primitives/Switch.svelte'

  /**
   * 宿主提供会话配置和值变更回调。数据属性透传到 fieldset。
   * @example 模块内部上下文
   * ```ts
   * function configProps(onchange: Props['onchange']): Props {
   *   return { options: [{ id: 'preview', label: '预览', type: 'boolean', value: true }], onchange, 'data-testid': 'agent-config' }
   * }
   * ```
   */
  interface Props extends DataAttributes {
    options: readonly AcpConfigOption[]
    onchange: (id: string, value: string | boolean) => void
    pending?: string
    disabled?: boolean
  }

  const {
    options,
    onchange,
    pending,
    disabled = false,
    ...restProps
  }: Props = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))

  const prefix = $props.id()

  function groupedChoices(choices: Extract<AcpConfigOption, { type: 'select' }>['options']) {
    const groups = new SvelteMap<string, (typeof choices)[number][]>()
    for (const choice of choices) {
      const label = choice.group ?? ''
      const group = groups.get(label)
      if (group)
        group.push(choice)
      else
        groups.set(label, [choice])
    }
    return groups
  }
</script>

{#if options.length}
  <fieldset aria-busy={pending !== undefined} class='grid gap-3 rounded-box border border-base-300 px-3 pb-3' disabled={disabled} {...dataAttributes}>
    <legend class='px-1 text-sm font-semibold'>{uiM('acp_config_options')}</legend>
    {#each options as option, index (option.id)}
      {const id = $derived(`${prefix}-config-${index}`)}
      {#if option.type === 'boolean'}
        <div class='grid gap-1'>
          {#key pending === option.id}
            <Switch size='sm' label={option.label} checked={option.value} disabled={disabled || option.disabled || pending !== undefined}
                    onchange={value => onchange(option.id, value)} />
          {/key}
          {#if option.description}
            <p class='text-xs text-base-content/80'>{option.description}</p>
          {/if}
        </div>
      {:else}
        <FormField for={id} label={option.label} hint={option.description}>
          <select {id} value={option.value} disabled={option.disabled || pending !== undefined} class='select select-sm w-full'
                  onchange={(event) => {
                    const control = event.currentTarget
                    const value = control.value
                    control.value = option.value
                    onchange(option.id, value)
                  }}>
            {#each groupedChoices(option.options) as [group, choices] (group)}
              {#if group}
                <optgroup label={group}>
                  {#each choices as choice (choice.value)}
                    <option value={choice.value}>{choice.label}</option>
                  {/each}
                </optgroup>
              {:else}
                {#each choices as choice (choice.value)}
                  <option value={choice.value}>{choice.label}</option>
                {/each}
              {/if}
            {/each}
          </select>
        </FormField>
      {/if}
    {/each}
  </fieldset>
{/if}
