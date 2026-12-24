import { expect, it } from 'vitest'
import { aggregateColumn } from '../src/lib/components/compounds/data-table-aggregate.js'

it('按声明顺序去重，计数跳过缺失和非有限值，数值运算跳过非数字', () => {
  const data = [
    undefined,
    null,
    ' ',
    '20',
    false,
    Number.NaN,
    Infinity,
    -2,
    0,
    8,
  ].map(n => ({ n }))
  expect(aggregateColumn(data, 'n', [
    'count',
    'avg',
    'sum',
    'max',
    'min',
    'count',
  ])).toEqual([
    { method: 'count', value: 5 },
    { method: 'avg', value: 2 },
    { method: 'sum', value: 6 },
    { method: 'max', value: 8 },
    { method: 'min', value: -2 },
  ])
  expect(aggregateColumn([
    { n: undefined },
  ], 'n', ['sum', 'avg', 'min', 'max']).every(item => item.value === undefined)).toBe(true)
  expect(aggregateColumn([
    { n: 0 },
  ], 'n', 'sum')[0]?.value).toBe(0)
  expect(aggregateColumn<{ n: number }>([], 'n', 'count')[0]?.value).toBe(0)
})
