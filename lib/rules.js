/*!
 * samjhao: Node.js errors explained in Hinglish.
 * Author: Dheeraj Singh (https://github.com/dheeraj0808)
 * https://github.com/dheeraj0808/samjhao · MIT License
 */
'use strict';

/**
 * Every error samjhao knows. Each rule gets a normalised error `e` (see
 * core.js) and returns null, or { explain, fix, at? }:
 *   explain  one or two sentences on what went wrong, in Hinglish
 *   fix      lines on what to do; `code` in backticks is highlighted
 *   at       { file, needle } to find the line when the stack has none
 * Order matters: the first rule that matches wins, so specific rules come
 * before general ones.
 */

const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');

const KNOWN_PORTS = {
  27017: 'MongoDB',
  5432: 'PostgreSQL',
  3306: 'MySQL',
  6379: 'Redis',
  5672: 'RabbitMQ',
  9200: 'Elasticsearch',
  11211: 'Memcached',
};

const START_HINTS = {
  MongoDB: 'MongoDB chalu karo: `brew services start mongodb-community` (Mac), `sudo systemctl start mongod` (Linux), ya Docker mein `docker run -d -p 27017:27017 mongo`.',
  PostgreSQL: 'PostgreSQL chalu karo: `brew services start postgresql` (Mac) ya `sudo systemctl start postgresql` (Linux).',
  MySQL: 'MySQL chalu karo: `brew services start mysql` (Mac) ya `sudo systemctl start mysql` (Linux).',
  Redis: 'Redis chalu karo: `brew services start redis` (Mac), `sudo systemctl start redis` (Linux), ya `docker run -d -p 6379:6379 redis`.',
};

const ARRAY_METHODS = new Set([
  'map', 'filter', 'forEach', 'reduce', 'find', 'findIndex', 'some', 'every',
  'includes', 'join', 'push', 'flatMap', 'sort', 'slice', 'splice', 'indexOf',
]);

const q = (s) => `"${s}"`;
const isPath = (s) => /^(\.{1,2}[\\/]|\.{1,2}$|\/|[A-Za-z]:[\\/]|file:)/.test(s);

