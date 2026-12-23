<!-- 纯文件配置没有数据库修改时间。后台任务可能没有对应用户，保留时间并用横线表示。 -->
<script lang='ts'>
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale } from '#lib/paraglide/runtime.js'

  interface Props {
    record: { updatedAt: number | null, updatedBy: string | null }
  }

  const { record }: Props = $props()
</script>

{#if record.updatedAt !== null}
  <p class='wrap-anywhere text-xs tabular-nums text-base-content/70'>
    {m.external_updated({
      time: new Date(record.updatedAt).toLocaleString(getLocale()),
      actor: record.updatedBy ?? '—',
    })}
  </p>
{/if}
