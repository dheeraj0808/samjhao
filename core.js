/*!
 * samjhao: Node.js errors explained in Hinglish.
 * Author: Dheeraj Singh (https://github.com/dheeraj0808)
 * https://github.com/dheeraj0808/samjhao · MIT License
 */
'use strict';

const fs = require('fs');
const path = require('path');
const util = require('util');
const { rules, rel, toPath } = require('./lib/rules');

const OWN_FILES = new Set(['core.js', 'index.js'].map((f) => path.join(__dirname, f)));
const OWN_DIRS = ['lib', 'bin'].map((d) => path.join(__dirname, d) + path.sep);
const SYSTEM_CODE = /\b(EADDRINUSE|ECONNREFUSED|ENOTFOUND|ENOENT|EACCES|EPERM|ETIMEDOUT|ECONNRESET|EEXIST|EISDIR)\b/;

// ───────────── Reading the error ─────────────

/** Errors, error-like objects, stack strings printed by Express, or thrown non-errors. */
function toErrorLike(value) {
  if (value instanceof Error) return value;
  if (value && typeof value === 'object' && typeof value.message === 'string') return value;
  if (typeof value === 'string') {
    const m = /^(?:Uncaught )?([A-Z]\w*(?:Error|Exception)|Error)(?: \[([A-Z0-9_]+)\])?: ([^\n]*)/.exec(value);
    if (m && /\n\s+at /.test(value)) return { name: m[1], code: m[2], message: m[3], stack: value };
  }
  return null;
}

/** Stack frames as { file, line, col, fn }. */
function parseStack(stack) {
  const frames = [];
  for (const raw of String(stack || '').split('\n')) {
    const m = /^\s*at (?:(.*?) \()?(.+?):(\d+):(\d+)\)?$/.exec(raw);
    if (m) frames.push({ fn: m[1] || null, file: toPath(m[2]), line: +m[3], col: +m[4] });
  }
  return frames;
}

function isUserFile(file) {
  return (
    file &&
    !file.startsWith('node:') &&
    !file.startsWith('internal/') &&
    file !== '<anonymous>' &&
    !/[\\/]node_modules[\\/]/.test(file) &&
    !OWN_FILES.has(file) &&
    !OWN_DIRS.some((d) => file.startsWith(d)) &&
    path.isAbsolute(file)
  );
}

function readLines(file, readSource) {
  try {
    if (readSource) {
      const text = readSource(file);
      if (typeof text === 'string') return text.split(/\r?\n/);
    }
    if (fs.statSync(file).size > 2_000_000) return null;
    return fs.readFileSync(file, 'utf8').split(/\r?\n/);
  } catch {
    return null;
  }
}

/** The file, line and column in the user's own code where the error happened. */
function locate(stack) {
  // CommonJS syntax errors start with "/path/file.js:12".
  const head = /^(.+?):(\d+)\n/.exec(String(stack || ''));
  if (head && isUserFile(toPath(head[1]))) {
    const caret = /\n([^\n]*)\n(\s*)\^/.exec(stack);
    return { file: toPath(head[1]), line: +head[2], col: caret ? caret[2].length + 1 : null };
  }
  const frames = parseStack(stack);
  const user = frames.find((f) => isUserFile(f.file));
  const top = frames[0];
  return user ? { ...user, topFn: top && top.fn } : { topFn: top && top.fn };
}

function normalize(error, opts = {}) {
  const err = toErrorLike(error);
  if (!err) return null;
  const message = String(err.message || '');
  let code = typeof err.code === 'string' ? err.code : undefined;
  if (!code) {
    const m = SYSTEM_CODE.exec(message);
    if (m) code = m[1];
  }
  const stack = typeof err.stack === 'string' ? err.stack : '';
  const loc = locate(stack);
  let sourceLine = null;
  if (loc.file && loc.line) {
    const lines = readLines(loc.file, opts.readSource);
    sourceLine = lines ? lines[loc.line - 1] ?? null : null;
  }
  return {
    err,
    name: String(err.name || 'Error'),
    message,
    code,
    syscall: err.syscall,
    file: loc.file || null,
    line: loc.line || null,
    col: loc.col || null,
    fnName: loc.topFn || null,
    sourceLine,
  };
}

