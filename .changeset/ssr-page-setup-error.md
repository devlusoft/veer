---
"@devlusoft/veer": patch
---

An error thrown synchronously in a page's `setup` during SSR (`showError`, `createError` or a plain `throw`) now produces the error page. `VeerRoot` records the error it captures as the request's error, and when the server handler finds that error before it starts responding, it drops the page render and responds with the error's `statusCode` (500 when it has none) and the HTML of `app/error.vue`, with the error in the SSR payload so the client hydrates it. Before, the server responded 200 with the page and the client switched to `app/error.vue` after mounting. Errors thrown after an `await` in an async `setup` are not covered yet.
