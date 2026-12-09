const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const crypto = require('node:crypto').webcrypto

function load(file, mocks, env = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  vm.runInNewContext(code, {
    exports, require: (name) => mocks[name] ?? require(name),
    process: { env }, crypto, File, FormData, Date, console,
  })
  return exports
}

function client(results = []) {
  const calls = [], removed = []
  return {
    calls, removed,
    auth: { getUser: async () => ({ data: { user: { id: 'user' } } }) },
    storage: { from: () => ({
      upload: async () => ({ error: null }),
      remove: async (paths) => { removed.push(...paths); return { error: null } },
    }) },
    from(table) {
      const result = results.shift()
      const chain = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
      for (const method of ['select', 'update', 'upsert', 'eq', 'in', 'gt', 'single', 'maybeSingle']) {
        chain[method] = (...args) => { calls.push({ table, method, args }); return chain }
      }
      return chain
    },
  }
}

function account(db, admin, env = { SUPABASE_SERVICE_ROLE_KEY: 'test-only' }) {
  return load('src/actions/account.ts', {
    '@/lib/supabase/server': { createClient: async () => db },
    '@/lib/supabase/admin': { createAdminClient: () => admin },
    'next/navigation': { redirect: (url) => { throw new Error('redirect:' + url) } },
    'next/cache': { revalidatePath() {} },
  }, env)
}

test('verification rejects forged and oversized file inputs before storage', async () => {
  for (const file of ['not-a-file', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'id.pdf', { type: 'application/pdf' })]) {
    const db = client()
    const form = new FormData(); form.set('id_doc', file)
    await assert.rejects(account(db, client()).submitVerification(form), /error=file/)
    assert.equal(db.calls.length, 0)
  }
})

test('verification with missing server credentials fails before uploading', async () => {
  const db = client()
  const form = new FormData(); form.set('id_doc', new File(['pdf'], 'id.pdf', { type: 'application/pdf' }))
  await assert.rejects(account(db, client(), {}).submitVerification(form), /error=configuration/)
  assert.equal(db.calls.length, 0)
})

test('failed private metadata save removes the uploaded ID and never claims success', async () => {
  const db = client([{ data: { verification_status: 'none' }, error: null }])
  const admin = client([{ error: { message: 'missing table' } }])
  const form = new FormData(); form.set('id_doc', new File(['pdf'], 'id.pdf', { type: 'application/pdf' }))
  await assert.rejects(account(db, admin).submitVerification(form), /error=save/)
  assert.equal(db.removed.length, 1)
  assert.equal(db.calls.some((c) => c.method === 'update'), false)
})

test('verification reports success only after document and pending status are saved', async () => {
  const db = client([{ data: { verification_status: 'none' }, error: null }, { data: { id: 'user' }, error: null }])
  const admin = client([{ error: null }])
  const form = new FormData(); form.set('id_doc', new File(['pdf'], 'id.pdf', { type: 'application/pdf' }))
  await assert.rejects(account(db, admin).submitVerification(form), /ok=submitted/)
  assert.equal(db.calls.find((c) => c.method === 'update').args[0].verification_status, 'pending')
})

test('Telegram link generation handles database failure and sets an expiry', async () => {
  const db = client()
  const admin = client([{ error: { message: 'denied' } }])
  const env = { SUPABASE_SERVICE_ROLE_KEY: 'test', TELEGRAM_BOT_TOKEN: 'test', TELEGRAM_BOT_USERNAME: 'test', TELEGRAM_WEBHOOK_SECRET: 'test' }
  await assert.rejects(account(db, admin, env).generateTelegramCode(), /error=save/)
  const value = admin.calls.find((c) => c.method === 'upsert').args[0]
  assert.match(value.telegram_link_code, /^[A-F0-9]{8}$/)
  assert.ok(Date.parse(value.telegram_link_expires_at) > Date.now())
})

function webhook(results = [], env = { TELEGRAM_WEBHOOK_SECRET: 'test-secret', SUPABASE_SERVICE_ROLE_KEY: 'test-only' }) {
  const admin = client(results), sent = []
  const handler = load('src/app/api/telegram/route.ts', {
    '@/lib/supabase/admin': { createAdminClient: () => admin },
    '@/lib/notifications/telegram': { sendTelegram: async (...args) => sent.push(args) },
  }, env)
  return { ...handler, admin, sent }
}
function request(body, secret = 'test-secret') {
  return new Request('http://localhost/api/telegram', {
    method: 'POST', headers: { 'x-telegram-bot-api-secret-token': secret },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}
const update = { message: { text: '/start ABCD1234', chat: { id: 123, type: 'private' }, from: { id: 123 } } }

test('Telegram webhook rejects missing configuration, bad secrets and invalid JSON', async () => {
  assert.equal((await webhook([], {}).POST(request(update, ''))).status, 403)
  assert.equal((await webhook().POST(request(update, 'wrong'))).status, 403)
  assert.equal((await webhook().POST(request('{'))).status, 400)
})

test('Telegram link codes are never bound to group chats', async () => {
  const h = webhook()
  const group = structuredClone(update); group.message.chat.type = 'group'
  assert.equal((await h.POST(request(group))).status, 200)
  assert.equal(h.admin.calls.length, 0)
  assert.equal(h.sent.length, 0)
})

test('Telegram consumes a non-expired code atomically before confirming', async () => {
  const h = webhook([{ data: { id: 'user' }, error: null }])
  assert.equal((await h.POST(request(update))).status, 200)
  assert.equal(h.admin.calls.filter((c) => c.method === 'update').length, 1)
  assert.equal(h.admin.calls.find((c) => c.method === 'update').args[0].telegram_link_code, null)
  assert.ok(h.admin.calls.some((c) => c.method === 'gt' && c.args[0] === 'telegram_link_expires_at'))
  assert.equal(h.sent.length, 1)
})

test('Telegram database failures do not send a false linked confirmation', async () => {
  const h = webhook([{ data: null, error: { message: 'failed' } }])
  assert.equal((await h.POST(request(update))).status, 503)
  assert.equal(h.sent.length, 0)
})
