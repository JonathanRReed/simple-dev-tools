import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import initSqlJs from 'sql.js';
const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../../public/sqlite-worker.js', import.meta.url), 'utf8');
async function harness() {
  const messages = [];
  let ready;
  const loaded = new Promise(resolve => { ready = resolve; });
  const context = { Uint8Array, Error, importScripts() {}, initSqlJs: () => initSqlJs({ locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm') }), postMessage(message) { messages.push(message); if (message.type === 'ready' || message.type === 'init-error') ready(message); } };
  context.self = context;
  vm.runInNewContext(source, context);
  expect((await loaded).type).toBe('ready');
  return sql => { context.onmessage({ data: { id: messages.length, sql } }); return messages.at(-1); };
}
test('SQLite worker preserves empty selects, writes, RETURNING, and later reads', async () => {
  const run = await harness();
  const reply = run('CREATE TABLE t(x); INSERT INTO t VALUES (1),(2); SELECT * FROM t WHERE 0;');
  expect(reply.type).toBe('result');
  expect(reply.result.changed).toBe(2);
  expect(reply.result.results[0].columns).toEqual(['x']);
  expect(reply.result.results[0].values).toEqual([]);
  expect(run('INSERT INTO t VALUES(3) RETURNING x;').result.changed).toBe(1);
  expect(run('SELECT count(*) FROM t;').result.results[0].values).toEqual([[3]]);
  expect(run('PRAGMA hard_heap_limit;').result.results[0].values).toEqual([[67108864]]);
  expect(run('SELECT * FROM missing').type).toBe('error');
  expect(run('SELECT 42').result.results[0].values).toEqual([[42]]);
});
test('SQLite worker caps result size and stops remaining batch statements', async () => {
  const run = await harness();
  const reply = run('WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<12000) SELECT x FROM n; CREATE TABLE should_not_exist(x);');
  expect(reply.result.truncated).toBe(true);
  expect(reply.result.results[0].values.length).toBe(10000);
  expect(run('SELECT * FROM should_not_exist').type).toBe('error');
});
test('SQLite worker returns 64-bit integers exactly and keeps small numbers as numbers', async () => {
  const run = await harness();
  const reply = run('SELECT 9007199254740993 AS id, 9223372036854775807 AS max_id, -9223372036854775808 AS min_id, 42 AS n, 1.25 AS f;');
  expect(reply.result.results[0].values).toEqual([[9007199254740993n, 9223372036854775807n, -9223372036854775808n, 42, 1.25]]);
});
test('SQLite worker runs a script of a few hundred statements', async () => {
  const run = await harness();
  const inserts = Array.from({ length: 300 }, (_, i) => `INSERT INTO s VALUES (${i});`).join('\n');
  const reply = run(`CREATE TABLE s(x);\n${inserts}\nSELECT count(*) AS n FROM s;`);
  expect(reply.result.truncated).toBe(false);
  expect(reply.result.results[0].values).toEqual([[300]]);
});
test('SQLite worker names the limit that stopped a run', async () => {
  const run = await harness();
  const rows = run('WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<12000) SELECT x FROM n;');
  expect(rows.result.limit).toBe('rows');
  const sets = run(Array.from({ length: 25 }, () => 'SELECT 1;').join(''));
  expect(sets.result.limit).toBe('results');
  expect(sets.result.results.length).toBe(20);
  const bytes = run("WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<5000) SELECT printf('%.1000c', 'a') FROM n;");
  expect(bytes.result.limit).toBe('bytes');
  expect(run('SELECT 1').result.limit).toBeUndefined();
});
