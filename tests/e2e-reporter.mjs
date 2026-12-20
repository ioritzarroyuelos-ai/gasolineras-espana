import { appendFileSync } from 'node:fs'
export default class E2eReporter {
  onTestEnd(test, result) {
    if (result.status !== 'passed' && result.status !== 'skipped' && process.env.GITHUB_STEP_SUMMARY) {
      const msg = String(result.errors?.[0]?.message || '').replace(/\s+/g, ' ').slice(0, 500)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- E2EFAIL ' + test.location.file.split('/').pop() + ' :: ' + test.title + ' | ' + msg + '\n')
    }
  }
}