function findNeedle(file, needle, readSource) {
  const lines = file && needle ? readLines(file, readSource) : null;
  if (!lines) return null;
  for (let i = 0; i < lines.length; i++) {
    const col = lines[i].indexOf(needle);
    if (col !== -1 && /require|import|from/.test(lines[i])) return { line: i + 1, col: col + 1, sourceLine: lines[i] };
  }
  return null;
}

/**
 * Explains an error. Returns null when samjhao does not know it.
 * @returns {{ id: string, explain: string, fix: string[], location: object|null } | null}
 */
function explain(error, opts = {}) {
  const e = normalize(error, opts);
  if (!e) return null;
  for (const rule of rules) {
    let r;
    try {
      r = rule.match(e);
    } catch {
      r = null;
    }
    if (!r) continue;
    let location = e.file ? { file: e.file, line: e.line, col: e.col, source: e.sourceLine } : null;
    if (r.at && r.at.file) {
      const found = findNeedle(r.at.file, r.at.needle, opts.readSource);
      location = found
        ? { file: r.at.file, line: found.line, col: found.col, source: found.sourceLine }
        : { file: r.at.file, line: null, col: null, source: null };
    }
    return { id: rule.id, explain: r.explain, fix: r.fix || [], location };
  }
  // fetch() hides the real reason in error.cause.
  if (e.err.cause && e.err.cause !== e.err && !opts._cause) {
    const inner = explain(e.err.cause, { ...opts, _cause: true });
    if (inner) return inner;
  }
  return null;
}

// ───────────── Printing ─────────────

function useColor(stream) {
  if ('NO_COLOR' in process.env) return false;
  if (process.env.FORCE_COLOR && process.env.FORCE_COLOR !== '0') return true;
  return Boolean(stream && stream.isTTY);
}

function painter(on) {
  const wrap = (open, close) => (s) => (on ? `\x1b[${open}m${s}\x1b[${close}m` : s);
  return {
    bold: wrap(1, 22),
    dim: wrap(2, 22),
    red: wrap(31, 39),
    green: wrap(32, 39),
    yellow: wrap(33, 39),
    cyan: wrap(36, 39),
  };
}