function pkgName(spec) {
  const parts = spec.replace(/^node:/, '').split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

function toPath(p) {
  if (!p) return p;
  if (p.startsWith('file:')) {
    try {
      return fileURLToPath(p);
    } catch {
      return p;
    }
  }
  return p;
}

function rel(p) {
  if (!p) return p;
  const r = path.relative(process.cwd(), p);
  return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : p;
}

function exists(p) {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

/** Port and host of a network error, from its fields or its message. */
function addressOf(e) {
  let port = e.err && e.err.port;
  let address = e.err && e.err.address;
  if (!port) {
    const m = /(?:ECONNREFUSED|EADDRINUSE|ETIMEDOUT)[^\d[]*\[?([0-9a-f.:]*?)\]?:(\d+)\b/i.exec(e.message);
    if (m) {
      address = address || m[1];
      port = Number(m[2]);
    }
  }
  return { port: port ? Number(port) : null, address: address || null };
}

const usesEnv = (s) => /process\.env\.\w+/.exec(s || '');

function envHint(e) {
  const m = usesEnv(e.sourceLine);
  if (m) {
    return `Is line mein ${'`' + m[0] + '`'} hai. Check karo ki .env file mein wo variable hai aur \`require("dotenv").config()\` (ya \`import "dotenv/config"\`) sabse upar chalta hai.`;
  }
  return 'Agar ye value .env se aa rahi hai, toh check karo ki variable .env mein hai aur `require("dotenv").config()` sabse upar chalta hai.';
}

/**
 * The expression before `.prop` on the error's line, such as "user" in
 * "user.name". Picks the occurrence nearest the error's column.
 */
function exprBefore(e, prop) {
  const line = e.sourceLine;
  if (!line || !prop) return null;
  const esc = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(
    `([A-Za-z_$][\\w$]*(?:(?:\\?\\.|\\.)[A-Za-z_$][\\w$]*|\\(\\)|\\[\\d+\\])*)\\s*(?:\\?\\.|\\.)\\s*${esc}(?![\\w$])`,
    'g'
  );
  let best = null;
  let m;
  while ((m = re.exec(line))) {
    const dist = e.col ? Math.abs(m.index + m[0].length - e.col) : 0;
    if (!best || dist < best.dist) best = { expr: m[1].replace(/\?\./g, '.'), dist };
  }
  return best && best.expr;
}

/** "a.b.c" -> "a.b?.c" style safe access for the fix line. */
const safe = (expr, prop) => `${expr.replace(/\./g, '?.')}?.${prop}`;

const rules = [
  // ───────────── Modules and imports ─────────────
  {
    id: 'module-not-found',
    title: 'Cannot find module (require)',
    match(e) {
      if (e.code !== 'MODULE_NOT_FOUND') return null;
      const m = /Cannot find module '(.+?)'/.exec(e.message);
      if (!m) return null;
      const spec = m[1];
      const stack = (e.err && e.err.requireStack) || [];
      const from = stack[0] || (/Require stack:\n- (.+)/.exec(e.message) || [])[1];
      if (isPath(spec)) {
        if (!from) {
          return {
            explain: `Jo file tum chala rahe ho, wahi nahi mili: ${q(rel(spec))}.`,
            fix: [
              `Abhi tum is folder mein ho: ${process.cwd()}`,
              'File ka naam aur folder check karo. `ls` chala ke dekho file yahan hai ya nahi.',
            ],
          };
        }
        return {
          explain: `${q(spec)} naam ki file nahi mili.`,
          fix: [
            'Path check karo: spelling, `../` kitni baar laga hai, aur file ka extension.',
            'Path us file ke hisaab se chalta hai jismein `require` likha hai, terminal ke folder ke hisaab se nahi.',
          ],
          at: { file: from, needle: spec },
        };
      }
      const name = pkgName(spec);
      return {
        explain: `Package ${q(name)} install hi nahi hai.`,
        fix: [
          `\`npm install ${name}\``,
          'Install hai phir bhi aaye, toh spelling check karo aur dekho ki `npm install` isi project ke folder mein chalaya tha.',
        ],
        at: { file: from, needle: spec },
      };
    },
  },
  {
    id: 'esm-module-not-found',
    title: 'Cannot find package / module (import)',
    match(e) {
      if (e.code !== 'ERR_MODULE_NOT_FOUND') return null;
      const from = /imported from (\S+)/.exec(e.message);
      const file = from ? toPath(from[1]) : null;
      let m = /Cannot find package '(.+?)'/.exec(e.message);
      if (m) {
        const name = pkgName(m[1]);
        return {
          explain: `Package ${q(name)} install hi nahi hai.`,
          fix: [`\`npm install ${name}\``, 'Install hai phir bhi aaye, toh spelling check karo.'],
          at: { file, needle: m[1] },
        };
      }
      m = /Cannot find module '(.+?)'/.exec(e.message);
      if (!m) return null;
      const abs = toPath(m[1]);
      const base = path.basename(abs);
      const ext = !path.extname(abs) && ['.js', '.mjs', '.cjs', '.ts'].find((x) => exists(abs + x));
      if (ext) {
        return {
          explain: `ES modules (import) mein file ka extension likhna zaroori hai. ${q(base)} ki jagah ${q(base + ext)} likho.`,
          fix: [`\`import ... from "./${base}${ext}"\` (apne folder ke hisaab se path rakho)`],
          at: { file, needle: base },
        };
      }
      return {
        explain: `File ${q(rel(abs))} nahi mili.`,
        fix: ['Path check karo: spelling, `../` kitni baar laga hai, aur extension (`.js`).'],
        at: { file, needle: base },
      };
    },
  },
  {
    id: 'esm-dir-import',
    title: 'Directory import is not supported',
    match(e) {
      if (e.code !== 'ERR_UNSUPPORTED_DIR_IMPORT') return null;
      const m = /Directory import '(.+?)'/.exec(e.message);
      const dir = m ? path.basename(toPath(m[1])) : 'folder';
      const from = /imported from (\S+)/.exec(e.message);
      return {
        explain: `ES modules mein poora folder import nahi hota. ${q(dir)} ek folder hai.`,
        fix: [`Folder ke andar ki file ka poora path likho: \`"./${dir}/index.js"\``],
        at: { file: from ? toPath(from[1]) : null, needle: dir },
      };
    },
  },
  {
    id: 'require-esm',
    title: 'require() of an ES module',
    match(e) {
      if (e.code !== 'ERR_REQUIRE_ESM' && e.code !== 'ERR_REQUIRE_ASYNC_MODULE') return null;
      return {
        explain:
          e.code === 'ERR_REQUIRE_ASYNC_MODULE'
            ? '`require()` se ek ES module load kar rahe ho jismein top-level `await` hai. Aisa module `require` se nahi chalta.'
            : '`require()` se ek ES module (import/export waala) load kar rahe ho.',
        fix: [
          'Apni file ko ES module bana do (`import ... from`), ya CommonJS mein `const mod = await import("...")` use karo.',
          'Ya us package ka purana CommonJS version install karo, agar wo milta hai.',
        ],
      };
    },
  },
  {
    id: 'import-outside-module',
    title: 'Cannot use import statement outside a module',
    match(e) {
      if (!/Cannot use import statement outside a module/.test(e.message)) return null;
      return {
        explain: 'Tum `import` likh rahe ho, par Node is file ko CommonJS (require waali) samajh raha hai.',
        fix: [
          '`package.json` mein `"type": "module"` jodo, ya file ka naam `.mjs` kar do.',
          'Ya `import x from "y"` ki jagah `const x = require("y")` likho.',
        ],
      };
    },
  },
  {
    id: 'esm-scope',
    title: '__dirname / require is not defined in ES module scope',
    match(e) {
      const m = /^(__dirname|__filename|require|module|exports) is not defined in ES module scope/.exec(e.message);
      if (!m) return null;
      const fixes = {
        __dirname: ['`__dirname` ki jagah `import.meta.dirname` likho (Node 20.11+).'],
        __filename: ['`__filename` ki jagah `import.meta.filename` likho (Node 20.11+).'],
        require: ['`const x = require("y")` ki jagah `import x from "y"` likho.'],
        module: ['`module.exports = x` ki jagah `export default x` likho.'],
        exports: ['`exports.a = a` ki jagah `export const a = ...` likho.'],
      };
      return {
        explain: `${q(m[1])} sirf CommonJS (require waali files) mein hota hai. Ye file ES module hai.`,
        fix: [...fixes[m[1]], 'Ya file ka naam `.cjs` kar do taaki purana tareeka chale.'],
      };
    },
  },
  {
    id: 'unknown-file-extension',
    title: 'Unknown file extension ".ts"',
    match(e) {
      if (e.code !== 'ERR_UNKNOWN_FILE_EXTENSION') return null;
      const ext = (/Unknown file extension "(\.\w+)"/.exec(e.message) || [])[1] || '';
      if (ext === '.ts' || ext === '.tsx' || ext === '.mts') {
        return {
          explain: 'Node ka ye version TypeScript file seedha nahi chala sakta.',
          fix: ['`npx tsx file.ts` se chalao, ya Node 22.18 ya naya version install karo.'],
        };
      }
      return {
        explain: `Node ${q(ext)} file ko JavaScript ki tarah load nahi kar sakta.`,
        fix: ['Sirf `.js`, `.mjs`, `.cjs` aur `.json` files import karo, baaki ke liye `fs.readFileSync` use karo.'],
      };
    },
  },

  // ───────────── Express ─────────────
  {
    id: 'express-route-handler',
    title: 'Route.get() requires a callback function',
    match(e) {
      const m = /^Route\.(\w+)\(\) requires a callback function but got a \[object (\w+)\]/.exec(e.message);
      if (!m) return null;
      return {
        explain: `\`router.${m[1]}()\` ko handler function chahiye tha, par ${m[2]} mila. Matlab jo controller pass kiya wo ${m[2] === 'Undefined' ? 'undefined' : 'function nahi'} hai.`,
        fix: [
          'Controller file mein function export kiya hai? Jaise `module.exports = { login }`',
          'Import ka naam same hai? Jaise `const { login } = require("./controllers/auth")` (spelling bhi).',
        ],
      };
    },
  },
  {
    id: 'express-use-middleware',
    title: 'Router.use() requires a middleware function',
    match(e) {
      const m = /^Router\.use\(\) requires a middleware function but got a (\w+)/.exec(e.message);
      if (!m) return null;
      return {
        explain: `\`app.use()\` ko middleware ya router chahiye tha, par ${m[1]} mila.`,
        fix: [
          'Routes file ke end mein `module.exports = router` likhna bhool gaye ho shayad.',
          'Ya `module.exports = { router }` kiya hai aur import `require("./routes")` se kar rahe ho. Dono jagah same tareeka rakho.',
        ],
      };
    },
  },
  {
    id: 'express5-handler',
    title: 'argument handler must be a function (Express 5)',
    match(e) {
      if (!/^argument (handler|fn) must be a function$/.test(e.message)) return null;
      return {
        explain: 'Express ko route ya middleware ke liye function chahiye tha, par kuch aur mila (shayad undefined).',
        fix: [
          'Controller aur routes files ke export/import check karo: `module.exports = router` ya `export default router`.',
          'Import ka naam aur spelling export se match karta hai, ye dekho.',
        ],
      };
    },
  },
  {
    id: 'express5-wildcard',
    title: 'Missing parameter name (Express 5 "*" route)',
    match(e) {
      if (!/Missing parameter name at \d+/.test(e.message)) return null;
      return {
        explain: 'Express 5 mein `"*"` waale routes ab naam ke bina nahi chalte.',
        fix: [
          '`app.get("*", ...)` ki jagah `app.get("/{*splat}", ...)` likho.',
          '404 handler ke liye path ki zaroorat hi nahi: `app.use((req, res) => res.status(404).send("Not found"))`',
        ],
      };
    },
  },
  {
    id: 'headers-sent',
    title: 'Cannot set headers after they are sent',
    match(e) {
      if (e.code !== 'ERR_HTTP_HEADERS_SENT' && !/Cannot set headers after they are sent/.test(e.message)) return null;
      return {
        explain: 'Ek hi request ka jawab tum do baar bhej rahe ho (`res.send` / `res.json` do baar chala).',
        fix: [
          'Response bhejte waqt `return` lagao: `return res.status(400).json({ error })`',
          'Dekho ki `if` ke baad wala code bhi chal toh nahi raha, aur `next()` ke baad response toh nahi bhej rahe.',
        ],
      };
    },
  },

  // ───────────── Databases, auth ─────────────
  {
    id: 'mongoose-uri-undefined',
    title: 'mongoose.connect() got undefined',
    match(e) {
      if (!/The `uri` parameter to `openUri\(\)` must be a string, got "undefined"/.test(e.message)) return null;
      return {
        explain: '`mongoose.connect()` ko database ka URL mila hi nahi, wo undefined hai.',
        fix: [
          '.env mein `MONGO_URI=...` hai, ye check karo (naam bilkul same ho).',
          '`require("dotenv").config()` file mein sabse upar ho, `mongoose.connect` se pehle.',
        ],
      };
    },
  },
  {
    id: 'mongoose-buffering',
    title: 'Operation buffering timed out (Mongoose)',
    match(e) {
      const m = /Operation `(.+?)` buffering timed out/.exec(e.message);
      if (!m) return null;
      return {
        explain: `\`${m[1]}\` chalaya, par MongoDB se connection bana hi nahi tha, isliye 10 second baad haar maan li.`,
        fix: [
          'Server start karne se pehle `await mongoose.connect(process.env.MONGO_URI)` chalao aur uska error print karo.',
          'MongoDB Atlas hai toh Network Access mein apna IP allow karo.',
        ],
      };
    },
  },
  {
    id: 'mongo-duplicate-key',
    title: 'E11000 duplicate key',
    match(e) {
      if (!(e.err && e.err.code === 11000) && !/E11000 duplicate key/.test(e.message)) return null;
      const kv = e.err && e.err.keyValue;
      const field = kv ? Object.keys(kv)[0] : (/index: (\w+?)_\d/.exec(e.message) || [])[1];
      return {
        explain: field
          ? `${q(field)} ki ye value database mein pehle se hai, aur wo field unique hai.`
          : 'Jo value daal rahe ho wo database mein pehle se hai, aur wo field unique hai.',
        fix: [
          'Save karne se pehle check karo: `await User.findOne({ ' + (field || 'email') + ' })`, aur mile toh "already exists" bhejo.',
        ],
      };
    },
  },
  {
    id: 'mongoose-cast',
    title: 'Cast to ObjectId failed',
    match(e) {
      const m = /Cast to ObjectId failed for value "(.*?)"/.exec(e.message);
      if (!m) return null;
      return {
        explain: `${q(m[1])} sahi MongoDB id nahi hai (id 24 characters ki hoti hai).`,
        fix: [
          'Query se pehle check karo: `mongoose.isValidObjectId(id)`, aur galat ho toh 400 bhejo.',
          'URL mein `:id` ki jagah sahi value ja rahi hai, ye bhi dekho.',
        ],
      };
    },
  },
  {
    id: 'mongoose-validation',
    title: 'Validation failed (Mongoose)',
    match(e) {
      if (!(e.name === 'ValidationError' || /validation failed: /.test(e.message))) return null;
      const fields = [...e.message.matchAll(/Path `(\w+)` is required/g)].map((x) => x[1]);
      return {
        explain: fields.length
          ? `Required field ${fields.map(q).join(', ')} khaali hai, isliye save nahi hua.`
          : 'Data schema ke rules se match nahi karta, isliye save nahi hua.',
        fix: [
          'Request mein wo field aa raha hai, check karo: `console.log(req.body)`',
          'Agar `req.body` khaali hai toh `app.use(express.json())` routes se pehle lagao.',
        ],
      };
    },
  },
  {
    id: 'prisma-generate',
    title: 'Prisma client did not initialize',
    match(e) {
      if (!/@prisma\/client did not initialize yet/.test(e.message)) return null;
      return {
        explain: 'Prisma client abhi bana hi nahi hai.',
        fix: ['`npx prisma generate` chalao. Schema badalne ke baad har baar chalana padta hai.'],
      };
    },
  },
  {
    id: 'jwt-secret-missing',
    title: 'secretOrPrivateKey must have a value',
    match(e) {
      if (!/secretOrPrivateKey must have a value/.test(e.message)) return null;
      return {
        explain: '`jwt.sign()` ko secret key mili hi nahi, wo undefined hai.',
        fix: [
          '.env mein `JWT_SECRET=koi-lambi-random-string` jodo.',
          '`require("dotenv").config()` sabse upar ho, aur naam bilkul same ho: `process.env.JWT_SECRET`',
        ],
      };
    },
  },
  {
    id: 'jwt-malformed',
    title: 'jwt malformed / jwt must be provided',
    match(e) {
      const m = /^jwt (malformed|must be provided)$/.exec(e.message);
      if (!m) return null;
      return {
        explain:
          m[1] === 'malformed'
            ? 'Jo token verify kar rahe ho wo JWT jaisa dikhta hi nahi.'
            : 'Verify karne ke liye token mila hi nahi, wo khaali hai.',
        fix: [
          'Header se token aise nikalo: `const token = req.headers.authorization?.split(" ")[1]` ("Bearer " hata ke).',
          'Frontend se header bhej rahe ho, ye check karo: `Authorization: Bearer <token>`',
        ],
      };
    },
  },
  {
    id: 'jwt-expired',
    title: 'jwt expired',
    match(e) {
      if (!/^jwt expired$/.test(e.message)) return null;
      return {
        explain: 'Token ki expiry nikal chuki hai.',
        fix: [
          'User ko dobara login karwao, ya refresh token ka system banao.',
          'Ye error aana normal hai: isse `try/catch` mein pakdo aur 401 bhejo, server crash mat hone do.',
        ],
      };
    },
  },
  {
    id: 'jwt-invalid-signature',
    title: 'invalid signature (JWT)',
    match(e) {
      if (!(e.message === 'invalid signature' && /JsonWebTokenError|Error/.test(e.name))) return null;
      return {
        explain: 'Token kisi aur secret se bana tha, aur verify kisi aur se kar rahe ho.',
        fix: ['`jwt.sign` aur `jwt.verify` dono mein same `process.env.JWT_SECRET` use karo. Secret badla hai toh dobara login karo.'],
      };
    },
  },
  {
    id: 'bcrypt-missing-args',
    title: 'data and salt arguments required (bcrypt)',
    match(e) {
      if (!/data and (salt|hash) arguments required|^Illegal arguments: undefined/.test(e.message)) return null;
      return {
        explain: 'bcrypt ko password mila hi nahi, wo undefined hai.',
        fix: [
          '`console.log(req.body)` karke dekho password aa raha hai ya nahi.',
          'Khaali ho toh `app.use(express.json())` routes se pehle lagao. Compare mein user ka saved hash bhi check karo (`select: false` toh nahi?).',
        ],
      };
    },
  },

  // ───────────── Network and files ─────────────
  {
    id: 'port-in-use',
    title: 'EADDRINUSE: port already in use',
    match(e) {
      if (e.code !== 'EADDRINUSE') return null;
      const { port } = addressOf(e);
      const p = port || 3000;
      return {
        explain: `Port ${p} par pehle se koi aur program chal raha hai. Shayad tumhara hi purana server band nahi hua.`,
        fix: [
          `Mac/Linux: \`lsof -i :${p}\` se PID dekho, phir \`kill -9 <PID>\``,
          `Windows: \`netstat -ano | findstr :${p}\`, phir \`taskkill /PID <PID> /F\``,
          `Ya app ka port badal do, jaise ${p + 1}.`,
        ],
      };
    },
  },
  {
    id: 'connection-refused',
    title: 'ECONNREFUSED: nobody is listening',
    match(e) {
      if (e.code !== 'ECONNREFUSED') return null;
      const { port, address } = addressOf(e);
      const service = KNOWN_PORTS[port];
      const where = port ? `port ${port}` : 'us address';
      const fix = [];
      if (service && START_HINTS[service]) fix.push(START_HINTS[service]);
      else fix.push('Jis server ko call kar rahe ho, wo chalu hai? Doosre terminal mein usse start karo.');
      if (address === '::1') {
        fix.push('`localhost` IPv6 (`::1`) par chala gaya. URL mein `localhost` ki jagah `127.0.0.1` likho.');
      }
      fix.push('Port aur URL sahi hai, .env mein check karo.');
      return {
        explain: service
          ? `${service} (${where}) se connect nahi ho paya. Wahan koi sun hi nahi raha, matlab ${service} chalu nahi hai.`
          : `${where} par connect nahi ho paya. Wahan koi server chal hi nahi raha.`,
        fix,
      };
    },
  },
  {
    id: 'dns-not-found',
    title: 'ENOTFOUND: host not found',
    match(e) {
      if (e.code !== 'ENOTFOUND') return null;
      const host = (e.err && e.err.hostname) || (/ENOTFOUND (\S+)/.exec(e.message) || [])[1] || '';
      if (host === 'undefined' || host === 'null') {
        return {
          explain: 'Jis URL par request bhej rahe ho, uska host `undefined` hai. URL bana hi nahi.',
          fix: [envHint(e)],
        };
      }
      return {
        explain: `${q(host)} naam ka server mila hi nahi.`,
        fix: ['URL ki spelling check karo (http:// aur .com ke saath).', 'Internet chal raha hai, ye bhi dekho.'],
      };
    },
  },
  {
    id: 'network-timeout',
    title: 'ETIMEDOUT / ECONNRESET',
    match(e) {
      if (e.code !== 'ETIMEDOUT' && e.code !== 'ECONNRESET') return null;
      return {
        explain:
          e.code === 'ETIMEDOUT'
            ? 'Server ne time par jawab nahi diya.'
            : 'Server ne connection beech mein hi kaat diya.',
        fix: [
          'Internet aur URL check karo.',
          'Cloud database (MongoDB Atlas waghera) hai toh uski IP allow list mein apna IP jodo.',
        ],
      };
    },
  },
  {
    id: 'command-not-found',
    title: 'spawn ENOENT: command not found',
    match(e) {
      if (e.code !== 'ENOENT' || !/^spawn/.test(e.syscall || (/(spawn\S*)/.exec(e.message) || [])[1] || '')) return null;
      const cmd = (e.err && e.err.path) || (/spawn (\S+) ENOENT/.exec(e.message) || [])[1] || 'command';
      return {
        explain: `${q(cmd)} command is computer par mili hi nahi.`,
        fix: [`Check karo ki ${cmd} install hai aur terminal mein \`${cmd} --version\` chalta hai.`],
      };
    },
  },
  {
    id: 'file-not-found',
    title: 'ENOENT: no such file or directory',
    match(e) {
      if (e.code !== 'ENOENT') return null;
      const p = (e.err && e.err.path) || (/ENOENT: no such file or directory, \w+ '(.+?)'/.exec(e.message) || [])[1];
      const relative = p && !path.isAbsolute(p);
      return {
        explain: p ? `${q(p)} naam ki file ya folder nahi mila.` : 'Jo file ya folder dhoondh rahe ho, wo nahi mila.',
        fix: relative
          ? [
              `Ye path terminal ke folder se dhoondha gaya: ${process.cwd()}`,
              'File ke hisaab se path chahiye toh `path.join(__dirname, "' + p + '")` likho (ES modules mein `import.meta.dirname`).',
            ]
          : ['Path aur spelling check karo, aur dekho file sach mein wahan hai.'],
      };
    },
  },
  {
    id: 'permission-denied',
    title: 'EACCES: permission denied',
    match(e) {
      if (e.code !== 'EACCES' && e.code !== 'EPERM') return null;
      const { port } = addressOf(e);
      if (e.syscall === 'listen' || /listen/.test(e.message)) {
        return {
          explain: `Port ${port || ''} kholne ki permission nahi hai. 1024 se chhote port ke liye admin chahiye.`.replace('  ', ' '),
          fix: ['Development mein 3000 ya 8080 jaisa port use karo.'],
        };
      }
      return {
        explain: 'Is file ya folder ko padhne ya likhne ki permission nahi hai.',
        fix: ['File ki permission dekho (`ls -l`), ya aisa folder use karo jo tumhara ho. `sudo` se project mat chalao.'],
      };
    },
  },
  {
    id: 'already-exists',
    title: 'EEXIST: file already exists',
    match(e) {
      if (e.code !== 'EEXIST') return null;
      return {
        explain: 'Jo file ya folder bana rahe ho, wo pehle se hai.',
        fix: ['Folder ke liye `fs.mkdirSync(dir, { recursive: true })` likho, ye pehle se hone par error nahi deta.'],
      };
    },
  },
  {
    id: 'is-directory',
    title: 'EISDIR: is a directory',
    match(e) {
      if (e.code !== 'EISDIR') return null;
      return {
        explain: 'Tum ek folder ko file ki tarah padh ya likh rahe ho.',
        fix: ['Path mein file ka naam bhi jodo, jaise `path.join(dir, "data.json")`.'],
      };
    },
  },
  {
    id: 'invalid-url',
    title: 'Invalid URL',
    match(e) {
      if (e.code !== 'ERR_INVALID_URL' && !(e.name === 'TypeError' && e.message === 'Invalid URL')) return null;
      const input = e.err && e.err.input;
      if (input === undefined || input === 'undefined' || input === '') {
        return { explain: 'URL khaali ya undefined hai.', fix: [envHint(e)] };
      }
      return {
        explain: `${q(input)} poora URL nahi hai.`,
        fix: ['URL mein `http://` ya `https://` hona chahiye, jaise `"http://localhost:3000/api"`'],
      };
    },
  },
  {
    id: 'invalid-arg-undefined',
    title: 'The "x" argument must be of type string. Received undefined',
    match(e) {
      if (e.code !== 'ERR_INVALID_ARG_TYPE') return null;
      const m = /The "(.+?)" (?:argument|property) must be .*?Received (.+)$/s.exec(e.message);
      if (!m) return null;
      const got = m[2].trim();
      if (/^(undefined|null)$/.test(got)) {
        return {
          explain: `Function ko ${q(m[1])} ki jagah ${got} mila. Value aayi hi nahi.`,
          fix: [`Jo variable pass kar rahe ho usse print karke dekho.`, envHint(e)],
        };
      }
      return {
        explain: `Function ko ${q(m[1])} galat type ka mila: ${got}.`,
        fix: ['Value ko print karke dekho, aur sahi type (jaise string) mein badlo.'],
      };
    },
  },
  {
    id: 'fetch-failed',
    title: 'fetch failed',
    match(e) {
      if (!(e.message === 'fetch failed' && e.name === 'TypeError')) return null;
      return {
        explain: '`fetch()` server tak pahunch hi nahi paya. Asli wajah neeche ("cause") mein hai.',
        fix: ['URL sahi hai aur wo server chalu hai, ye check karo.'],
      };
    },
  },

  // ───────────── TypeError ─────────────
  {
    id: 'read-undefined',
    title: "Cannot read properties of undefined (reading 'x')",
    match(e) {
      let value;
      let prop;
      let m = /^Cannot read propert(?:ies|y) of (undefined|null) \(reading '(.+)'\)$/.exec(e.message);
      if (m) [, value, prop] = m;
      else if ((m = /^Cannot read property '(.+)' of (undefined|null)$/.exec(e.message))) [, prop, value] = m;
      else return null;
      const expr = exprBefore(e, prop);
      if (expr === 'req.body' || (expr && /\.body$/.test(expr))) {
        return {
          explain: `${q(expr)} ${value} hai, isliye usme se ${q(prop)} nahi padh sakte. Express body ko tabhi padhta hai jab middleware laga ho.`,
          fix: ['`app.use(express.json())` routes se pehle lagao.', 'Form data hai toh `app.use(express.urlencoded({ extended: true }))` bhi.'],
        };
      }
      if (!expr) {
        return {
          explain: `Tum kisi ${value} cheez ki ${q(prop)} property padh rahe ho.`,
          fix: [`Jis variable se \`.${prop}\` padh rahe ho, usse print karke dekho. Optional chaining lagao: \`x?.${prop}\``],
        };
      }
      const fix = [`Pehle check karo: \`${safe(expr, prop)}\`  ya  \`if (${expr}) { ... }\``];
      if (ARRAY_METHODS.has(prop) || prop === 'length') {
        fix.push(`Data abhi aaya nahi (API/DB se) toh default do: \`(${expr} ?? []).${prop}${prop === 'length' ? '' : '(...)'}\``);
      }
      fix.push(`Ye bhi dekho ki ${q(expr)} kahan se aa raha hai: API ka response, function ka return, ya spelling.`);
      return {
        explain: `Tum ${q(expr + '.' + prop)} padh rahe ho, par ${q(expr)} abhi ${value} hai.`,
        fix,
      };
    },
  },
  {
    id: 'set-undefined',
    title: "Cannot set properties of undefined (setting 'x')",
    match(e) {
      const m = /^Cannot set propert(?:ies|y) of (undefined|null) \(setting '(.+)'\)$/.exec(e.message);
      if (!m) return null;
      const [, value, prop] = m;
      const expr = exprBefore(e, prop);
      return {
        explain: expr
          ? `Tum ${q(expr + '.' + prop)} mein value daal rahe ho, par ${q(expr)} khud ${value} hai.`
          : `Tum kisi ${value} cheez mein ${q(prop)} daal rahe ho.`,
        fix: [`Pehle object banao: \`${expr || 'obj'} = ${expr || 'obj'} || {}\`, phir \`.${prop}\` set karo.`],
      };
    },
  },
  {
    id: 'destructure-undefined',
    title: "Cannot destructure property 'x' of 'y'",
    match(e) {
      const m = /^Cannot destructure property '(.+?)' of '(.+?)' as it is (undefined|null)\.?$/.exec(e.message);
      if (!m) return null;
      const [, prop, src, value] = m;
      if (/(^|\.)body$/.test(src)) {
        return {
          explain: `${q(src)} ${value} hai, isliye usme se ${q(prop)} nahi nikal sakte. Express body ko tabhi padhta hai jab middleware laga ho.`,
          fix: ['`app.use(express.json())` routes se pehle lagao.', 'Form data hai toh `app.use(express.urlencoded({ extended: true }))` bhi.'],
        };
      }
      if (src === 'undefined' || src === 'null') {
        return {
          explain: `Tum kisi ${value} value se ${q(prop)} nikal rahe ho. Aksar iska matlab hai function ko argument diya hi nahi.`,
          fix: [`Default do: \`function f({ ${prop} } = {}) { ... }\` ya \`const { ${prop} } = data || {}\``],
        };
      }
      return {
        explain: `Tum ${q(src)} se ${q(prop)} nikal rahe ho, par ${q(src)} khud ${value} hai.`,
        fix: [`Default do: \`const { ${prop} } = ${src} || {}\``, `Ye bhi dekho ki ${q(src)} kahan se aa raha hai.`],
      };
    },
  },
  {
    id: 'array-method-not-function',
    title: 'x.map is not a function',
    match(e) {
      const m = /^(.+)\.(\w+) is not a function/.exec(e.message);
      if (!m || !ARRAY_METHODS.has(m[2])) return null;
      const [, expr, method] = m;
      return {
        explain: `\`.${method}()\` sirf array par chalta hai. ${q(expr)} array nahi hai (shayad object, string ya number hai).`,
        fix: [
          `Dekho asal mein kya hai: \`console.log(typeof ${expr}, ${expr})\``,
          `API response ho toh array andar ho sakta hai, jaise \`${expr}.data\`. Object ho toh \`Object.values(${expr}).${method}(...)\``,
        ],
      };
    },
  },
  {
    id: 'then-not-function',
    title: 'x.then is not a function',
    match(e) {
      const m = /^(.+)\.then is not a function/.exec(e.message);
      if (!m) return null;
      return {
        explain: `${q(m[1])} Promise nahi hai, isliye uspar \`.then()\` nahi chalta.`,
        fix: ['Jo function call kiya wo `async` hai ya Promise return karta hai, ye check karo. Normal value ho toh seedha use karo.'],
      };
    },
  },
  {
    id: 'not-a-function',
    title: 'x is not a function',
    match(e) {
      const m = /^(.+?) is not a function(?: or its return value is not iterable)?$/.exec(e.message);
      if (!m) return null;
      const name = m[1];
      return {
        explain: `${q(name)} function nahi hai, phir bhi tum use \`()\` lagakar call kar rahe ho.`,
        fix: [
          'Spelling check karo.',
          'Import/export match karo: `module.exports = fn` ho toh `const fn = require(...)`, aur `module.exports = { fn }` ho toh `const { fn } = require(...)`.',
        ],
      };
    },
  },
  {
    id: 'not-iterable',
    title: 'x is not iterable',
    match(e) {
      const m = /^(.+?) is not iterable/.exec(e.message);
      if (!m) return null;
      return {
        explain: `${q(m[1])} par loop ya spread (\`...\`) nahi chal sakta, kyunki wo array nahi hai.`,
        fix: [
          '`for...of` aur `[...x]` sirf array, string, Map aur Set par chalte hain.',
          'Object par loop chahiye toh `Object.entries(obj)` use karo. Undefined ho sakta hai toh `(x ?? [])`.',
        ],
      };
    },
  },
  {
    id: 'const-assign',
    title: 'Assignment to constant variable',
    match(e) {
      if (!/^Assignment to constant variable\.?$/.test(e.message)) return null;
      const v = e.sourceLine && /([A-Za-z_$][\w$]*)\s*(?:[+\-*/%]?=|\+\+|--)(?!=)/.exec(e.sourceLine.trim());
      return {
        explain: v
          ? `${q(v[1])} \`const\` se bana hai, aur const ki value dobara nahi badal sakte.`
          : '`const` se bane variable ki value dobara badal rahe ho.',
        fix: [`Jahan variable banaya hai wahan \`const\` ki jagah \`let\` likho.`],
      };
    },
  },
  {
    id: 'not-a-constructor',
    title: 'x is not a constructor',
    match(e) {
      const m = /^(.+?) is not a constructor$/.exec(e.message);
      if (!m) return null;
      return {
        explain: `\`new ${m[1]}()\` likha, par ${q(m[1])} class nahi hai.`,
        fix: ['Import check karo: default export hai toh `import X from`, named hai toh `import { X } from` (CommonJS mein `require(...).X`).'],
      };
    },
  },
  {
    id: 'class-without-new',
    title: "Class constructor X cannot be invoked without 'new'",
    match(e) {
      const m = /^Class constructor (\S+) cannot be invoked without 'new'$/.exec(e.message);
      if (!m) return null;
      return {
        explain: `${q(m[1])} ek class hai. Class ko seedha call nahi karte.`,
        fix: [`\`${m[1]}()\` ki jagah \`new ${m[1]}()\` likho.`],
      };
    },
  },
  {
    id: 'circular-json',
    title: 'Converting circular structure to JSON',
    match(e) {
      if (!/^Converting circular structure to JSON/.test(e.message)) return null;
      return {
        explain: 'Tum aisa object JSON bana rahe ho jo khud ko hi refer karta hai, isliye JSON kabhi khatam nahi hota.',
        fix: [
          'Poora object mat bhejo, sirf zaroori fields bhejo.',
          'axios ka response ho toh `res.json(response.data)` bhejo, poora `response` nahi. `req` ya `res` ko bhi JSON mat banao.',
        ],
      };
    },
  },
  {
    id: 'bigint-json',
    title: 'Do not know how to serialize a BigInt',
    match(e) {
      if (!/Do not know how to serialize a BigInt/.test(e.message)) return null;
      return {
        explain: '`JSON.stringify` BigInt (jaise `10n`) ko JSON mein nahi badal sakta.',
        fix: ['BigInt ko string bana do: `JSON.stringify(data, (k, v) => typeof v === "bigint" ? v.toString() : v)`'],
      };
    },
  },
  {
    id: 'bigint-mix',
    title: 'Cannot mix BigInt and other types',
    match(e) {
      if (!/^Cannot mix BigInt and other types/.test(e.message)) return null;
      return {
        explain: 'BigInt (jaise `10n`) aur normal number ko aapas mein jod ya ghata nahi sakte.',
        fix: ['Dono ko ek jaisa banao: `Number(big) + 1` ya `big + 1n`.'],
      };
    },
  },
  {
    id: 'null-to-object',
    title: 'Cannot convert undefined or null to object',
    match(e) {
      if (!/^Cannot convert undefined or null to object$/.test(e.message)) return null;
      return {
        explain: '`Object.keys`, `Object.values`, `Object.entries` ya `Object.assign` ko undefined ya null mila.',
        fix: ['Default do: `Object.keys(obj || {})`'],
      };
    },
  },
  {
    id: 'reduce-empty',
    title: 'Reduce of empty array with no initial value',
    match(e) {
      if (!/^Reduce of empty array with no initial value$/.test(e.message)) return null;
      return {
        explain: 'Khaali array par `.reduce()` chalaya, aur shuruaati value nahi di.',
        fix: ['Shuruaati value do: `arr.reduce((sum, x) => sum + x, 0)`'],
      };
    },
  },

  // ───────────── ReferenceError ─────────────
  {
    id: 'browser-global',
    title: 'window / document is not defined',
    match(e) {
      const m = /^(window|document|localStorage|sessionStorage|navigator|alert|location) is not defined$/.exec(e.message);
      if (!m) return null;
      return {
        explain: `${q(m[1])} browser mein hota hai. Ye code server (Node) par chal raha hai, wahan ${m[1]} nahi hota.`,
        fix: [
          'Next.js/React mein ye code `useEffect` ke andar rakho, ya `if (typeof window !== "undefined")` laga ke chalao.',
        ],
      };
    },
  },
  {
    id: 'before-init',
    title: "Cannot access 'x' before initialization",
    match(e) {
      const m = /^Cannot access '(.+?)' before initialization$/.exec(e.message);
      if (!m) return null;
      return {
        explain: `${q(m[1])} ko banne se pehle use kar rahe ho (let/const line neeche hai, use upar).`,
        fix: [`\`let\`/\`const ${m[1]}\` waali line ko use karne se upar le jao. Do files ek doosre ko import karti hain toh woh bhi check karo.`],
      };
    },
  },
  {
    id: 'not-defined',
    title: 'x is not defined',
    match(e) {
      const m = /^(\S+) is not defined$/.exec(e.message);
      if (!m) return null;
      return {
        explain: `${q(m[1])} naam ka variable ya function kahin bana hi nahi (ya is jagah se dikhta nahi).`,
        fix: [
          'Spelling check karo (capital/small letters bhi).',
          'Kisi doosri file ya package se aata hai toh upar `import`/`require` likhna bhool gaye.',
          '`if` ya function ke andar bana hai toh bahar se use nahi hoga.',
        ],
      };
    },
  },

  // ───────────── SyntaxError ─────────────
  {
    id: 'json-html',
    title: 'Unexpected token \'<\' ... is not valid JSON',
    match(e) {
      if (e.name !== 'SyntaxError' || !/JSON/.test(e.message)) return null;
      if (!/Unexpected token '?<'?/.test(e.message)) return null;
      return {
        explain: 'JSON aana tha, par HTML aaya (`<!DOCTYPE html>`). Aksar ye 404 page ya server ka error page hota hai.',
        fix: [
          'API ka URL check karo, aur browser mein khol ke dekho kya aata hai.',
          '`res.json()` se pehle `res.ok` check karo: `if (!res.ok) throw new Error(res.status)`',
        ],
      };
    },
  },
  {
    id: 'json-empty',
    title: 'Unexpected end of JSON input',
    match(e) {
      if (!/^Unexpected end of JSON input$/.test(e.message)) return null;
      return {
        explain: '`JSON.parse` (ya `res.json()`) ko khaali text mila.',
        fix: ['Parse karne se pehle check karo ki text khaali toh nahi. API ne body bheji hai ya nahi (204?), ye dekho.'],
      };
    },
  },
  {
    id: 'json-invalid',
    title: 'is not valid JSON',
    match(e) {
      if (e.name !== 'SyntaxError') return null;
      if (!/is not valid JSON|in JSON at position|JSON\.parse|Bad control character|double-quoted property name/.test(e.message)) return null;
      const quotes = /double-quoted property name/.test(e.message);
      return {
        explain: quotes
          ? 'JSON galat likha hai: keys double quotes (`"name"`) mein honi chahiye, aur aakhri item ke baad comma nahi lagta.'
          : 'Jo text `JSON.parse` kar rahe ho, wo JSON hai hi nahi.',
        fix: ['Parse karne se pehle text print karke dekho: `console.log(text)`', 'Object pehle se hai toh `JSON.parse` ki zaroorat hi nahi.'],
      };
    },
  },
  {
    id: 'await-not-async',
    title: 'await is only valid in async functions',
    match(e) {
      if (!/^await is only valid in async functions/.test(e.message)) return null;
      return {
        explain: '`await` sirf `async` function ke andar chalta hai.',
        fix: ['Function ke aage `async` lagao: `async function load() { ... }` ya `async () => { ... }`'],
      };
    },
  },
  {
    id: 'already-declared',
    title: "Identifier 'x' has already been declared",
    match(e) {
      const m = /^Identifier '(.+?)' has already been declared$/.exec(e.message);
      if (!m) return null;
      return {
        explain: `${q(m[1])} naam se variable do baar banaya hai.`,
        fix: [`Doosri baar \`let\`/\`const\` hata do (\`${m[1]} = ...\`), ya naya naam rakho.`],
      };
    },
  },
  {
    id: 'unexpected-end',
    title: 'Unexpected end of input',
    match(e) {
      if (!/^Unexpected end of input$/.test(e.message)) return null;
      return {
        explain: 'File khatam ho gayi par code poora nahi hua. Koi `}`, `)` ya `]` band karna bhool gaye.',
        fix: ['Har `{` ka `}` dhoondo. Editor mein Format Document (Prettier) chalao, galti saaf dikh jayegi.'],
      };
    },
  },
  {
    id: 'missing-paren',
    title: 'missing ) after argument list',
    match(e) {
      if (!/^missing \) after argument list$/.test(e.message)) return null;
      return {
        explain: 'Function call mein `)` chhoot gaya, ya string ke quotes theek se band nahi hue.',
        fix: ['Dikhayi gayi line par brackets aur quotes gino. Do strings ke beech `+` ya comma bhi chhoot sakta hai.'],
      };
    },
  },
  {
    id: 'syntax-typo',
    title: 'Unexpected token / identifier',
    match(e) {
      if (e.name !== 'SyntaxError') return null;
      const m = /^(Unexpected token(?: '(.+?)')?|Unexpected identifier(?: '(.+?)')?|Invalid or unexpected token|Unexpected string|Unexpected number)/.exec(e.message);
      if (!m) return null;
      const tok = m[2] || m[3];
      return {
        explain: tok
          ? `Code likhne mein typo hai: is jagah ${q(tok)} nahi aana chahiye tha.`
          : 'Code likhne mein typo hai: koi bracket, comma ya quote galat jagah hai.',
        fix: ['Dikhayi gayi line aur uske theek upar waali line dekho: chhoota hua `,` `)` `}` ya quote.'],
      };
    },
  },

  // ───────────── RangeError ─────────────
  {
    id: 'call-stack',
    title: 'Maximum call stack size exceeded',
    match(e) {
      if (!/^Maximum call stack size exceeded$/.test(e.message)) return null;
      const fn = e.fnName && e.fnName !== 'Object.<anonymous>' ? e.fnName : null;
      return {
        explain: fn
          ? `Function ${q(fn)} khud ko baar baar bula raha hai aur kabhi rukta nahi.`
          : 'Koi function khud ko (ya do functions ek doosre ko) baar baar bula rahe hain aur kabhi rukte nahi.',
        fix: [
          'Recursion mein rukne ki shart (base case) lagao.',
          'Setter mein `this.name = v` likha hai toh wo khud ko bulata hai: `this._name = v` likho.',
        ],
      };
    },
  },
  {
    id: 'invalid-date',
    title: 'Invalid time value',
    match(e) {
      if (!/^Invalid time value$/.test(e.message)) return null;
      return {
        explain: 'Date galat hai (Invalid Date), isliye usse string mein nahi badal sakte.',
        fix: [
          'Pehle check karo: `if (isNaN(date.getTime())) { ... }`',
          '`new Date(...)` ko sahi format do, jaise `"2026-12-23"`. `"23/12/2026"` jaisa format nahi chalta.',
        ],
      };
    },
  },
  {
    id: 'invalid-array-length',
    title: 'Invalid array length',
    match(e) {
      if (!/^Invalid array length$/.test(e.message)) return null;
      return {
        explain: 'Array ki length negative, decimal ya bahut badi di gayi hai.',
        fix: ['`new Array(n)` ya `arr.length = n` mein `n` print karke dekho. Wo 0 ya usse bada poora number ho.'],
      };
    },
  },
  {
    id: 'invalid-count',
    title: 'Invalid count value',
    match(e) {
      if (!/^Invalid count value/.test(e.message)) return null;
      return {
        explain: '`.repeat()` ko negative ya Infinity number mila.',
        fix: ['`Math.max(0, n)` laga ke pass karo.'],
      };
    },
  },
];

module.exports = { rules, rel, toPath };
