// Temporal: deja los fallos E2E en el resumen del run para diagnosticar sin logs.
export default class E2eReporter {
  onTestEnd(test: any, result: any) {
    if (result.status !== 'passed' && result.status !== 'skipped' && process.env.GITHUB_STEP_SUMMARY) {
      const msg = String(result.errors?.[0]?.message || '').replace(/\s+/g, ' ').slice(0, 500)
      (process as any).getBuiltinModule('node:fs').appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- E2EFAIL ' + test.location.file.split('/').pop() + ' :: ' + test.title + ' | ' + msg + '\n')
    }
  }
}
