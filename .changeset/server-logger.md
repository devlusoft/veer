---
"@devlusoft/veer": minor
---

Add `logger` to `@devlusoft/veer/server` with `debug`, `info`, `warn` and `error`. Each takes a message and an optional object of fields:

    import { logger } from '@devlusoft/veer/server'

    logger.info('order created', { orderId: 'ord_123' })

Outside production each event is a readable, colored line. With `NODE_ENV=production`, which `veer start` sets, each event is one JSON line with `level`, `msg`, `time` (ISO 8601, UTC) and the fields at the top level, without color codes. A field named `level`, `msg` or `time` never replaces the logger's own. An `Error` inside the fields is written with its `name`, `message` and `stack`. When the fields cannot be serialized, as with a circular reference or a `BigInt`, the line is still written without them and with `logError` set to `fields could not be serialized`.

Set the minimum level with `VEER_LOG_LEVEL` (`debug`, `info`, `warn` or `error`); the default is `info`. An unknown value falls back to `info` and logs a single warning. `VEER_SILENT=true` silences the logger; `CI=true` does not.

The request log now goes through this logger. In production each request is a JSON line with `method`, `path`, `status`, `durationMs` and `kind` (`page`, `api`, `asset` or `error`), logged at `info`, at `warn` for 4xx and at `error` for 5xx. In development it keeps its colored line. `path` no longer includes the query string, so values passed in the URL are not written to the logs. A request that fails with a 5xx error also writes a `request failed` line with the error and its stack, even with `CI=true`; the request line itself stays silent in tests and CI.
