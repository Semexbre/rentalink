const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { PGlite } = require('@electric-sql/pglite')

test('isolated PostgreSQL: registration, photos, approval and public visibility obey existing RLS', async () => {
  const db = new PGlite()
  try {
    // Minimal Supabase platform scaffolding; application schema/policies are unmodified.
    await db.exec([
      'create role anon; create role authenticated; create role service_role bypassrls;',
      'create schema auth;',
      'create table auth.users (id uuid primary key, raw_user_meta_data jsonb);',
      "create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;",
      'create schema storage;',
      'create table storage.buckets (id text primary key, name text, public boolean);',
      'create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);',
      'alter table storage.objects enable row level security;',
      "create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1)-1] $$;",
      'grant usage on schema public, auth, storage to anon, authenticated;',
    ].join('\n'))
    await db.exec(fs.readFileSync('supabase/schema.sql', 'utf8'))
    await db.exec(fs.readFileSync('supabase/migrations/202612070001_stage_fixes.sql', 'utf8'))
    await db.exec('grant select, insert, update, delete on all tables in schema public, storage to anon, authenticated;')
    await db.exec(fs.readFileSync('supabase/migrations/202612090001_verification_notifications.sql', 'utf8'))
    const landlord = '00000000-0000-0000-0000-000000000001'
    const admin = '00000000-0000-0000-0000-000000000002'
    const outsider = '00000000-0000-0000-0000-000000000003'
    const stranger = '00000000-0000-0000-0000-000000000004'
    for (const [id, role] of [[landlord, 'landlord'], [admin, 'admin'], [outsider, 'tenant'], [stranger, 'tenant']]) {
      await db.query('insert into auth.users values ($1, $2)', [id, JSON.stringify({ role, full_name: 'Test user' })])
    }
    assert.equal((await db.query('select role from profiles where id=$1', [landlord])).rows[0].role, 'landlord')
    assert.equal((await db.query('select role from profiles where id=$1', [admin])).rows[0].role, 'tenant')
    await db.query("update profiles set role='admin' where id=$1", [admin])
    const as = async (role, id = '') => {
      await db.exec('reset role; set role ' + role)
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id])
    }
    await as('authenticated', landlord)
    const listing = (await db.query("insert into listings(landlord_id,title,property_type,price_monthly,status) values($1,'Isolated test property','house',12000,'pending') returning id,currency,city", [landlord])).rows[0]
    assert.equal(listing.currency, 'ETB')
    assert.equal(listing.city, 'Addis Ababa')
    await assert.rejects(db.query("update profiles set role='admin' where id=$1", [landlord]), /Not allowed/)
    await assert.rejects(db.query("update listings set status='published' where id=$1", [listing.id]), /Only admins/)
    const path = landlord + '/' + listing.id + '/photo.png'
    await db.query("insert into storage.objects(bucket_id,name) values('listing-photos',$1)", [path])
    await db.query("insert into listing_photos(listing_id,url) values($1,'https://example.test/photo.png')", [listing.id])
    await as('authenticated', outsider)
    await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('listing-photos',$1)", [path]), /row-level security/)
    assert.equal((await db.query("update listings set status='draft' where id=$1 returning id", [listing.id])).rows.length, 0)
    await as('anon')
    assert.equal((await db.query('select id from listings')).rows.length, 0)
    assert.equal((await db.query('select id from listing_photos')).rows.length, 0)
    await as('authenticated', admin)
    assert.equal((await db.query('select id from listings')).rows.length, 1)
    await db.query("update listings set status='published' where id=$1", [listing.id])
    await as('anon')
    assert.equal((await db.query('select id from listings')).rows.length, 1)
    assert.equal((await db.query('select id from listing_photos')).rows.length, 1)
    await as('authenticated', outsider)
    const viewing = (await db.query("insert into viewings(listing_id,tenant_id,scheduled_at) values($1,$2,now()+interval '1 day') returning id", [listing.id, outsider])).rows[0]
    await as('authenticated', stranger)
    assert.equal((await db.query("update viewings set status='cancelled' where id=$1 returning id", [viewing.id])).rows.length, 0)
    await as('authenticated', landlord)
    assert.equal((await db.query("update viewings set status='confirmed' where id=$1 returning status", [viewing.id])).rows[0].status, 'confirmed')
    await as('authenticated', outsider)
    assert.equal((await db.query("update viewings set status='cancelled' where id=$1 returning status", [viewing.id])).rows[0].status, 'cancelled')
    await as('authenticated', landlord)
    await assert.rejects(db.query("update profiles set verification_status='approved' where id=$1", [landlord]), /Not allowed/)
    await assert.rejects(db.query("update profiles set verification_status='pending' where id=$1", [landlord]), /Not allowed/)
    await db.query("insert into storage.objects(bucket_id,name) values('id-documents',$1)", [landlord + '/id.png'])
    await as('postgres')
    await db.query("insert into profile_private(id,id_document_path,telegram_link_code,telegram_link_expires_at) values($1,$2,'ABCD1234',now()+interval '15 minutes')", [landlord, landlord + '/id.png'])
    await as('authenticated', landlord)
    assert.equal((await db.query('select id from profile_private')).rows.length, 1)
    await assert.rejects(db.query("update profile_private set telegram_id='999' where id=$1", [landlord]), /permission denied|row-level security/)
    await db.query("update profiles set verification_status='pending' where id=$1", [landlord])
    await as('authenticated', stranger)
    assert.equal((await db.query('select id from profile_private')).rows.length, 0)
    assert.equal((await db.query("select id from storage.objects where bucket_id='id-documents'")).rows.length, 0)
    await as('authenticated', admin)
    await db.query("update profiles set verified=true,verification_status='approved' where id=$1", [landlord])
    await as('postgres')
    assert.equal((await db.query("select public from storage.buckets where id='id-documents'")).rows[0].public, false)
    const consume = "update profile_private set telegram_id='123',telegram_link_code=null,telegram_link_expires_at=null where telegram_link_code='ABCD1234' and telegram_link_expires_at>now() returning id"
    assert.equal((await db.query(consume)).rows.length, 1)
    assert.equal((await db.query(consume)).rows.length, 0)
    await as('authenticated', outsider)
    await db.query('insert into favorites(user_id,listing_id) values($1,$2)', [outsider, listing.id])
    assert.equal((await db.query('select listing_id from favorites')).rows.length, 1)
    await as('authenticated', stranger)
    assert.equal((await db.query('select listing_id from favorites')).rows.length, 0)
    await assert.rejects(db.query('insert into favorites(user_id,listing_id) values($1,$2)', [landlord, listing.id]), /row-level security/)
    assert.equal((await db.query('delete from favorites where user_id=$1 returning listing_id', [outsider])).rows.length, 0)
    await as('authenticated', outsider)
    assert.equal((await db.query('delete from favorites where user_id=$1 returning listing_id', [outsider])).rows.length, 1)
    await as('postgres')
    await db.query("update profile_private set telegram_link_code='ABCD1234',telegram_link_expires_at=now()-interval '1 minute' where id=$1", [landlord])
    assert.equal((await db.query(consume)).rows.length, 0)
  } finally {
    await db.close()
  }
})
