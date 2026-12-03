---
"@devlusoft/veer": patch
---

The error page rendered on the server now reaches the client. A 404 for a missing route, and any error set on `ssrContext.error` before the page starts streaming, is sent in the SSR payload with its `statusCode`, `statusMessage`, `message` and `data`, so the client hydrates `app/error.vue` instead of mounting the app. Before, the error was dropped because the server handler and the entry-server each load their own copy of the runtime, and the error was recognized with `instanceof VeerError`. A veer error is now recognized by a global brand, `Symbol.for('@devlusoft/veer/error')`, which works across copies.

Unexpected errors no longer leak their details to the client. When `createError` wraps an `Error` that is not an HTTP error, or the server render fails with a value that is not an `Error`, the error is marked as `unhandled` and the payload only carries `statusCode` 500 and `statusMessage` `Internal Server Error`; the original message stays in the server logs. `VeerErrorPayload` accepts `unhandled`, and errors that h3 marks as unhandled keep that mark.
