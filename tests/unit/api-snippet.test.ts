import { expect, test } from 'bun:test';
import vm from 'node:vm';
import { generateSnippets, type HeaderRow } from '../../src/lib/api-snippet';

const rows = (pairs: Array<[string, string]>): HeaderRow[] => pairs.map(([key, value], i) => ({ id: String(i), key, value }));
const gen = (url: string, method: string, body = '', headers: HeaderRow[] = []) => {
  const r = generateSnippets(url, method, body, headers, '', []);
  if (!r.ok) throw new Error(r.error);
  return r;
};

/** Run the fetch snippet in a sandbox and capture what it would send. */
function recordFetch(js: string) {
  const calls: Array<{ url: string; init: { method: string; headers?: Record<string, string>; body?: string } }> = [];
  const fakeResponse = { json: () => Promise.resolve(null) };
  vm.runInNewContext(js, { fetch: (url: string, init: never) => { calls.push({ url, init }); return Promise.resolve(fakeResponse); }, console: { log() {} } });
  return calls[0];
}

test('cURL turns off URL globbing so brackets and braces stay literal', () => {
  const { snippets } = gen('https://example.test/range/[1-2]', 'GET');
  expect(snippets.curl.split('\n')[0]).toBe("curl --globoff -X GET 'https://example.test/range/[1-2]'");
});

test('the URL is percent-encoded the way new URL() serializes it', () => {
  const raw = 'https://api.example.com/v1/ünïcode path?q=a b&x=é';
  const { snippets } = gen(raw, 'GET');
  expect(snippets.curl).toContain(`'${new URL(raw).href}'`);
  expect(new URL(raw).href).toBe('https://api.example.com/v1/%C3%BCn%C3%AFcode%20path?q=a%20b&x=%C3%A9');
  expect(recordFetch(snippets.js).url).toBe(new URL(raw).href);
  // Text that does not parse as a URL is left as typed.
  expect(gen('not a url', 'GET').snippets.curl).toContain("'not a url'");
});

test('the body is emitted byte for byte, including outer whitespace', () => {
  const body = '\n  {"ok":true}\r\n';
  const { snippets } = gen('https://example.test/', 'POST', body);
  expect(recordFetch(snippets.js).init.body).toBe(body);
  expect(snippets.python).toContain(`payload = ${JSON.stringify(body)}`);
  expect(snippets.curl).toContain(`-d '${body}'`);
  // Whitespace alone still counts as no body.
  expect(gen('https://example.test/', 'POST', '  \n').snippets.curl).not.toContain('-d');
});

test('the fetch snippet keeps a header named __proto__', () => {
  const { snippets } = gen('https://example.test/', 'GET', '', rows([['__proto__', 'a'], ['X-Ok', '1']]));
  const sent = recordFetch(snippets.js).init.headers!;
  expect(Object.keys(sent)).toEqual(['__proto__', 'X-Ok']);
  expect(Object.getOwnPropertyDescriptor(sent, '__proto__')?.value).toBe('a');
});

test('duplicate header rows and unsendable values get a visible note', () => {
  const dup = gen('https://example.test/', 'GET', '', rows([['X-Repeat', '1'], ['x-repeat', '2']]));
  expect(dup.notes).toEqual(['X-Repeat appears more than once. Only the first row is used, since requests and fetch keep one value per header name.']);
  const wide = gen('https://example.test/', 'GET', '', rows([['X-Name', '雪🐚'], ['X-Fine', 'café']]));
  expect(wide.notes).toEqual(["X-Name has characters outside Latin-1, and fetch and requests refuse to send those in a header. Percent-encode the value or keep it to plain ASCII."]);
  expect(gen('https://example.test/', 'GET', '', rows([['A', '1']])).notes).toEqual([]);
});

test('a body with non-breaking spaces around the JSON is invalid, since it is sent byte for byte', () => {
  const nbsp = ' ';
  const r = generateSnippets('https://api.example.com', 'POST', `${nbsp}{"a":1}${nbsp}`, [], '', []);
  expect(r).toEqual({ ok: false, error: 'Request body is not valid JSON. Fix the JSON to generate snippets.' });
  // Ordinary JSON whitespace around it is still fine, and a blank body is still empty.
  expect(gen('https://api.example.com', 'POST', ' \n{"a":1}\n').snippets.curl).toContain(`-d ' \n{"a":1}\n'`);
  expect(generateSnippets('https://api.example.com', 'POST', `${nbsp} `, [], '', []).ok).toBe(true);
});

test('a header with an empty value is sent empty by cURL too', () => {
  const r = gen('https://api.example.com', 'GET', '', rows([['X-Empty', ''], ['X-Full', 'v']]));
  expect(r.snippets.curl).toContain(`-H 'X-Empty;'`);
  expect(r.snippets.curl).not.toContain('X-Empty:');
  expect(r.snippets.curl).toContain(`-H 'X-Full: v'`);
  expect(recordFetch(r.snippets.js).init.headers).toMatchObject({ 'X-Empty': '' });
});
