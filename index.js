/*!
 * samjhao: Node.js errors explained in Hinglish.
 * Author: Dheeraj Singh (https://github.com/dheeraj0808)
 * https://github.com/dheeraj0808/samjhao · MIT License
 */
'use strict';

// `require("samjhao")`, `import "samjhao"` and `node -r samjhao app.js` all
// switch samjhao on. Use "samjhao/core" for the functions without the hooks.
const core = require('./core');

core.install();

module.exports = { explain: core.explain, format: core.format, install: core.install, list: core.list };
