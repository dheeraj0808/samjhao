/*!
 * samjhao: Node.js errors explained in Hinglish.
 * Author: Dheeraj Singh (https://github.com/dheeraj0808)
 * https://github.com/dheeraj0808/samjhao · MIT License
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawnSync } = require('child_process');

const BIN = path.join(__dirname, '..', 'bin', 'samjhao.js');
const FIX = path.join(__dirname, 'fixtures');

function samjhao(...args) {
  const r = spawnSync(process.execPath, [BIN, ...args], {
    cwd: FIX,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', NODE_OPTIONS: '', SAMJHAO_STACK: '' },
    timeout: 20000,
  });
  return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr };
}

test('undefined property: names the variable, shows the line, exits 1', () => {
  const r = samjhao('node', 'undefined-prop.js');
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /💥 TypeError: Cannot read properties of undefined \(reading 'name'\)/);
  assert.match(r.err, /"user\.name" padh rahe ho, par "user" abhi undefined hai/);
  assert.match(r.err, /📍 undefined-prop\.js:3/);
  assert.match(r.err, /3 │ console\.log\(user\.name\);/);
});

test('short form: samjhao file.js', () => {
  const r = samjhao('undefined-prop.js');
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /"user\.name"/);
});

test('missing package: says npm install, points at the require line', () => {
  const r = samjhao('missing-package.js');
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /npm install expresss-not-a-real-package/);
  assert.match(r.err, /📍 missing-package\.js:1/);
});

test('ES module import without .js: says to add the extension', () => {
  const r = samjhao('esm/main.js');
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /"util\.js" likho/);
  assert.match(r.err, /📍 esm[\\/]main\.js:1/);
});

test('unhandled rejection: explained, with the promise note', () => {
  const r = samjhao('rejection.js');
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /khaali text mila/);
  assert.match(r.err, /Promise ka error tha/);
});

test('console.error(err): original kept, explained once, app keeps running', () => {
  const r = samjhao('logged.js');
  assert.strictEqual(r.code, 0);
  assert.match(r.out, /still running/);
  assert.match(r.err, /SyntaxError: Unexpected token '<'/);
  assert.strictEqual(r.err.split('JSON aana tha, par HTML aaya').length - 1, 1);
});

test('stack strings printed by Express are explained', () => {
  const r = samjhao('express-string.js');
  assert.strictEqual(r.code, 0);
  assert.match(r.err, /── samjhao ──/);
  assert.match(r.err, /"map"/);
});

test('unknown error: printed as Node prints it', () => {
  const r = samjhao('unknown.js');
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /Error: something only this app does/);
  assert.match(r.err, /at Object\.<anonymous>/);
  assert.doesNotMatch(r.err, /🧐/);
});

test("the app's own uncaughtException handler still decides", () => {
  const r = samjhao('own-handler.js');
  assert.strictEqual(r.code, 3);
  assert.match(r.out, /my handler ran/);
});

test('port clash: explains EADDRINUSE with the port', () => {
  const r = samjhao('port-clash.js');
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /Port \d+ par pehle se koi aur program chal raha hai/);
  assert.match(r.err, /lsof -i :\d+/);
});

test('exit codes pass through', () => {
  const r = samjhao('exit-code.js');
  assert.strictEqual(r.code, 5);
  assert.match(r.out, /ok/);
});

test('import "samjhao" in an ES module', () => {
  const r = spawnSync(process.execPath, ['import-api.mjs'], { cwd: FIX, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /"config\.port" padh rahe ho/);
});

test('node -r samjhao', () => {
  const r = spawnSync(process.execPath, ['-r', path.join(__dirname, '..', 'index.js'), 'undefined-prop.js'], {
    cwd: FIX,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /"user\.name"/);
});

test('command that does not exist', () => {
  const r = samjhao('definitely-not-a-command-xyz');
  assert.strictEqual(r.code, 127);
  assert.match(r.err, /"definitely-not-a-command-xyz" command is computer par mili hi nahi/);
});

test('--demo, --list, --help, --version', () => {
  assert.match(samjhao('--demo').out, /"req\.body" undefined hai/);
  assert.match(samjhao('--list').out, /samjhao \d+ tarah ke errors samjhata hai/);
  assert.match(samjhao('--help').out, /samjhao node app\.js/);
  assert.match(samjhao('--version').out, /^\d+\.\d+\.\d+/);
});
