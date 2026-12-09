const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function load(file, mocks = {}, env = process.env) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  const exports = {}
  const defaults = {
    '@/lib/favorites': { getSavedIds: async () => null },
    '@/components/map/MapView': { default: () => null },
  }
  vm.runInNewContext(code, { exports, require: (name) => mocks[name] ?? defaults[name] ?? require(name), FormData, File, Date, process: { env, cwd: process.cwd }, URL, URLSearchParams, crypto: require('node:crypto').webcrypto, console })
  return exports
}

function client(results, role = 'tenant') {
  const calls = []
  return {
    calls,
    auth: { getUser: async () => ({ data: { user: { id: 'user' } } }) },
    from(table) {
      const result = table === 'profiles' ? { data: { role } } : results.shift()
      const chain = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
      for (const method of ['upsert', 'insert', 'update', 'delete', 'select', 'eq', 'single', 'maybeSingle', 'order', 'limit', 'not', 'gte', 'lte', 'ilike', 'or']) {
        chain[method] = (...args) => { calls.push({ table, method, args }); return chain }
      }
      return chain
    },
  }
}

function actions(file, db) {
  db.deferred = []
  db.notifications = []
  return load(file, {
    '@/lib/supabase/server': { createClient: async () => db },
    '@/lib/validators': load('src/lib/validators.ts'),
    'next/navigation': { redirect: (url) => { throw new Error(`redirect:${url}`) } },
    'next/cache': { revalidatePath() {} },
    'next/server': { after: (callback) => db.deferred.push(callback) },
    '@/lib/notifications/notify': { notifyUser: async (...args) => db.notifications.push(args) },
  })
}

test('blank optional numbers stay unset, while zero remains valid', () => {
  const { listingSchema } = load('src/lib/validators.ts')
  const base = { title: 'Sample home', property_type: 'house', price_monthly: '1000' }
  const parsed = listingSchema.parse({ ...base, deposit: '', bedrooms: '', bathrooms: '0' })
  assert.equal(parsed.deposit, undefined)
  assert.equal(parsed.bedrooms, undefined)
  assert.equal(parsed.bathrooms, 0)
  assert.equal(listingSchema.safeParse({ ...base, title: '     ' }).success, false)
})

test('repeat inquiry does not require an UPDATE policy and opens the existing thread', async () => {
  const db = client([{ error: null }, { data: { id: 'thread' } }, { error: null }])
  const { sendInquiry } = actions('src/actions/inquiries.ts', db)
  const form = new FormData(); form.set('message', 'Hello')
  await assert.rejects(sendInquiry('listing', form), /redirect:\/inbox\/thread/)
  assert.equal(db.calls.find((c) => c.method === 'upsert').args[1].ignoreDuplicates, true)
  assert.equal(db.calls.find((c) => c.table === 'messages' && c.method === 'insert').args[0].body, 'Hello')
})

test('failed inquiry message is not reported as sent', async () => {
  const db = client([{ error: null }, { data: { id: 'thread' } }, { error: { message: 'denied' } }])
  const form = new FormData(); form.set('message', 'Hello')
  await assert.rejects(actions('src/actions/inquiries.ts', db).sendInquiry('listing', form), /Could not send/)
})

test('invalid viewing dates fail before a database write', async () => {
  const db = client([])
  const form = new FormData(); form.set('when', 'invalid')
  await assert.rejects(actions('src/actions/inquiries.ts', db).requestViewing('listing', form), /valid future/)
  assert.equal(db.calls.length, 0)
})

test('failed viewing write is not reported as successful', async () => {
  const db = client([{ error: { message: 'denied' } }])
  const form = new FormData(); form.set('when', new Date(Date.now() + 86400000).toISOString())
  await assert.rejects(actions('src/actions/inquiries.ts', db).requestViewing('listing', form), /Could not request/)
})

