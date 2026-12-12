// Temporal: titula cada fallo E2E como anotación para diagnosticar sin logs.
export default class E2eReporter {
  onTestEnd(test: any, result: any) {
    if (result.status !== 'passed' && result.status !== 'skipped') {
      const msg = String(result.errors?.[0]?.message || '').replace(/\s+/g, ' ').slice(0, 300)
      console.log('::error title=E2EFAIL ' + test.location.file.split('/').pop() + '::' + test.title + ' | ' + msg)
    }
  }
}
