#!/usr/bin/env node
/*!
 * samjhao: Node.js errors explained in Hinglish.
 * Author: Dheeraj Singh (https://github.com/dheeraj0808)
 * https://github.com/dheeraj0808/samjhao · MIT License
 */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const vm = require('vm');
const { format, list } = require('../core');
const { version } = require('../package.json');

const args = process.argv.slice(2);

// `samjhao --demo | head` closes the pipe early: that is fine, not a crash.
process.stdout.on('error', (err) => {
  if (err.code === 'EPIPE') process.exit(0);
  throw err;
});

const stdoutColor =
  'NO_COLOR' in process.env ? false : process.env.FORCE_COLOR && process.env.FORCE_COLOR !== '0' ? true : Boolean(process.stdout.isTTY);
const out = (s = '') => process.stdout.write(s + '\n');

const HELP = `
  samjhao ${version}: Node.js errors, Hinglish mein samjhaaye hue

  Use:
    samjhao node app.js      app chalao, error aaye toh samjhao
    samjhao app.js           wahi, chhota tareeka
    samjhao npm run dev      koi bhi command (nodemon, npm scripts...)
    samjhao --demo           4 common errors ka demo dekho
    samjhao --list           saare errors ki list jo samjhao jaanta hai

  Code mein:
    import "samjhao";        (ya require("samjhao")) entry file mein sabse upar
    node -r samjhao app.js   bina code badle

  Settings:
    SAMJHAO_STACK=1          explanation ke saath poora stack bhi
    SAMJHAO_CONSOLE=0        console.error/log waale errors mat samjhao
    NO_COLOR=1               bina colour

  Made by Dheeraj Singh · https://github.com/dheeraj0808
`;

function demo() {
  // Each example really runs (with stand-ins for users, req and the API
  // response), so the message, line and column are the ones Node gives.
  const cwd = process.cwd();
  const examples = [
    {
      file: path.join(cwd, 'profile.js'),
      code: 'const user = users.find((u) => u.id === id);\nconsole.log(user.name);',
      context: { users: [], id: 7, console },
    },
    {
      file: path.join(cwd, 'routes', 'auth.js'),
      code: 'router.post("/login", (req, res) => {\n  const { email, password } = req.body;\n});',
      context: { router: { post: (p, handler) => handler({ body: undefined }, {}) } },
    },
    {
      file: path.join(cwd, 'api.js'),
      code: 'const text = getResponse(url);\nconst data = JSON.parse(text);',
      context: { url: '/api/user', getResponse: () => '<!DOCTYPE html><html><body>Not Found</body></html>' },
    },
  ];
  const sources = Object.fromEntries(examples.map((x) => [x.file, x.code]));
  const errors = examples.map(({ file, code, context }) => {
    try {
      vm.runInNewContext(code, context, { filename: file });
    } catch (err) {
      return err;
    }
    return null;
  });

  // A port clash needs two servers, so this one is built by hand.
  const server = path.join(cwd, 'server.js');
  sources[server] =
    'const app = express();\n\napp.use(express.json());\napp.use("/api", router);\n\napp.listen(3000, () => console.log("Server chalu"));';
  const port = Object.assign(new Error('listen EADDRINUSE: address already in use :::3000'), {
    code: 'EADDRINUSE',
    syscall: 'listen',
    port: 3000,
  });
  port.stack = `Error: ${port.message}\n    at Object.<anonymous> (${server}:6:5)`;
  errors.push(port);
  const readSource = (file) => sources[file];

  out('\n  samjhao --demo: ye 4 errors lagbhag har Node developer ko milte hain.');
  for (const err of errors) process.stdout.write(format(err, { readSource, footer: false, color: stdoutColor }));
  out('\n  Apne project par chalao:  npx samjhao node app.js\n');
}

function showList() {
  const items = list();
  out(`\n  samjhao ${items.length} tarah ke errors samjhata hai:\n`);
  for (const { id, title } of items) out(`  • ${title}  (${id})`);
  out('\n  Koi error chhoot gaya? Issue ya PR bhejo: https://github.com/dheeraj0808/samjhao');
  out('  Made by Dheeraj Singh · https://github.com/dheeraj0808\n');
}

function run(command, commandArgs) {
  // The child loads samjhao before its own code, and passes it on to any
  // node process it starts (npm scripts, nodemon...).
  const preload = path.join(__dirname, '..', 'index.js').replace(/\\/g, '/');
  const nodeOptions = [process.env.NODE_OPTIONS, `--require "${preload}"`].filter(Boolean).join(' ');
  const child = spawn(command, commandArgs, {
    stdio: 'inherit',
    env: { ...process.env, NODE_OPTIONS: nodeOptions },
    shell: process.platform === 'win32',
  });

  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {});

  child.on('error', (err) => {
    process.stderr.write(format(err));
    process.exit(127);
  });
  child.on('exit', (code, signal) => {
    if (signal) {
      process.removeAllListeners(signal);
      process.kill(process.pid, signal);
    }
    else process.exit(code ?? 1);
  });
}

const first = args[0];
if (!first || first === '-h' || first === '--help') {
  out(HELP);
} else if (first === '-v' || first === '--version') {
  out(version);
} else if (first === '--demo') {
  demo();
} else if (first === '--list') {
  showList();
} else if (/\.(c|m)?(j|t)s$/.test(first) && !first.includes(' ')) {
  run(process.execPath, args);
} else {
  run(first, args.slice(1));
}