test('landlord cannot approve their own listing through the server action', async () => {
  const db = client([], 'landlord')
  await assert.rejects(actions('src/actions/listings.ts', db).reviewListing('listing', true), /Only admins/)
  assert.equal(db.calls.some((c) => c.method === 'update'), false)
})

test('admin approval checks the update result', async () => {
  const db = client([{ data: null, error: { message: 'denied' } }], 'admin')
  await assert.rejects(actions('src/actions/listings.ts', db).reviewListing('listing', true), /Could not review/)
})

test('sending a message returns the saved row without relying on realtime', async () => {
  const row = { id: 'message', sender_id: 'user', body: 'Hello', created_at: new Date().toISOString() }
  const db = client([{ data: row, error: null }])
  const form = new FormData(); form.set('body', 'Hello')
  assert.equal(await actions('src/actions/messages.ts', db).sendMessage('thread', form), row)
})

test('landlord signup preserves metadata and handles email confirmation', async () => {
  let submitted
  const db = { auth: { signUp: async (value) => {
    submitted = value
    return { data: { session: null }, error: null }
  } } }
  const form = new FormData()
  for (const [key, value] of Object.entries({ email: 'landlord@example.test', password: 'test-password', full_name: 'Test landlord', role: 'landlord' })) form.set(key, value)
  await assert.rejects(actions('src/actions/auth.ts', db).signUp(form), /redirect:\/login\?message=/)
  assert.equal(submitted.options.data.role, 'landlord')
  assert.equal(submitted.options.data.full_name, 'Test landlord')
})

function listingForm() {
  const form = new FormData()
  for (const [key, value] of Object.entries({ title: 'Test property', property_type: 'house', price_monthly: '12000', sub_city: 'Bole' })) form.set(key, value)
  return form
}

function storage(db, uploadError = null) {
  const uploads = [], removals = []
  db.storage = { from: (bucket) => {
    assert.equal(bucket, 'listing-photos')
    return {
      upload: async (path, file) => { uploads.push({ path, file }); return { error: uploadError } },
      getPublicUrl: (path) => ({ data: { publicUrl: 'https://storage.example.test/' + path } }),
      remove: async (paths) => { removals.push(...paths); return { error: null } },
    }
  } }
  return { uploads, removals }
}

test('listing creation saves pending status, local defaults and photo metadata', async () => {
  const db = client([{ data: { id: 'listing' }, error: null }, { error: null }], 'landlord')
  const { uploads } = storage(db)
  const form = listingForm()
  form.set('photos', new File([new Uint8Array(2 * 1024 * 1024)], '../property.png', { type: 'image/png' }))
  await assert.rejects(actions('src/actions/listings.ts', db).createListing(form), /redirect:\/dashboard\/landlord$/)
  const inserted = db.calls.find((c) => c.table === 'listings' && c.method === 'insert').args[0]
  assert.equal(inserted.status, 'pending')
  assert.equal(inserted.landlord_id, 'user')
  assert.equal(inserted.city, 'Addis Ababa')
  assert.equal(inserted.price_monthly, 12000)
  assert.match(uploads[0].path, /^user\/listing\/[a-f0-9-]+\.png$/)
  const photo = db.calls.find((c) => c.table === 'listing_photos' && c.method === 'insert').args[0]
  assert.equal(photo.listing_id, 'listing')
  assert.equal(photo.position, 0)
})

test('oversized or unsupported photos are rejected before saving a listing', async () => {
  for (const file of [new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }), new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'x.png', { type: 'image/png' })]) {
    const db = client([])
    const form = listingForm(); form.set('photos', file)
    await assert.rejects(actions('src/actions/listings.ts', db).createListing(form), /new\?error=photos/)
    assert.equal(db.calls.length, 0)
  }
})

