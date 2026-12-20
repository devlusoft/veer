---
"@devlusoft/veer": patch
---

A `Request` passed to `$fetch`, `$fetch.raw` or an instance from `$fetch.create` keeps its headers. Before, during SSR to the app's own origin, `$fetch` sent only the forwarded `cookie` and `authorization`, so `$fetch(new Request(url, { headers: { 'x-trace': 't1' } }))` went out without `x-trace`.

With a `Request` as input, the headers sent are those of the `Request`, with `options.headers` on top, plus `cookie` and `authorization` forwarded only when the `Request` does not carry them and it goes to the app's own origin. `options.headers` is now merged over the headers of the `Request` instead of replacing them, on the client as well.
