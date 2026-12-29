<script lang='ts'>
  import type { PanelGuideId } from '#lib/components/lab-api-examples.js'
  import type { DemoId } from '#lib/demo-input.js'
  import { MarkdownRenderer } from '@h-ai/ui'
  import { labApiExample } from '#lib/components/lab-api-examples.js'
  import * as m from '#lib/paraglide/messages.js'

  interface Props {
    id: DemoId | PanelGuideId
  }

  const { id }: Props = $props()
  const example = $derived(labApiExample(id))
  const code = $derived(['```ts', example.code, '```'].join('\n'))
</script>

<details data-testid={`api-guide-${id}`} class='group/guide mt-4 min-w-0 rounded-field border border-base-content/15 bg-base-100'>
  <summary class='flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-field px-3 py-2.5 text-sm font-medium hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden'>
    <span class='icon-[tabler--code] size-4 shrink-0 hai-fg-primary' aria-hidden='true'></span>
    <span class='flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1 wrap-anywhere'>
      <span>{m.api_guide_title()}</span>
      <code class='font-mono text-xs hai-fg-primary'>{example.api}</code>
    </span>
    <span class='icon-[tabler--chevron-down] size-4 shrink-0 group-open/guide:rotate-180 motion-safe:transition-transform' aria-hidden='true'></span>
  </summary>
  <div class='min-w-0 border-t border-base-content/10 px-4 pt-3 pb-4 [contain:inline-size]'>
    <MarkdownRenderer content={code} allowHtmlTags={false} enableHighlight={false} fontSize='0.8125rem' />
    <dl class='mt-3 space-y-2 text-sm leading-6 wrap-anywhere'>
      <div>
        <dt class='font-semibold'>{m.api_guide_params()}</dt>
        <dd class='text-base-content/75'>{example.params()}</dd>
      </div>
      <div>
        <dt class='font-semibold'>{m.api_guide_output()}</dt>
        <dd class='text-base-content/75'>{example.output()}</dd>
      </div>
      <div>
        <dt class='font-semibold'>{m.api_guide_config()}</dt>
        <dd class='text-base-content/75'>{example.config()}</dd>
      </div>
    </dl>
  </div>
</details>