test('failed upload reports partial success without photo metadata', async () => {
  const db = client([{ data: { id: 'listing' }, error: null }])
  storage(db, { message: 'upload denied' })
  const form = listingForm(); form.set('photos', new File(['png'], 'x.png', { type: 'image/png' }))
  await assert.rejects(actions('src/actions/listings.ts', db).createListing(form), /landlord\?error=photos/)
  assert.equal(db.calls.some((c) => c.table === 'listing_photos'), false)
})

test('failed photo metadata write removes the uploaded object', async () => {
  const db = client([{ data: { id: 'listing' }, error: null }, { error: { message: 'denied' } }])
  const { uploads, removals } = storage(db)
  const form = listingForm(); form.set('photos', new File(['png'], 'x.png', { type: 'image/png' }))
  await assert.rejects(actions('src/actions/listings.ts', db).createListing(form), /landlord\?error=photos/)
  assert.equal(removals[0], uploads[0].path)
})

test('admin approval publishes a listing', async () => {
  const db = client([{ data: { id: 'listing' }, error: null }], 'admin')
  await actions('src/actions/listings.ts', db).reviewListing('listing', true)
  assert.equal(db.calls.find((c) => c.method === 'update').args[0].status, 'published')
})

test('public listings page queries only published properties', async () => {
  const db = client([{ data: [], error: null }])
  const page = load('src/app/listings/page.tsx', {
    '@/lib/supabase/server': { createClient: async () => db },
    '@/components/listings/ListingCard': { default: () => null },
  })
  await page.default({ searchParams: Promise.resolve({}) })
  assert.ok(db.calls.some((c) => c.method === 'eq' && c.args[0] === 'status' && c.args[1] === 'published'))
})

test('landing page preserves search and displays only the latest published properties', async () => {
  const db = client([{ data: [], error: null }])
  const page = load('src/app/page.tsx', {
    '@/lib/supabase/server': { createClient: async () => db },
    '@/components/listings/ListingCard': { default: () => null },
  })
  const html = require('react-dom/server').renderToStaticMarkup(await page.default())
  assert.match(html, /Find your next home/)
  assert.match(html, /action="\/listings"/)
  assert.match(html, /No listings yet/)
  assert.ok(db.calls.some((c) => c.method === 'eq' && c.args[0] === 'status' && c.args[1] === 'published'))
  assert.ok(db.calls.some((c) => c.method === 'limit' && c.args[0] === 6))
})

test('proxy preserves session cookies and public/protected route boundaries', async () => {
  const { NextRequest } = require('next/server')
  let signedIn = false
  const { proxy } = load('src/proxy.ts', {
    '@supabase/ssr': { createServerClient: (_url, _key, options) => ({ auth: { getUser: async () => {
      options.cookies.setAll([{ name: 'session-test', value: 'refreshed', options: { httpOnly: true, path: '/' } }])
      return { data: { user: signedIn ? { id: 'user' } : null } }
    } } }) },
  })
  for (const path of ['/dashboard/landlord', '/admin/listings', '/inbox/thread']) {
    const response = await proxy(new NextRequest('http://localhost' + path))
    assert.equal(response.status, 307)
    assert.equal(response.headers.get('location'), 'http://localhost/login')
    assert.equal(response.cookies.get('session-test').value, 'refreshed')
  }
  for (const path of ['/listings', '/login', '/dashboard-public']) {
    assert.equal((await proxy(new NextRequest('http://localhost' + path))).status, 200)
  }
  signedIn = true
  assert.equal((await proxy(new NextRequest('http://localhost/dashboard/landlord'))).status, 200)
})

test('development origin is exact and leaves Server Action origin checks intact', () => {
  const config = load('next.config.ts').default
  assert.equal(config.allowedDevOrigins.join(','), '192.168.42.157')
  assert.equal(config.experimental.serverActions.allowedOrigins, undefined)
  assert.equal(config.experimental.serverActions.bodySizeLimit, '12mb')
  assert.equal(config.experimental.proxyClientMaxBodySize, '12mb')
})