/** `code` in backticks becomes cyan (backticks kept when there is no colour). */
const highlight = (text, c, on) => (on ? text.replace(/`([^`]+)`/g, (_, code) => c.cyan(code)) : text);

function sourceSnippet(location, c) {
  if (!location || !location.source || !location.line) return [];
  let text = location.source.replace(/\t/g, ' ');
  let col = location.col;
  const indent = text.length - text.trimStart().length;
  text = text.trim();
  if (col) col = Math.max(1, col - indent);
  if (text.length > 100) {
    const start = col ? Math.max(0, Math.min(col - 50, text.length - 100)) : 0;
    text = (start ? '…' : '') + text.slice(start, start + 100) + (start + 100 < text.length ? '…' : '');
    if (col) col = col - start + (start ? 1 : 0);
  }
  const num = String(location.line);
  const out = [`     ${c.dim(num + ' │')} ${text}`];
  if (col && col <= text.length + 1) out.push(`     ${' '.repeat(num.length)} ${c.dim('│')} ${' '.repeat(col - 1)}${c.red('^')}`);
  return out;
}

function renderExplanation(result, c, on) {
  const lines = [];
  lines.push(`  🧐 ${highlight(result.explain, c, on)}`);
  if (result.location && result.location.file) {
    const where = rel(result.location.file) + (result.location.line ? `:${result.location.line}` : '');
    lines.push('', `  📍 ${c.bold(where)}`, ...sourceSnippet(result.location, c));
  }
  if (result.fix.length) {
    lines.push('');
    result.fix.forEach((f, i) => lines.push(`${i === 0 ? '  🔧 ' : '     '}${highlight(f, c, on)}`));
  }
  return lines;
}

function firstLine(s) {
  return String(s).split('\n')[0];
}

/** Paths inside the project are shown from the project folder, like the 📍 line. */
function shortenPaths(text) {
  const cwd = process.cwd() + path.sep;
  return text.split('file://' + cwd).join('').split(cwd).join('');
}

/**
 * The text samjhao prints for an error. Errors it does not know are returned
 * the way Node prints them.
 */
function format(error, opts = {}) {
  const on = opts.color !== undefined ? opts.color : useColor(process.stderr);
  const c = painter(on);
  const result = explain(error, opts);
  const rejectionNote = opts.rejection
    ? c.yellow('  ⚡ Ye ek Promise ka error tha jise kisi ne pakda nahi. `await` ke saath `try/catch` lagao, ya `.catch()`.')
    : null;

  if (!result) {
    const original = error instanceof Error ? util.inspect(error, { colors: false }) : `Uncaught ${util.inspect(error)}`;
    return [original, rejectionNote && highlight(rejectionNote, c, on), ''].filter((x) => x !== null).join('\n');
  }

  const err = toErrorLike(error);
  const name = String(err.name || 'Error');
  const code = err.code && typeof err.code === 'string' && !firstLine(err.message).includes(err.code) ? ` [${err.code}]` : '';
  const lines = ['', `  💥 ${c.red(c.bold(`${name}${code}: ${shortenPaths(firstLine(err.message))}`))}`, ''];
  lines.push(...renderExplanation(result, c, on));
  if (rejectionNote) lines.push('', highlight(rejectionNote, c, on));
  if (process.env.SAMJHAO_STACK === '1' && err.stack) {
    lines.push('', c.dim(String(err.stack).split('\n').map((l) => '  ' + l).join('\n')));
  } else if (opts.footer !== false) {
    lines.push('', c.dim('  samjhao · poora stack dekhna ho toh SAMJHAO_STACK=1 lagao'));
  }
  lines.push('');
  return lines.join('\n');
}

/** A short block printed after an error that was logged, not thrown. */
function formatLogged(result, opts = {}) {
  const on = opts.color !== undefined ? opts.color : useColor(process.stderr);
  const c = painter(on);
  return ['', c.dim('  ── samjhao ──'), ...renderExplanation(result, c, on), '', ''].join('\n');
}

// ───────────── Hooks ─────────────

const KEY = Symbol.for('samjhao.installed');

function write(text) {
  try {
    fs.writeSync(2, text.endsWith('\n') ? text : text + '\n');
  } catch {
    try {
      process.stderr.write(text + '\n');
    } catch {
      /* nothing left to try */
    }
  }
}

/**
 * Explains uncaught errors and unhandled promise rejections, and errors that
 * are passed to console.error or console.log. Safe to call more than once.
 */
function install(options = {}) {
  if (globalThis[KEY]) return;
  globalThis[KEY] = true;

  const explained = new WeakSet();
  const printedKeys = new Set();

  const crash = (kind) =>
    function samjhaoCrashHandler(error) {
      const event = kind === 'rejection' ? 'unhandledRejection' : 'uncaughtException';
      const othersListen = process.listenerCount(event) > 1;
      let text;
      try {
        text = format(error, { rejection: kind === 'rejection' });
      } catch {
        text = util.inspect(error);
      }
      write(text);
      if (error && typeof error === 'object') explained.add(error);
      // Someone else handles crashes too: leave the decision to them.
      if (!othersListen) process.exit(1);
    };

  process.on('uncaughtException', crash('exception'));
  process.on('unhandledRejection', crash('rejection'));

  const patchConsole = options.console !== false && process.env.SAMJHAO_CONSOLE !== '0';
  if (!patchConsole) return;

  for (const method of ['error', 'log']) {
    const original = console[method];
    if (typeof original !== 'function') continue;
    console[method] = function samjhaoConsole(...args) {
      original.apply(this, args);
      try {
        for (const arg of args) {
          if (method === 'log' && !(arg instanceof Error)) continue;
          const err = toErrorLike(arg);
          if (!err || (typeof arg === 'object' && explained.has(arg))) continue;
          const result = explain(err);
          if (!result) continue;
          // Same explanation again (say, the same bug on every request): once is enough.
          const key = result.id + '|' + result.explain;
          if (printedKeys.has(key)) continue;
          printedKeys.add(key);
          if (typeof arg === 'object') explained.add(arg);
          write(formatLogged(result));
        }
      } catch {
        /* never break the user's logging */
      }
    };
  }
}

const list = () => rules.map((r) => ({ id: r.id, title: r.title }));

module.exports = { explain, format, install, list };
