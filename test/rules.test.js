/*!
 * samjhao: Node.js errors explained in Hinglish.
 * Author: Dheeraj Singh (https://github.com/dheeraj0808)
 * https://github.com/dheeraj0808/samjhao · MIT License
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { explain, format, list } = require('../core');

/** Runs fn and returns what it throws. */
function thrown(fn) {
  try {
    fn();
  } catch (err) {
    return err;
  }
  throw new Error('expected a throw');
}

const sys = (message, fields) => Object.assign(new Error(message), fields);

// Real errors from Node wherever Node can make them; messages copied from
// the libraries (Express, Mongoose, jsonwebtoken, bcrypt, Prisma) otherwise.
const cases = [
  ['read-undefined', () => thrown(() => { const user = undefined; return user.name; })],
  ['read-undefined', () => thrown(() => { const user = null; return user.name; })],
  ['read-undefined', () => new TypeError("Cannot read property 'name' of undefined")],
  ['set-undefined', () => thrown(() => { const u = undefined; u.name = 'x'; })],
  ['destructure-undefined', () => thrown(() => { const { a } = undefined; return a; })],
  ['array-method-not-function', () => thrown(() => { const list = {}; list.map((x) => x); })],
  ['then-not-function', () => thrown(() => { const p = 5; p.then(() => {}); })],
  ['not-a-function', () => thrown(() => { const f = 5; f(); })],
  ['not-iterable', () => thrown(() => { for (const x of 5) return x; })],
  ['not-iterable', () => thrown(() => { const [a] = undefined; return a; })],
  ['const-assign', () => thrown(() => { const x = 1; x = 2; })],
  ['not-a-constructor', () => thrown(() => { const A = 5; return new A(); })],
  ['class-without-new', () => thrown(() => { class A {} A(); })],
  ['circular-json', () => thrown(() => { const o = {}; o.self = o; JSON.stringify(o); })],
  ['bigint-json', () => thrown(() => JSON.stringify({ a: 1n }))],
  ['bigint-mix', () => thrown(() => 1n + Number('1'))],
  ['null-to-object', () => thrown(() => Object.keys(undefined))],
  ['reduce-empty', () => thrown(() => [].reduce((a, b) => a + b))],
  ['not-defined', () => thrown(() => eval('someUnknownThing'))],
  ['browser-global', () => thrown(() => eval('window.x'))],
  ['before-init', () => thrown(() => eval('x; let x = 1'))],
  ['esm-scope', () => new ReferenceError('__dirname is not defined in ES module scope')],
  ['json-html', () => thrown(() => JSON.parse('<!DOCTYPE html>'))],
  ['json-empty', () => thrown(() => JSON.parse(''))],
  ['json-invalid', () => thrown(() => JSON.parse('hello'))],
  ['json-invalid', () => thrown(() => JSON.parse('{"a":1,}'))],
  ['await-not-async', () => thrown(() => new Function('function f(){ await 1 }'))],
  ['already-declared', () => thrown(() => new Function('let a = 1; let a = 2;'))],
  ['unexpected-end', () => thrown(() => new (require('vm').Script)('if (true) {'))],
  ['missing-paren', () => thrown(() => new Function('console.log("a" "b")'))],
  ['syntax-typo', () => thrown(() => new Function('let a = (1;'))],
  ['import-outside-module', () => new SyntaxError('Cannot use import statement outside a module')],
  ['call-stack', () => thrown(() => { const f = () => f(); f(); })],
  ['invalid-date', () => thrown(() => new Date('x').toISOString())],
  ['invalid-array-length', () => thrown(() => new Array(-1))],
  ['invalid-count', () => thrown(() => 'a'.repeat(-1))],
  ['invalid-url', () => thrown(() => new URL('abc'))],
  ['invalid-url', () => thrown(() => new URL(undefined))],
  ['invalid-arg-undefined', () => thrown(() => require('fs').readFileSync(undefined))],
  ['file-not-found', () => thrown(() => require('fs').readFileSync('no-such-file.txt'))],
  ['already-exists', () => sys("EEXIST: file already exists, mkdir 'uploads'", { code: 'EEXIST' })],
  ['is-directory', () => thrown(() => require('fs').readFileSync(__dirname))],
  ['module-not-found', () => thrown(() => require('expresss-no-such-pkg'))],
  ['module-not-found', () => thrown(() => require('./no-such-file'))],
  ['port-in-use', () => sys('listen EADDRINUSE: address already in use :::3000', { code: 'EADDRINUSE', port: 3000, syscall: 'listen' })],
  ['connection-refused', () => sys('connect ECONNREFUSED 127.0.0.1:27017', { code: 'ECONNREFUSED', address: '127.0.0.1', port: 27017 })],
  ['connection-refused', () => new Error('MongooseServerSelectionError: connect ECONNREFUSED ::1:27017')],
  ['dns-not-found', () => sys('getaddrinfo ENOTFOUND undefined', { code: 'ENOTFOUND', hostname: 'undefined' })],
  ['network-timeout', () => sys('connect ETIMEDOUT 1.2.3.4:443', { code: 'ETIMEDOUT' })],
  ['command-not-found', () => sys('spawn python ENOENT', { code: 'ENOENT', syscall: 'spawn python', path: 'python' })],
  ['permission-denied', () => sys('listen EACCES: permission denied 0.0.0.0:80', { code: 'EACCES', syscall: 'listen', port: 80 })],
  ['esm-module-not-found', () => sys("Cannot find package 'expresss' imported from /app/index.js", { code: 'ERR_MODULE_NOT_FOUND' })],
  ['esm-dir-import', () => sys("Directory import '/app/utils' is not supported resolving ES modules imported from /app/index.js", { code: 'ERR_UNSUPPORTED_DIR_IMPORT' })],
  ['require-esm', () => sys('require() of ES Module /x/index.js not supported.', { code: 'ERR_REQUIRE_ESM' })],
  ['unknown-file-extension', () => sys('Unknown file extension ".ts" for /app/index.ts', { code: 'ERR_UNKNOWN_FILE_EXTENSION' })],
  ['headers-sent', () => sys('Cannot set headers after they are sent to the client', { code: 'ERR_HTTP_HEADERS_SENT' })],
  ['express-route-handler', () => new Error('Route.post() requires a callback function but got a [object Undefined]')],
  ['express-use-middleware', () => new TypeError('Router.use() requires a middleware function but got a Object')],
  ['express5-handler', () => new TypeError('argument handler must be a function')],
  ['express5-wildcard', () => new TypeError('Missing parameter name at 1: https://git.new/pathToRegexpError')],
  ['mongoose-uri-undefined', () => new Error('The `uri` parameter to `openUri()` must be a string, got "undefined". Make sure the first parameter to `mongoose.connect()` or `mongoose.createConnection()` is a string.')],
  ['mongoose-buffering', () => new Error('Operation `users.findOne()` buffering timed out after 10000ms')],
  ['mongo-duplicate-key', () => sys('E11000 duplicate key error collection: test.users index: email_1 dup key: { email: "a@b.com" }', { code: 11000, keyValue: { email: 'a@b.com' } })],
  ['mongoose-cast', () => new Error('Cast to ObjectId failed for value "abc" (type string) at path "_id" for model "User"')],
  ['mongoose-validation', () => Object.assign(new Error('User validation failed: email: Path `email` is required.'), { name: 'ValidationError' })],
  ['prisma-generate', () => new Error('@prisma/client did not initialize yet. Please run "prisma generate" and try to import it again.')],
  ['jwt-secret-missing', () => new Error('secretOrPrivateKey must have a value')],
  ['jwt-malformed', () => Object.assign(new Error('jwt malformed'), { name: 'JsonWebTokenError' })],
  ['jwt-expired', () => Object.assign(new Error('jwt expired'), { name: 'TokenExpiredError' })],
  ['jwt-invalid-signature', () => Object.assign(new Error('invalid signature'), { name: 'JsonWebTokenError' })],
  ['bcrypt-missing-args', () => new Error('data and salt arguments required')],
  ['fetch-failed', () => new TypeError('fetch failed')],
];

