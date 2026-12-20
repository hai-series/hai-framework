import { expect, it } from 'vitest'
import { verifyOutcome } from '../verify-skill-regressions.mjs'

const file = 'tests/example.test.ts'
const target = { file, title: /article page$/, reason: /pagination metadata/ }

function outcome(failure) {
  const status = failure ? 'failed' : 'passed'
  const test = {
    fullName: 'example article page',
    status,
    failureMessages: failure
      ? [failure]
      : [],
  }
  return {
    exit: failure ? 1 : 0,
    report: {
      success: !failure,
      numFailedTests: failure ? 1 : 0,
      numPassedTests: failure ? 0 : 1,
      testResults: [
        {
          name: file,
          status,
          assertionResults: [test],
        },
      ],
    },
  }
}

it('requires a passing baseline and the intended diagnostic from the same test', () => {
  const baseline = outcome()
  const failure = outcome('AssertionError: pagination metadata')
  expect(() => verifyOutcome(target, baseline, failure)).not.toThrow()
  expect(() => verifyOutcome(target, failure, failure)).toThrow()
  expect(() => verifyOutcome(target, baseline, baseline)).toThrow()
  expect(() => verifyOutcome(target, baseline, outcome('AssertionError: unrelated link'))).toThrow()
  expect(() => verifyOutcome(target, baseline, outcome('AssertionError: unrelated link\nat pagination metadata'))).toThrow()
  expect(() => verifyOutcome(target, baseline, outcome('TypeError: pagination metadata'))).toThrow()
})

it.each([
  [
    'wrong suite',
    (run) => { run.report.testResults[0].name = 'other.test.ts' },
  ],
  [
    'different test',
    (run) => { run.report.testResults[0].assertionResults[0].fullName = 'another article page' },
  ],
  [
    'extra failure',
    (run) => { run.report.numFailedTests++ },
  ],
  [
    'missing test',
    (run) => { run.report.testResults[0].assertionResults = [] },
  ],
  [
    'interrupted process',
    (run) => { run.exit = null },
  ],
  [
    'timeout',
    (run) => { run.report.testResults[0].assertionResults[0].failureMessages = ['Test timed out in pagination metadata'] },
  ],
])('rejects an inconclusive negative control with %s', (_, invalidate) => {
  const failure = outcome('AssertionError: pagination metadata')
  invalidate(failure)
  expect(() => verifyOutcome(target, outcome(), failure)).toThrow()
})
