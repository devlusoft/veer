---
"@devlusoft/veer": minor
---

`useFetch` now forwards the `cookie` and `authorization` of its own request on the server, and `$fetch` and `useFetch` forward them only to the app itself: a relative URL, or an origin equal to the request's, to `VEER_BASE_URL` or to the app's base URL. A request to another host, including one set through `baseURL`, no longer carries the user's credentials.

The SSR request context is now isolated per request with `AsyncLocalStorage`, so a page rendered on the server never reads the cookie, `authorization`, state or payload of another request that arrives at the same time. Before, the context lived in a single global shared by the whole process: with concurrent requests, a `$fetch`, `useState`, `useCookie`, `useRequestHeaders` or `useRequestURL` called after an `await` (in a plugin, a route middleware or a `useAsyncData` handler) could read another request's data or none at all.

The `__VEER_SSR_CONTEXT__` global no longer exists.
