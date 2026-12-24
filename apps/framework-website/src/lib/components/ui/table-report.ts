import type { ComponentProps } from 'svelte'

type LoadSummary = NonNullable<ComponentProps<typeof import('@h-ai/ui').DataTable>['loadAggregates']>

// 示例用同一组明细生成分页和异步统计，接入业务时由服务端对同一筛选条件聚合。
export function createWorkReport(total: number) {
  const people = [
    'Yuki',
    'Lin',
    'Sam',
    'Kai',
    'Aki',
    'Ren',
  ]
  const hours = [4, 6, 8, 12, 24, 30]

  function row(id: number) {
    return {
      id,
      name: people[id % people.length]!,
      hours: hours[id % hours.length]!,
      points: 82 + 5 * (id % 4),
    }
  }
  function page(number: number, size: number) {
    const start = (number - 1) * size
    return Array.from({
      length: Math.min(size, total - start),
    }, (_, index) => row(start + index))
  }

  const loadAggregates: LoadSummary = async ({ columns, signal }) => {
    await new Promise(resolve => setTimeout(resolve, 180))
    signal.throwIfAborted()
    const values: Awaited<ReturnType<LoadSummary>> = {}
    for (const { key, methods } of columns) {
      if (key !== 'hours' && key !== 'points') {
        values[key] = { count: total }
        continue
      }
      let sum = 0
      let min = Infinity
      let max = -Infinity
      for (let i = 0; i < total; i++) {
        const value = row(i)[key]
        sum += value
        max = Math.max(max, value)
        min = Math.min(min, value)
      }
      const stats = {
        sum,
        avg: sum / total,
        count: total,
        min,
        max,
      }
      values[key] = Object.fromEntries(methods.map(method => [method, stats[method]]))
    }
    return values
  }
  return { page, total, loadAggregates }
}
