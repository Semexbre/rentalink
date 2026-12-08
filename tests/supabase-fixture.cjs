// Loaded only by the HTTP smoke test's child process. Block remote network access.
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, options) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  if (url.pathname === '/rest/v1/listings') {
    return Response.json([], { headers: { 'content-range': '0-0/0' } })
  }
  if (['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return originalFetch(input, options)
  throw new Error('HTTP smoke tests block remote services.')
}
