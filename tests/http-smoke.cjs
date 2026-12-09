// Run after npm run build, or pass "dev" to check development origins.
// Uses fake Supabase configuration; never signs in or touches the real project.
const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')
const path = require('node:path')
const dev = process.argv.includes('dev')
const port = dev ? '3118' : '3117'
const base = 'http://127.0.0.1:' + port
const child = spawn(process.execPath, [
  'node_modules/next/dist/bin/next', dev ? 'dev' : 'start',
  ...(dev ? ['--webpack'] : []), '--hostname', '127.0.0.1', '--port', port,
], {
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_isolated_test',
    NODE_OPTIONS: '--require "' + path.resolve('tests/supabase-fixture.cjs').replaceAll('\\', '/') + '"',
  },
})
let logs = ''
child.stdout.on('data', (chunk) => { logs += chunk })
child.stderr.on('data', (chunk) => { logs += chunk })
const request = (path, options = {}) => fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(30000), ...options })

;(async () => {
  try {
    let ready = false
    for (let i = 0; i < 90; i++) {
      if (child.exitCode !== null) throw new Error('Test server exited: ' + logs)
      try {
        if ((await request('/login')).status === 200) { ready = true; break }
      } catch { /* Server may still be compiling. */ }
      await delay(500)
    }
    assert.ok(ready, 'Test server did not start: ' + logs)
    const home = await request('/')
    assert.equal(home.status, 200)
    assert.match(await home.text(), /Find your next home/)
    assert.equal((await request('/listings')).status, 200)
    assert.equal((await request('/listings?view=map&q=Bole&q=ignored&min=invalid&type=unknown')).status, 200)
    const sitemap = await request('/sitemap.xml')
    assert.equal(sitemap.status, 200)
    assert.match(await sitemap.text(), /<urlset/)
    assert.equal((await request('/robots.txt')).status, 200)
    console.log('PASS landing page and public listings')
    const login = await request('/login')
    assert.equal(login.status, 200)
    const html = await login.text()
    assert.ok(html.includes('Create account'))
    for (const path of ['/favorites', '/account', '/dashboard', '/dashboard/tenant', '/dashboard/landlord', '/dashboard/landlord/listings/new', '/admin/listings', '/inbox']) {
      const response = await request(path)
      assert.equal(response.status, 307)
      assert.equal(new URL(response.headers.get('location'), base).pathname, '/login')
    }
    console.log('PASS login and protected routes')
    if (dev) {
      const asset = html.match(/src="([^"]*\/_next\/[^"]+\.js[^"]*)"/)?.[1].replaceAll('&amp;', '&')
      assert.ok(asset, 'Expected a development JavaScript asset')
      assert.equal((await request(asset, { headers: { Origin: 'http://192.168.42.157:3000' } })).status, 200)
      assert.equal((await request(asset, { headers: { Origin: 'http://untrusted.example' } })).status, 403)
      assert.equal((await request(asset, { headers: {
        Referer: 'http://192.168.42.157:3000/login', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Site': 'cross-site',
      } })).status, 200)
      console.log('PASS configured development origin allowed; untrusted origin blocked')
    }
  } finally {
    child.kill()
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1 })