for (const [id, make] of cases) {
  const err = make();
  test(`${id}: ${String(err.message).split('\n')[0].slice(0, 70)}`, () => {
    const r = explain(err);
    assert.ok(r, 'no explanation');
    assert.strictEqual(r.id, id);
    assert.ok(r.explain.length > 10);
    assert.ok(Array.isArray(r.fix) && r.fix.length > 0);
  });
}

test('every rule has a test case', () => {
  const tested = new Set(cases.map(([id]) => id));
  const missing = list().map((r) => r.id).filter((id) => !tested.has(id));
  assert.deepStrictEqual(missing, []);
});

test('names the variable that was undefined, and points at the line', () => {
  const err = thrown(() => {
    const user = undefined;
    return user.name;
  });
  const r = explain(err);
  assert.match(r.explain, /"user\.name" padh rahe ho, par "user" abhi undefined hai/);
  assert.strictEqual(r.location.file, __filename);
  assert.match(r.location.source, /user\.name/);
});

test('req.body undefined explains express.json()', () => {
  const r = explain(new TypeError("Cannot destructure property 'email' of 'req.body' as it is undefined."));
  assert.match(r.fix[0], /express\.json\(\)/);
});

test('a missing package says which one to install', () => {
  const r = explain(thrown(() => require('@scope/no-such-pkg/sub/path')));
  assert.match(r.fix[0], /npm install @scope\/no-such-pkg`/);
});

test('MongoDB port is recognised', () => {
  const r = explain(sys('connect ECONNREFUSED 127.0.0.1:27017', { code: 'ECONNREFUSED', port: 27017 }));
  assert.match(r.explain, /MongoDB/);
});

test('fetch failed explains the cause', () => {
  const cause = sys('connect ECONNREFUSED 127.0.0.1:5000', { code: 'ECONNREFUSED', port: 5000 });
  const r = explain(new TypeError('fetch failed', { cause }));
  assert.ok(r);
});

test('stack strings printed by Express are understood', () => {
  const stack = "TypeError: Cannot read properties of undefined (reading 'map')\n    at /app/routes/posts.js:12:20\n    at Layer.handle [as handle_request] (/app/node_modules/express/lib/router/layer.js:95:5)";
  const r = explain(stack);
  assert.strictEqual(r.id, 'read-undefined');
});

test('unknown errors return null and print as Node would', () => {
  const err = new Error('something only my app does');
  assert.strictEqual(explain(err), null);
  assert.match(format(err, { color: false }), /something only my app does/);
});

test('odd values never throw', () => {
  for (const v of [undefined, null, 0, '', 'text', {}, [], Symbol('x'), { message: 5 }]) {
    assert.doesNotThrow(() => explain(v));
    assert.doesNotThrow(() => format(v, { color: false }));
  }
});

test('format has the header, explanation, line and fix, without colour', () => {
  const text = format(
    thrown(() => {
      const user = undefined;
      return user.name;
    }),
    { color: false }
  );
  assert.match(text, /💥 TypeError: Cannot read properties of undefined \(reading 'name'\)/);
  assert.match(text, /🧐 /);
  assert.match(text, /📍 .*rules\.test\.js:\d+/);
  assert.match(text, /🔧 Pehle check karo: `user\?\.name`/);
  assert.doesNotMatch(text, /\x1b\[/);
});