test('admin layout rejects authenticated non-admins', async () => {
  const db = client([], 'landlord')
  const layout = load('src/app/admin/layout.tsx', {
    '@/lib/supabase/server': { createClient: async () => db },
    'next/navigation': {
      notFound: () => { throw new Error('not-found') },
      redirect: () => { throw new Error('redirect') },
    },
  })
  await assert.rejects(layout.default({ children: 'admin content' }), /not-found/)
})

test('listing update fails if the owner-filtered update affected no row', async () => {
  const db = client([{ data: null, error: null }])
  await assert.rejects(actions('src/actions/listings.ts', db).updateListing('other-listing', listingForm()), /edit\?error=save/)
  assert.ok(db.calls.some((c) => c.method === 'eq' && c.args[0] === 'landlord_id' && c.args[1] === 'user'))
})

test('status action rejects runtime values outside rented and archived', async () => {
  const db = client([])
  await assert.rejects(actions('src/actions/listings.ts', db).setListingStatus('listing', 'published'), /Invalid listing status/)
  assert.equal(db.calls.length, 0)
})

test('viewing status validates input and checks authentication', async () => {
  const db = client([])
  const { setViewingStatus } = actions('src/actions/viewings.ts', db)
  await assert.rejects(setViewingStatus('viewing', 'invalid'), /Invalid viewing status/)
  db.auth.getUser = async () => ({ data: { user: null } })
  await assert.rejects(setViewingStatus('viewing', 'confirmed'), /redirect:\/login/)
  assert.equal(db.calls.length, 0)
})

test('viewing update handles RLS denial and missing rows without reporting success', async () => {
  for (const result of [{ data: null, error: { message: 'denied' } }, { data: null, error: null }]) {
    const db = client([result])
    await assert.rejects(actions('src/actions/viewings.ts', db).setViewingStatus('viewing', 'cancelled'), /Could not update/)
  }
})

test('viewing status successfully updates an authorized row', async () => {
  const db = client([{ data: { id: 'viewing' }, error: null }])
  await actions('src/actions/viewings.ts', db).setViewingStatus('viewing', 'confirmed')
  assert.equal(db.calls.find((c) => c.method === 'update').args[0].status, 'confirmed')
})

test('landing page distinguishes a database failure from empty listings', async () => {
  const db = client([{ data: null, error: { message: 'unavailable' } }])
  const page = load('src/app/page.tsx', {
    '@/lib/supabase/server': { createClient: async () => db },
    '@/components/listings/ListingCard': { default: () => null },
  })
  const html = require('react-dom/server').renderToStaticMarkup(await page.default())
  assert.match(html, /Listings could not be loaded/)
  assert.doesNotMatch(html, /No listings yet/)
})

test('an edit exceeding the listing photo limit is rejected before changing published content', async () => {
  const db = client([{ count: 10, error: null }])
  const form = listingForm()
  form.set('photos', new File(['png'], 'x.png', { type: 'image/png' }))
  await assert.rejects(actions('src/actions/listings.ts', db).updateListing('listing', form), /edit\?error=photos/)
  assert.equal(db.calls.some((c) => c.method === 'update'), false)
})

test('an owned listing edit returns to pending review', async () => {
  const db = client([{ data: { id: 'listing' }, error: null }])
  await assert.rejects(actions('src/actions/listings.ts', db).updateListing('listing', listingForm()), /redirect:\/dashboard\/landlord$/)
  assert.equal(db.calls.find((c) => c.method === 'update').args[0].status, 'pending')
})

test('listing approval schedules the landlord notification only after a successful save', async () => {
  const db = client([{ data: { id: 'listing', title: 'Test home', landlord_id: 'landlord' }, error: null }], 'admin')
  await actions('src/actions/listings.ts', db).reviewListing('listing', true)
  assert.equal(db.deferred.length, 1)
  assert.equal(db.notifications.length, 0)
  await db.deferred[0]()
  assert.equal(db.notifications[0][0], 'landlord')
})

