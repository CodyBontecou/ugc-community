// What `react-dom/server` resolves to in the app Worker bundle (the "alias" in wrangler.jsonc).
// Our Worker code only calls renderToStaticMarkup. React's workerd entry (server.edge.js) also requires its
// streaming renderer, ~287 KB that esbuild can't drop from CommonJS, and the bundle has a 2 MiB limit
// (scripts/build-lazy-next-worker.mjs). This picks the build the same way react-dom does: development under
// `wrangler dev`, production in a deploy. Relative paths, because react-dom's exports map hides cjs/.
"use strict";
if (process.env.NODE_ENV === "production") {
  module.exports = require("../../node_modules/react-dom/cjs/react-dom-server-legacy.browser.production.js");
} else {
  module.exports = require("../../node_modules/react-dom/cjs/react-dom-server-legacy.browser.development.js");
}
