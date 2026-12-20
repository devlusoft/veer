---
"@devlusoft/veer": patch
---

`$fetch.raw`, `$fetch.native` and `$fetch.create` now exist at runtime. Before, `$fetch` was typed as ofetch's `$Fetch` but was only the function, so `$fetch.raw(...)` compiled and then threw `TypeError: $fetch.raw is not a function`.

`$fetch.raw` applies the same base URL and SSR forwarding of `cookie` and `authorization` as `$fetch`, and rejects with `FetchError` on an HTTP error. `$fetch.native` is the native `fetch`, without defaults. `$fetch.create(defaults)` returns a `$Fetch` whose defaults sit on top of Veer's: its `baseURL` and headers win. Instances from `create` also carry `raw`, `native` and `create`.

`$fetch` no longer forwards `cookie` and `authorization` when a `baseURL` points to another host and the URL is absolute. ofetch prepends the `baseURL` to an absolute URL as well, so `$fetch('https://app.example.com/api/me', { baseURL: 'https://coreapi.example.com' })` was sent to `coreapi.example.com` carrying the user's credentials. The credentials are now forwarded only when both the `baseURL` and the URL are on the app's own origin.