test('failed approval does not schedule a success notification', async () => {
  const db = client([{ data: null, error: { message: 'denied' } }], 'admin')
  await assert.rejects(actions('src/actions/listings.ts', db).reviewListing('listing', true), /Could not review/)
  assert.equal(db.deferred.length, 0)
})

test('saved messages return immediately and notify the other participant afterward', async () => {
  const row = { id: 'message', sender_id: 'user', body: 'Hello', created_at: new Date().toISOString() }
  const db = client([
    { data: row, error: null },
    { data: { tenant_id: 'user', listings: { title: 'Test home', landlord_id: 'landlord' } }, error: null },
  ])
  const form = new FormData(); form.set('body', 'Hello')
  assert.equal(await actions('src/actions/messages.ts', db).sendMessage('thread', form), row)
  assert.equal(db.notifications.length, 0)
  await db.deferred[0]()
  assert.equal(db.notifications.length, 1)
  assert.equal(db.notifications[0][0], 'landlord')
})

test('verification review rejects non-admin callers', async () => {
  const db = client([], 'landlord')
  await assert.rejects(actions('src/actions/admin.ts', db).reviewVerification('other-user', true), /Only admins/)
  assert.equal(db.calls.some((c) => c.method === 'update'), false)
  assert.equal(db.deferred.length, 0)
})

test('map coordinates require a valid pair and preserve zero', () => {
  const { listingSchema } = load('src/lib/validators.ts')
  const base = { title: 'Test home', property_type: 'house', price_monthly: '1000' }
  assert.equal(listingSchema.parse({ ...base, lat: '', lng: '' }).lat, undefined)
  assert.equal(listingSchema.parse({ ...base, lat: '0', lng: '0' }).lat, 0)
  assert.equal(listingSchema.safeParse({ ...base, lat: '9', lng: '' }).success, false)
  assert.equal(listingSchema.safeParse({ ...base, lat: '91', lng: '38' }).success, false)
})

test('favorite reads and writes fail explicitly rather than showing success', async () => {
  for (const results of [
    [{ data: null, error: { message: 'read failed' } }],
    [{ data: null, error: null }, { error: { message: 'insert failed' } }],
    [{ data: { listing_id: 'listing' }, error: null }, { error: { message: 'delete failed' } }],
  ]) {
    const db = client(results)
    await assert.rejects(actions('src/actions/favorites.ts', db).toggleFavorite('listing'), /Could not/)
  }
})

test('favorite toggles write only the authenticated user and require login', async () => {
  const db = client([{ data: null, error: null }, { error: null }])
  await actions('src/actions/favorites.ts', db).toggleFavorite('listing')
  assert.equal(db.calls.find((c) => c.method === 'insert').args[0].user_id, 'user')
  const guest = client([])
  guest.auth.getUser = async () => ({ data: { user: null } })
  await assert.rejects(actions('src/actions/favorites.ts', guest).toggleFavorite('listing'), /redirect:\/login/)
  assert.equal(guest.calls.length, 0)
})

test('favorite read failure never presents unknown favorites as unsaved', async () => {
  const db = client([{ data: null, error: { message: 'failed' } }])
  assert.equal(await load('src/lib/favorites.ts').getSavedIds(db), null)
})

