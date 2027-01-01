<script lang='ts'>
  import type { ChartContent } from '#lib/genui.js'
  import { Chart } from '@h-ai/ui'
  import { chartContentSchema } from '#lib/genui.js'
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale } from '#lib/paraglide/runtime.js'

  interface Props {
    content: ChartContent | Record<string, never>
  }

  const { content }: Props = $props()
  const surface = $derived(chartContentSchema.safeParse(content).data?.a2ui_operations[0].createSurface)
  const series = $derived(surface?.dataModel.series ?? [])
  const definition = $derived(surface?.components[0])
  let selected = $state<'bar' | 'line'>()
  let width = $state(0)
  const type = $derived(selected ?? definition?.initialType ?? 'bar')
  const color = 'var(--color-info)'
  const tickCount = $derived(Math.min(series.length, Math.max(2, Math.floor(width / 96))))
  const ticks = $derived(Array.from({ length: tickCount }, (_, index) =>
    series[Math.round(index * (series.length - 1) / (tickCount - 1))].label))
  const numberFormat = $derived(new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 4 }))

  function format(value: number) {
    const text = numberFormat.format(value)
    return definition?.unit
      ? `${text} ${definition.unit}`
      : text
  }
</script>

{#if definition}
  <figure
    class='min-w-0 rounded-xl border border-base-300 bg-base-100 p-3 sm:p-4'
    aria-label={definition.title}
    data-chart-type={type}
  >
    <figcaption class='flex min-w-0 flex-wrap items-start justify-between gap-2 pb-2'>
      <div class='min-w-0'>
        <p class='wrap-anywhere font-semibold'>{definition.title}{#if definition.unit} <span class='text-xs font-normal text-base-content/70'>({definition.unit})</span>{/if}</p>
        {#if definition.illustrative}<p class='text-xs text-base-content/70'>{m.chart_illustrative()}</p>{/if}
      </div>
      <div class='join' role='group' aria-label={m.chart_type()}>
        <button type='button' class={[
          'btn btn-sm join-item',
          { 'btn-primary': type === 'bar' },
        ]} aria-pressed={type === 'bar'} onclick={() => { selected = 'bar' }}>{m.chart_bar()}</button>
        <button type='button' class={[
          'btn btn-sm join-item',
          { 'btn-primary': type === 'line' },
        ]} aria-pressed={type === 'line'} onclick={() => { selected = 'line' }}>{m.chart_line()}</button>
      </div>
    </figcaption>
    <div class='min-w-0 pr-4 sm:pr-0' bind:clientWidth={width}>
      <Chart
        {type}
        data={series}
        x='label'
        y='value'
        series={[
          {
            key: 'value',
            label: m.chart_value(),
            color,
          },
        ]}
        cRange={[color]}
        size='sm'
        props={{
          xAxis: { ticks },
          spline: { strokeWidth: 2 },
          tooltip: {
            item: { format },
          },
        }}
      />
    </div>
    <ul class='sr-only'>
      {#each series as point (point.label)}
        <li>{point.label} · {format(point.value)}</li>
      {/each}
    </ul>
    {#if definition.source}<p class='wrap-anywhere pt-1 text-xs text-base-content/70'>{m.chart_source({ source: definition.source })}</p>{/if}
  </figure>
{:else}
  <p role='status' class='rounded-lg border border-base-300 p-3 text-base-content/70'>{m.chart_unavailable()}</p>
{/if}
