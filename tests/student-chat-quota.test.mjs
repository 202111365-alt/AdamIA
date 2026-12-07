import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('la cuota estudiantil devuelve el reintento y conserva los intentos fallidos para el límite por minuto', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema adam_private;
    create table public.adam_messages (id uuid primary key, user_id uuid not null, role text not null);
    create table adam_private.ai_runs (
      message_id uuid primary key, user_id uuid not null, lease_id uuid not null default gen_random_uuid(),
      started_at timestamptz not null default now(), completed_at timestamptz
    );
    create table adam_private.ai_attempts (
      id bigint generated always as identity primary key, user_id uuid not null, started_at timestamptz not null default now()
    );
  `);
  const migration = await readFile(new URL('../supabase/migrations/20261207012851_adam_student_chat_quota.sql', import.meta.url), 'utf8');
  await db.exec(migration);
  const query = async (sql, params) => (await db.query(sql, params)).rows[0];
  const student = crypto.randomUUID();
  const other = crypto.randomUUID();
  const messages = Array.from({ length: 3 }, () => crypto.randomUUID());
  for (const id of messages) await query("insert into public.adam_messages values ($1,$2,'user')", [id, student]);
  await query(`insert into adam_private.ai_attempts(user_id,started_at)
    select $1, now() - interval '2 hours' - i * interval '1 second' from generate_series(1,99) as i`, [student]);

  const claim = async (id, owner = student) =>
    (await query('select public.adam_begin_chat($1,$2,false) as result', [owner, id])).result;
  const release = (id, lease) => query('select public.adam_release_chat($1,$2,$3)', [student, id, lease]);
  const usage = () => query(`select count(*)::int attempts, count(*) filter (where not refunded)::int charged
    from adam_private.ai_attempts where user_id=$1`, [student]);
  assert.equal((await claim(messages[0], other)).status, 'missing');
  const first = await claim(messages[0]);
  assert.equal(first.status, 'claimed');
  assert.deepEqual(await usage(), { attempts: 100, charged: 100 });
  const blocked = await claim(messages[1]);
  assert.equal(blocked.status, 'rate_limited');
  const { next } = await query("select to_jsonb(min(started_at) + interval '24 hours') as next from adam_private.ai_attempts where user_id=$1", [student]);
  assert.equal(blocked.retry_at, next);

  await release(messages[0], crypto.randomUUID());
  assert.deepEqual(await usage(), { attempts: 100, charged: 100 });
  await release(messages[0], first.lease);
  assert.deepEqual(await usage(), { attempts: 100, charged: 99 });
  const saved = await claim(messages[1]);
  assert.equal(saved.status, 'claimed');
  await query('update adam_private.ai_runs set completed_at=now() where message_id=$1', [messages[1]]);
  await release(messages[1], saved.lease);
  assert.deepEqual(await usage(), { attempts: 101, charged: 100 });

  await query(`insert into adam_private.ai_attempts(user_id, refunded)
    select $1, true from generate_series(1,4)`, [student]);
  await query('update adam_private.ai_attempts set refunded=true where user_id=$1', [student]);
  const burst = await claim(messages[2]);
  assert.equal(burst.status, 'rate_limited');
  assert.ok(Date.parse(burst.retry_at) > Date.now() && Date.parse(burst.retry_at) < Date.now() + 61_000);
  assert.deepEqual(await usage(), { attempts: 105, charged: 0 });

  const otherMessage = crypto.randomUUID();
  await query("insert into public.adam_messages values ($1,$2,'user')", [otherMessage, other]);
  await query(`insert into adam_private.ai_attempts(user_id, refunded, started_at)
    select $1,true,now()-interval '1 hour' from generate_series(1,195)`, [student]);
  assert.equal((await claim(otherMessage, other)).status, 'rate_limited');
});