test('search handles repeated parameters, rejects invalid numeric filters and quotes filter values', async () => {
  const db = client([{ data: [], error: null }])
  const page = load('src/app/listings/page.tsx', {
    '@/lib/supabase/server': { createClient: async () => db },
    '@/components/listings/ListingCard': { default: () => null },
  })
  await page.default({ searchParams: Promise.resolve({ q: ['Bole, (near "park")', 'ignored'], min: 'NaN', max: 'Infinity', beds: '1.5', type: 'invalid', view: 'map' }) })
  assert.equal(db.calls.some((c) => ['gte', 'lte'].includes(c.method)), false)
  assert.equal(db.calls.some((c) => c.method === 'eq' && c.args[0] === 'property_type'), false)
  assert.match(db.calls.find((c) => c.method === 'or').args[0], /title\.ilike\."%Bole,/)
  assert.equal(db.calls.filter((c) => c.method === 'not').length, 2)
})

test('sitemap uses the publishable key and normalizes the site URL', async () => {
  const db = client([{ data: [{ id: 'listing', updated_at: '2026-12-09' }], error: null }])
  let key
  const sitemap = load('src/app/sitemap.ts', {
    '@supabase/supabase-js': { createClient: (_url, value) => { key = value; return db } },
  }, { NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'publishable', NEXT_PUBLIC_SITE_URL: 'https://rent.example/' })
  const entries = await sitemap.default()
  assert.equal(key, 'publishable')
  assert.equal(entries[2].url, 'https://rent.example/listings/listing')
  assert.ok(db.calls.some((c) => c.method === 'eq' && c.args[0] === 'status' && c.args[1] === 'published'))
})

test('map refits multiple results and recenters when only one remains', () => {
  const calls = []
  const map = { fitBounds: (...args) => calls.push(['bounds', ...args]), setView: (...args) => calls.push(['center', ...args]) }
  const view = load('src/components/map/MapViewInner.tsx', {
    'leaflet/dist/leaflet.css': {},
    react: { useEffect: (callback) => callback() },
    'react-leaflet': { MapContainer: 'map', TileLayer: 'tiles', Marker: 'marker', Popup: 'popup', useMap: () => map },
    './pin': { pin: {}, ADDIS: [9.0192, 38.7525], TILES: '', ATTRIBUTION: '' },
  })
  for (const points of [
    [{ id: '1', lat: 9, lng: 38, title: 'One' }, { id: '2', lat: 10, lng: 39, title: 'Two' }],
    [{ id: '3', lat: 11, lng: 40, title: 'Three' }],
  ]) {
    const element = view.default({ points })
    const fit = element.props.children[1]
    fit.type(fit.props)
  }
  assert.equal(calls[0][0], 'bounds')
  assert.equal(calls[1][0], 'center')
  assert.equal(calls[1][1][0], 11)
  assert.equal(calls[1][1][1], 40)
})

test('property submission shows pending feedback and blocks duplicate clicks', () => {
  const form = load('src/components/listings/ListingSubmissionForm.tsx', {
    react: { useState: () => ['', () => {}] },
    'react-dom': { useFormStatus: () => ({ pending: true }) },
  })
  const html = require('react-dom/server').renderToStaticMarkup(form.default({ action: async () => {}, children: null }))
  assert.match(html, /Submitting your property/)
  assert.match(html, /disabled=""/)
  assert.match(html, /Please wait/)
})

test('blocked native form validation gets an explicit field error', () => {
  let error = ''
  const form = load('src/components/listings/ListingSubmissionForm.tsx', {
    react: { useState: () => ['', (value) => { error = value }] },
    'react-dom': { useFormStatus: () => ({ pending: false }) },
  })
  const element = form.default({ action: async () => {}, children: null })
  element.props.onInvalidCapture({ target: { name: 'price_monthly', validationMessage: 'Enter a valid price.' } })
  assert.equal(error, 'Please check price monthly: Enter a valid price.')
})

test('new property form supports decimal rents and enforces the server title length', async () => {
  const page = load('src/app/dashboard/landlord/listings/new/page.tsx', {
    '@/actions/listings': { createListing: async () => {} },
    '@/components/map/LocationPicker': { default: () => null },
    '@/components/listings/ListingSubmissionForm': { default: ({ children }) => require('react').createElement('form', null, children) },
  })
  const html = require('react-dom/server').renderToStaticMarkup(await page.default({ searchParams: Promise.resolve({}) }))
  assert.match(html, /minLength="5"/)
  assert.match(html, /step="0.01"/)
})
