<script lang='ts'>
  import { Popover } from '@h-ai/ui/components/compounds/index'
  import { ThemeColorPicker } from '@h-ai/ui/components/scenes/app/index'
  import { ui } from '@h-ai/ui/theme'
  import { onMount } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { colorPresets } from './examples.js'

  const storageKey = 'hai:website:ui-theme'
  const presets = colorPresets()
  const corners = [
    {
      label: m.ui_inherit(),
      value: null,
    },
    {
      label: m.ui_square(),
      value: 0,
    },
    {
      label: m.ui_soft(),
      value: 6,
    },
    {
      label: m.ui_round(),
      value: 16,
    },
  ]
  let draft = $state('')
  let color = $state<string | null>(null)
  let radius = $state<number | null>(null)
  let temporary = $state(false)
  const invalid = $derived(Boolean(draft && !ui.normalizeHexColor(draft)))

  // 按 sRGB 相对亮度选择对比度更高的前景色。
  function foreground(hex: string) {
    const [r, g, b] = [1, 3, 5].map((offset) => {
      const v = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
      return v <= 0.04045
        ? v / 12.92
        : ((v + 0.055) / 1.055) ** 2.4
    })
    return r * 0.2126 + g * 0.7152 + b * 0.0722 > 0.179
      ? '#000'
      : '#fff'
  }

  onMount(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
      if (!saved || typeof saved !== 'object')
        return
      if ('color' in saved && typeof saved.color === 'string')
        color = ui.normalizeHexColor(saved.color)
      if ('radius' in saved && corners.some(item => item.value === saved.radius) && typeof saved.radius === 'number')
        radius = saved.radius
      draft = color ?? ''
    }
    catch {
      temporary = true
    }
  })

  // 弹窗和下拉菜单可能挂在 body。离开组件目录时一并还原原有样式。
  $effect(() => {
    const style = document.body.style
    const before: [string, string][] = []
    function apply(key: string, value: string) {
      before.push([
        key,
        style.getPropertyValue(key),
      ])
      style.setProperty(key, value)
    }
    if (color) {
      apply('--color-primary', color)
      apply('--color-primary-content', foreground(color))
    }
    if (radius !== null) {
      for (const key of [
        '--radius-field',
        '--radius-box',
        '--radius-selector',
        '--hai-radius-lg',
        '--hai-radius-md',
        '--hai-radius-sm',
      ])
        apply(key, `${radius}px`)
    }
    return () => {
      for (const [key, value] of before)
        style.setProperty(key, value)
    }
  })

  function save() {
    try {
      if (color || radius !== null)
        localStorage.setItem(storageKey, JSON.stringify({ color, radius }))
      else
        localStorage.removeItem(storageKey)
      temporary = false
    }
    catch {
      temporary = true
    }
  }

  function choose(value: string) {
    draft = value
    if (invalid)
      return
    color = ui.normalizeHexColor(value)
    save()
  }
</script>

<Popover nativeTrigger align='end' ariaLabel={m.ui_custom_theme()} triggerClass='btn btn-sm bg-base-100'
         panelClass='w-[22rem] max-h-[min(32rem,85dvh)] overflow-auto'>
  {#snippet triggerContent()}
    <span class='size-3.5 rounded-full border border-base-content/15 bg-primary'></span>{m.ui_custom_theme()}
    <span class='icon-[tabler--chevron-down] size-3.5 opacity-60'></span>
  {/snippet}
  <div class='space-y-4'>
    <div class='flex items-center justify-between gap-3'>
      <h2 class='font-semibold'>{m.ui_primary_color()}</h2>
      <label class='input input-sm w-36 font-mono'>
        <span class='text-xs opacity-65'>HEX</span>
        <input aria-label='HEX' aria-invalid={invalid} spellcheck='false' placeholder={m.ui_inherit()} value={draft}
               oninput={event => choose(event.currentTarget.value)} onblur={() => {
                 if (!invalid)
                   draft = color ?? ''
               }} />
      </label>
    </div>
    {#if invalid}<p role='alert' class='text-xs text-error'>{m.ui_color_invalid()}</p>{/if}
    <ThemeColorPicker {presets} value={color ?? undefined} onchange={choose} />
    <fieldset>
      <legend class='mb-2 text-sm font-semibold'>{m.ui_corners()}</legend>
      <div class='grid grid-cols-4 gap-1 rounded-lg bg-base-200 p-1'>
        {#each corners as corner (corner.value)}
          <button type='button' class='corner' aria-pressed={radius === corner.value}
                  onclick={() => {
                    radius = corner.value
                    save()
                  }}>
            <span style:border-top-right-radius={corner.value === null
              ? 'var(--radius-field)'
              : `${corner.value}px`}></span>
            {corner.label}
          </button>
        {/each}
      </div>
    </fieldset>
    <div class='flex items-center gap-3'>
      <span class='rounded-field bg-primary px-3 py-2 text-sm font-medium text-primary-content'>{m.ui_preview()}</span>
      <button type='button' class='btn btn-ghost btn-sm ms-auto' onclick={() => {
        radius = null
        choose('')
      }}>
        <span class='icon-[tabler--restore] size-4'></span>{m.ui_reset_theme()}
      </button>
    </div>
    <p class='text-xs text-base-content/65'>{temporary
      ? m.ui_theme_temporary()
      : m.ui_theme_hint()}</p>
  </div>
</Popover>

<style>
  .corner {
    display: grid; justify-items: center; align-content: center; gap: .35rem; padding: .5rem .15rem;
    border-radius: .35rem; font-size: .75rem; line-height: 1.2; cursor: pointer;
  }
  .corner span { width: 1rem; height: 1rem; border: solid currentColor; border-width: 2px 2px 0 0; }
  .corner:hover, .corner[aria-pressed='true'] { background: var(--color-base-100); }
  .corner[aria-pressed='true'] { box-shadow: 0 1px 4px color-mix(in srgb, currentColor 14%, transparent); font-weight: 600; }
</style>
