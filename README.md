# samjhao

Node.js errors explained in Hinglish, with the line that broke and how to fix it.

By [Dheeraj Singh](https://github.com/dheeraj0808).

```bash
npx samjhao node app.js
```

Instead of a wall of stack trace, you get this:

```
  💥 TypeError: Cannot read properties of undefined (reading 'name')

  🧐 Tum "user.name" padh rahe ho, par "user" abhi undefined hai.

  📍 profile.js:2
     2 │ console.log(user.name);
       │                  ^

  🔧 Pehle check karo: user?.name  ya  if (user) { ... }
     Ye bhi dekho ki "user" kahan se aa raha hai: API ka response, function ka return, ya spelling.
```

Try it without any code: `npx samjhao --demo`

Zero dependencies. Works offline. No AI and no API key: every explanation is written by hand.

## Use it

**Run anything through it.** Nothing to install, nothing to change in your code:

```bash
npx samjhao node app.js
npx samjhao app.js          # same thing, shorter
npx samjhao npm run dev     # npm scripts, nodemon, anything that starts node
```

**Or add it to your project:**

```bash
npm install --save-dev samjhao
```

```js
import "samjhao"; // or require("samjhao"), as the first line of your entry file
```

```json
"scripts": { "dev": "samjhao node server.js" }
```

You can also load it without touching the code: `node -r samjhao app.js`.

**Or install it once for every project:** `npm install -g samjhao`, then `samjhao node app.js`.

## What it explains

More than 60 of the errors people hit most, including:

| Where | Errors |
|---|---|
| JavaScript | `Cannot read properties of undefined`, `x is not a function`, `x.map is not a function`, `is not iterable`, `Cannot destructure property`, `Assignment to constant variable`, `x is not defined`, `Maximum call stack size exceeded`, `Invalid time value` |
| JSON | `Unexpected token '<'` (HTML instead of JSON), `Unexpected end of JSON input`, trailing commas, circular objects, BigInt |
| Modules | `Cannot find module`, missing `.js` in ES module imports, `require is not defined in ES module scope`, `__dirname is not defined`, `Cannot use import statement outside a module` |
| Node | `EADDRINUSE` (port in use, with the command to free it), `ECONNREFUSED` (knows MongoDB, PostgreSQL, MySQL and Redis ports), `ENOENT`, `ENOTFOUND`, `Invalid URL` |
| Express | `req.body` undefined (missing `express.json()`), `Cannot set headers after they are sent`, `Route.get() requires a callback function`, `Router.use() requires a middleware function`, the Express 5 `"*"` route error |
| Mongoose, JWT, bcrypt, Prisma | `buffering timed out`, `E11000 duplicate key`, `Cast to ObjectId failed`, validation errors, `secretOrPrivateKey must have a value`, `jwt malformed`, `jwt expired`, `data and salt arguments required`, `prisma generate` |

See the full list with `npx samjhao --list`.

An error samjhao does not know is printed exactly as Node prints it. It never guesses.

## How it behaves

- **Crashes and unhandled promise rejections** get the full explanation, then the process exits with code 1, the same as Node.
- **Errors you log** with `console.error(err)` or `console.log(err)`, and the stack traces Express prints for errors in routes, keep their normal output, with a short explanation added below. The same explanation is shown only once.
- **Your own `process.on("uncaughtException")` handler** still runs and decides whether to exit.
- Exit codes and signals pass through when you use `samjhao <command>`.

| Setting | What it does |
|---|---|
| `SAMJHAO_STACK=1` | Also print the full stack trace |
| `SAMJHAO_CONSOLE=0` | Leave `console.error` and `console.log` alone |
| `NO_COLOR=1` | No colours |

## Use the explanations in your code

`samjhao/core` has the same functions without switching anything on, for an Express error handler, a logger or a teaching tool:

```js
import { explain, format } from "samjhao/core";

app.use((err, req, res, next) => {
  console.error(format(err)); // the same text samjhao prints
  res.status(500).json({ error: "Something went wrong" });
});

explain(err);
// {
//   id: "read-undefined",
//   explain: 'Tum "user.name" padh rahe ho, par "user" abhi undefined hai.',
//   fix: ["Pehle check karo: `user?.name`  ya  `if (user) { ... }`", ...],
//   location: { file: "/app/profile.js", line: 2, col: 18, source: "console.log(user.name);" }
// }
// or null when samjhao does not know the error
```

| Function | Returns |
|---|---|
| `explain(error)` | `{ id, explain, fix, location }`, or `null` |
| `format(error, { color? })` | The text samjhao prints. Unknown errors come back as Node prints them |
| `install({ console? })` | Switches on the hooks. `import "samjhao"` calls it for you |
| `list()` | Every error samjhao knows, as `{ id, title }` |

TypeScript types are included.

## Add an error

Every explanation is a small rule in [`lib/rules.js`](lib/rules.js). If an error confused you, it has confused thousands of others: open an issue with the message, or send a pull request with a rule and a test.

Rules of the house: simple Hinglish in Roman script, friendly and clear like a senior explaining to a junior, no slang or insults, and never a guess. If an explanation might be wrong, it is better not to show it.

## Requirements

Node.js 18 or newer.

## License

MIT. Made by [Dheeraj Singh](https://github.com/dheeraj0808).
