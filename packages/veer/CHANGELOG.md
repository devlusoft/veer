# @devlusoft/veer

## 0.5.1

### Patch Changes

- 586f688: `$fetch.raw`, `$fetch.native` and `$fetch.create` now exist at runtime. Before, `$fetch` was typed as ofetch's `$Fetch` but was only the function, so `$fetch.raw(...)` compiled and then threw `TypeError: $fetch.raw is not a function`.

  `$fetch.raw` applies the same base URL and SSR forwarding of `cookie` and `authorization` as `$fetch`, and rejects with `FetchError` on an HTTP error. `$fetch.native` is the native `fetch`, without defaults. `$fetch.create(defaults)` returns a `$Fetch` whose defaults sit on top of Veer's: its `baseURL` and headers win. Instances from `create` also carry `raw`, `native` and `create`.

  `$fetch` no longer forwards `cookie` and `authorization` when a `baseURL` points to another host and the URL is absolute. ofetch prepends the `baseURL` to an absolute URL as well, so `$fetch('https://app.example.com/api/me', { baseURL: 'https://coreapi.example.com' })` was sent to `coreapi.example.com` carrying the user's credentials. The credentials are now forwarded only when both the `baseURL` and the URL are on the app's own origin.

- 073405c: A `Request` passed to `$fetch`, `$fetch.raw` or an instance from `$fetch.create` keeps its headers. Before, during SSR to the app's own origin, `$fetch` sent only the forwarded `cookie` and `authorization`, so `$fetch(new Request(url, { headers: { 'x-trace': 't1' } }))` went out without `x-trace`.

  With a `Request` as input, the headers sent are those of the `Request`, with `options.headers` on top, plus `cookie` and `authorization` forwarded only when the `Request` does not carry them and it goes to the app's own origin. `options.headers` is now merged over the headers of the `Request` instead of replacing them, on the client as well.

## 0.5.0

### Minor Changes

- 385fa44: `useFetch` now forwards the `cookie` and `authorization` of its own request on the server, and `$fetch` and `useFetch` forward them only to the app itself: a relative URL, or an origin equal to the request's, to `VEER_BASE_URL` or to the app's base URL. A request to another host, including one set through `baseURL`, no longer carries the user's credentials.

  The SSR request context is now isolated per request with `AsyncLocalStorage`, so a page rendered on the server never reads the cookie, `authorization`, state or payload of another request that arrives at the same time. Before, the context lived in a single global shared by the whole process: with concurrent requests, a `$fetch`, `useState`, `useCookie`, `useRequestHeaders` or `useRequestURL` called after an `await` (in a plugin, a route middleware or a `useAsyncData` handler) could read another request's data or none at all.

  The `__VEER_SSR_CONTEXT__` global no longer exists.

## 0.4.1

### Patch Changes

- 296108b: The error page rendered on the server now reaches the client. A 404 for a missing route, and any error set on `ssrContext.error` before the page starts streaming, is sent in the SSR payload with its `statusCode`, `statusMessage`, `message` and `data`, so the client hydrates `app/error.vue` instead of mounting the app. Before, the error was dropped because the server handler and the entry-server each load their own copy of the runtime, and the error was recognized with `instanceof VeerError`. A veer error is now recognized by a global brand, `Symbol.for('@devlusoft/veer/error')`, which works across copies.

  Unexpected errors no longer leak their details to the client. When `createError` wraps an `Error` that is not an HTTP error, or the server render fails with a value that is not an `Error`, the error is marked as `unhandled` and the payload only carries `statusCode` 500 and `statusMessage` `Internal Server Error`; the original message stays in the server logs. `VeerErrorPayload` accepts `unhandled`, and errors that h3 marks as unhandled keep that mark.

- f3cf0e5: An error thrown synchronously in a page's `setup` during SSR (`showError`, `createError` or a plain `throw`) now produces the error page. `VeerRoot` records the error it captures as the request's error, and when the server handler finds that error before it starts responding, it drops the page render and responds with the error's `statusCode` (500 when it has none) and the HTML of `app/error.vue`, with the error in the SSR payload so the client hydrates it. Before, the server responded 200 with the page and the client switched to `app/error.vue` after mounting. Errors thrown after an `await` in an async `setup` are not covered yet.

## 0.4.0

### Minor Changes

- db9c358: Ignore test files inside `server/`. Files ending in `.spec` or `.test` followed by a code extension (`.ts`, `.js`, `.mts`, `.mjs`, `.cts`, `.cjs`, `.tsx`, `.jsx`) are no longer registered as routes, middleware or plugins, in any subfolder of `server/`, in both `veer dev` and `veer build`. Before, `server/api/users.spec.ts` was served at `/api/users.spec` and the build tried to bundle what the test imports, failing when `vitest` could not be resolved. Files that only contain the word in their name, like `server/api/specs.get.ts`, are still registered.

  Add `server.ignore` to `veer.config` to skip more files. It takes a list of glob patterns relative to `server/` that are added to the defaults and never replace them:

      export default defineConfig({
        server: {
          ignore: ['**/fixtures/**'],
        },
      })

  Loading `veer.config` fails with an error naming `server.ignore` when it is not a list of strings.

- 62c4cd5: Add `logger` to `@devlusoft/veer/server` with `debug`, `info`, `warn` and `error`. Each takes a message and an optional object of fields:

      import { logger } from '@devlusoft/veer/server'

      logger.info('order created', { orderId: 'ord_123' })

  Outside production each event is a readable, colored line. With `NODE_ENV=production`, which `veer start` sets, each event is one JSON line with `level`, `msg`, `time` (ISO 8601, UTC) and the fields at the top level, without color codes. A field named `level`, `msg` or `time` never replaces the logger's own. An `Error` inside the fields is written with its `name`, `message` and `stack`. When the fields cannot be serialized, as with a circular reference or a `BigInt`, the line is still written without them and with `logError` set to `fields could not be serialized`.

  Set the minimum level with `VEER_LOG_LEVEL` (`debug`, `info`, `warn` or `error`); the default is `info`. An unknown value falls back to `info` and logs a single warning. `VEER_SILENT=true` silences the logger; `CI=true` does not.

  The request log now goes through this logger. In production each request is a JSON line with `method`, `path`, `status`, `durationMs` and `kind` (`page`, `api`, `asset` or `error`), logged at `info`, at `warn` for 4xx and at `error` for 5xx. In development it keeps its colored line. `path` no longer includes the query string, so values passed in the URL are not written to the logs. A request that fails with a 5xx error also writes a `request failed` line with the error and its stack, even with `CI=true`; the request line itself stays silent in tests and CI.

## 0.3.0

### Minor Changes

- 0fa23b9: Stop auto-importing what lives in `app/features`. The composables in `app/features/*/composables` are no longer auto-imported and the components in `app/features` are no longer registered globally, so a feature can no longer use another feature's code without declaring it. Everything else is still imported automatically: `app/components`, `app/composables`, `shared/utils`, `shared/types` and `.veer/`.

  To migrate, import what you use from its feature with the `@/` alias. A component used in a template without an import is no longer rendered and Vue warns that it can't resolve it, and a composable used without an import throws a reference error. Before:

      <script setup lang="ts">
      const {items} = useCarrito()
      </script>
      <template><ProductCard :id="1" /></template>

  After:

      <script setup lang="ts">
      import ProductCard from '@/features/catalogo/components/ProductCard.vue'
      import {useCarrito} from '@/features/carrito/composables/useCarrito'
      const {items} = useCarrito()
      </script>
      <template><ProductCard :id="1" /></template>

  This relies on the `@/` alias. If your project doesn't have the `@/*` path in its `tsconfig.json` yet, add it as described in the release notes of the `@/` alias.

  After updating, delete the `.veer/` folder. veer generates `auto-imports.d.ts` and `components.d.ts` there and keeps the entries it had already written, so in an existing project the editor would keep accepting `useCarrito()` and `<ProductCard />` without an import until the folder is regenerated. The next dev or build run creates it again without anything from `app/features`.

- 5ca8c65: Add the `@/` alias, which resolves to `app/` in dev, build and SSR, so a project can write `import ProductCard from '@/features/catalogo/components/ProductCard.vue'` instead of a relative path. Imports that start with `@` but not with `@/`, such as `@vue/...` or `@devlusoft/veer`, still resolve from `node_modules`. `#veer` and `#shared` are unchanged.

  New projects from `create-veer` already include the `@/*` path in their `tsconfig.json`, and their `include` now covers the files inside `app/` instead of the project root. In an existing project, the editor needs the path added by hand in `compilerOptions.paths`, next to any entries you already have:

      "paths": {
        "@/*": ["./app/*"]
      }

  Also make sure the `include` of that `tsconfig.json` lists the files inside `app/` (for example `app/**/*.vue` and `app/**/*.ts`), or the editor will keep reporting type errors on `@/` imports.

## 0.2.2

### Patch Changes

- f7d3002: Fix `useAsyncData` and `useFetch` showing the data of the previous page when two pages use the same key. A consumer that mounts in a new client navigation now requests its own data even if the entry already exists, consumers of the same navigation still share one request, and a consumer that stays mounted across navigations, such as a layout, sees the new data without requesting. Each request now uses the retry options of the consumer that makes it, not those of the first consumer of the entry.
- e829f06: Fix `VeerPage` reusing the page component when only a route param changes, so `/productos/1` to `/productos/2` kept the first product. The page now has a key built from the matched route with its params substituted, so a param change remounts it, while a change in the query or the hash does not.
- 7939d17: Fix `useAsyncData` and `useFetch` showing data from another page after client navigation. Entries are now dropped when their last consumer unmounts, the server payload is only read during hydration, a reactive key switches to its own entry, and a new run aborts the previous one and discards its result. As a result, concurrent `refresh()` calls no longer share a single request: the last one wins.

## 0.2.1

### Patch Changes

- 12c25d9: fixe vite node restart
- a582e11: Drop `@vue/compiler-sfc` from dependencies: pages and `definePage` meta are now parsed with `vue/compiler-sfc` from the project's `vue`, so projects install a single copy of the compiler and page scanning stays in sync with the vue version that compiles the app.
- 5e1279b: Fix the `@devlusoft/veer/setup` export, which pointed to a file that is not in the package and failed with `ERR_MODULE_NOT_FOUND`.
- cd2536f: `veer build` default `NODE_ENV` to `production` before loading `.env` files, so `.env.development` is no longer loaded in production, and `veer start` respects a `NODE_ENV` from the environment (e.g. `staging`) instead of forcing `production`
- fc2f3e4: Require `vite ^8.2.4` as a peer, the first 8.2 release with fixes for the dev server advisories (GHSA-rq7h-c2jc-7f22, GHSA-vfpm-58rq-9qcg, GHSA-9jrq-w75r-8gcw and the bundled `launch-editor` ones). Also bump `devalue` to 5.9.3 and `unplugin` to 3.3.0, which removes the `unctx` peer warning on install.
- 1d9e43b: Accept any compatible minor or patch release of the peers (`vue ^3.5.41`, `vue-router ^5.1.0`, `vite ^8.2.1`), so new projects install with `npm install` without `ERESOLVE` and pnpm no longer warns about these peers.

## 0.2.0

### Minor Changes

- d10ebee: Add `@devlusoft/veer/h3`, which re-exports the full h3 API, so server routes can use any h3 utility without installing `h3` separately. veer now uses the same h3 instance as Nitro, so projects no longer ship two copies of h3.

## 0.1.0

### Minor Changes

- a5a066c: rename to veer

---

Versiones anteriores publicadas como `@dvlkit/nuxe`.

## 0.10.0

### Minor Changes

- 257889e: `useAsyncData` can be awaited in `setup` so page suspense waits until the handler finishes

## 0.9.17

### Patch Changes

- 67505f2: Fix scroll being skipped when a page resolves before the router applies `scrollBehavior`. `app.vue` renders pages with `NuxePage`.

## 0.9.16

### Patch Changes

- c9f2d57: add custom resolvers for `ClientOnly`, `NuxePage`, and `NuxeLoadingIndicator` in auto-imports configuration

## 0.9.15

### Patch Changes

- d8abcbe: fix: update `ClientOnly` import in `plugin.ts`

## 0.9.14

### Patch Changes

- a5b27bd: register `ClientOnly`, `NuxePage`, and `NuxeLoadingIndicator` globally, update auto-imports, and handle stream enqueue errors

## 0.9.13

### Patch Changes

- 42d6c9e: update auto imports

## 0.9.12

### Patch Changes

- b055912: add `NuxePage` and `NuxeLoadingIndicator` to auto-imports configuration

## 0.9.11

### Patch Changes

- 73c6e55: enable `collapseSamePrefixes` in components auto-import configuration

## 0.9.10

### Patch Changes

- af0a474: update imports and auto-imports
- 0eff607: update dependencies

## 0.9.9

### Patch Changes

- fbab89c: feat: add shared directory with utils and types, update auto-imports and aliases

## 0.9.8

### Patch Changes

- 5f646db: fix: runtime config

## 0.9.7

### Patch Changes

- 60fcbf2: fix: missing inport devalue

## 0.9.6

### Patch Changes

- b01c790: fix: runtime config

## 0.9.5

### Patch Changes

- 07760a3: feat(nuxe): runtime config reaches the client at request time

## 0.9.4

### Patch Changes

- 60a579e: feat(nuxe): deduplicate useAsyncData entries per key

## 0.9.3

### Patch Changes

- 302aa22: fix tests

## 0.9.2

### Patch Changes

- a03001c: `NuxeConfigSchema` rechaza `runtimeConfig` con valores `undefined` (típicos de `process.env.X` no definidas en build time), aunque `resolveRuntimeConfig` sí los tolera. Se alinea el schema con el resolver agregando `v.undefined()` al union interno de `runtimeConfigValueSchema`.

## 0.9.1

### Patch Changes

- 7f881ee: update **NUXE**

## 0.9.0

### Minor Changes

- 2c52a00: feat(framework): `<NuxeLayout>` se genera por-consumer y se auto-registra globalmente; se elimina el subpath `@dvlkit/nuxe/components/nuxe-layout`

  **Breaking** (subpath removal): el subpath `@dvlkit/nuxe/components/nuxe-layout` ya no existe. Quien lo importaba debe sacar el `import { NuxeLayout } from '@dvlkit/nuxe/components/nuxe-layout'` y usar `<NuxeLayout>` directamente. El componente se auto-registra vía `unplugin-vue-components` desde `.nuxe/components/NuxeLayout.vue`, que el Vite plugin del framework genera al startup con los layouts del consumer inlineados por path relativo.

  **Bug fix** (capa encima del refactor): el componente generado declaraba `defineProps<{ name?: string | false | null }>()` sin `default` explícito. Como `false` está en la type union, Vue 3 hace Boolean cast y `props.name` quedaba como `false` cuando no se pasaba. El computed `layoutName` se comía el `false` y retornaba `null`, así que `resolvedLayout` quedaba en null y el render caía al branch "slot puro" — el layout no se mostraba, sin errores en consola. Fix: usar `withDefaults(defineProps<...>(), { name: null, fallback: null, transition: false })` para preservar la semántica del componente original.

  **Otros cambios del refactor**:

  - Se elimina `lib/components/nuxe-layout.ts`, `lib/prepare-layouts.ts` y el handler de `virtual:nuxe/layouts` en `lib/plugin.ts` (código muerto post-fix o responsable del import virtual roto que rompía SSR en Node ESM).
  - `lib/prepare-veer-layout-component.ts` reemplaza a `prepare-layouts.ts` y escribe `.nuxe/components/NuxeLayout.vue` en lugar de `.nuxe/layouts.mjs`.
  - API pública del componente preservada: `name`, `fallback`, `transition`, default slot, `inheritAttrs: false`. `meta.layout` sigue funcionando como antes.

  **Migración**: borrar `import { NuxeLayout } from '@dvlkit/nuxe/components/nuxe-layout'` de `app.vue`. `<NuxeLayout>` queda registrado vía `.nuxe/components.d.ts`.

  **Nota de versionado**: este release iba a publicarse como `1.0.0` pero se revirtió a `0.9.0`. El framework todavía no está en condición de declarar `1.x` estable.

## 0.8.7

### Patch Changes

- 59ef61b: update fetch

## 0.8.6

### Patch Changes

- f054895: -

## 0.8.5

### Patch Changes

- c184358: chore: update pnpm version to 11 in changesets workflow config

## 0.8.4

### Patch Changes

- ce839e6: add sigstore dependency to changeset publish step in CI config

## 0.8.3

### Patch Changes

- 62f4b12: remove --provenance arg

## 0.8.2

### Patch Changes

- 67077f7: extend NuxeError to inherit from HTTPError

## 0.8.1

### Patch Changes

- 6404f2e: fix: windows paths

## 0.8.0

### Minor Changes

- 72477c9: feat!: refactor async context

## 0.7.55

### Patch Changes

- 62996b2: implement serverFetch in internal fetch logic and add tests for header logging

## 0.7.54

### Patch Changes

- ba9a407: correct execution logic in useAsyncData for Nuxe app integration

## 0.7.53

### Patch Changes

- 8981f39: update Nuxe plugin and async data handling for improved SSR support

## 0.7.52

### Patch Changes

- 5e12b63: enhance useAsyncData to support SSR context and request handling

## 0.7.51

### Patch Changes

- c1aabdf: add loadRuntimeConfig function to server module declaration

## 0.7.50

### Patch Changes

- 672022c: add missing export for redirect function in server index

## 0.7.49

### Patch Changes

- 6158231: add page loading hooks and NuxePage component for enhanced navigation events and layout management

## 0.7.48

### Patch Changes

- fa9cc87: enhance router scroll behavior with configurable hash scrolling and extend runtime config for public router settings

## 0.7.47

### Patch Changes

- 5a1227f: move key watching logic inside client check in useAsyncData

## 0.7.46

### Patch Changes

- a403d4f: add scrollBehavior to router for saved position, hash scrolling, and default fallback

## 0.7.45

### Patch Changes

- 244a84b: add support for internal fetch installation in server build configuration

## 0.7.44

### Patch Changes

- dbe8e86: patch global fetch for internal SSR routing and add request event context utilities

## 0.7.43

### Patch Changes

- 6284c94: add apiPrefix to server configuration

## 0.7.42

### Patch Changes

- 5496d88: add apiPrefix configuration

## 0.7.41

### Patch Changes

- 1627163: solve redirectTo

## 0.7.40

### Patch Changes

- c3cf82d: add runWithNuxeApp function for middleware context and update related tests

## 0.7.39

### Patch Changes

- dcf6493: widen `RouteMiddleware` type to accept async functions, fixing TS2345 on async middlewares. The runtime already handles promises (via `await mw(to, from)`); the type signature is now aligned with the runtime behavior.

## 0.7.38

### Patch Changes

- bee139e: update port resolution logic in loadNuxeConfig

## 0.7.37

### Patch Changes

- 4a976f6: update useRequestURL to handle URL instances

## 0.7.36

### Patch Changes

- f62a9e5: update useRequestFetch to prevent baseURL duplication for absolute URLs

## 0.7.35

### Patch Changes

- 54fe0b2: enhance useRequestFetch to accept event parameter for headers and URL

## 0.7.34

### Patch Changes

- 965b975: useRequestFetch

## 0.7.33

### Patch Changes

- 1b8afbf: add useRequestURL

## 0.7.32

### Patch Changes

- bbe18a7: remove default export from plugin in index.ts

## 0.7.31

### Patch Changes

- 9478ada: enhance routing and page context management with HMR support and new APIs

## 0.7.30

### Patch Changes

- afbc008: refactor config structure and update imports for defineConfig

## 0.7.29

### Patch Changes

- 81bf95c: integrate AutoImport plugin and refactor nitro plugin setup in Nuxe project

## 0.7.28

### Patch Changes

- 35fed4e: integrate nitro plugin into Nuxe project setup and refine Vue plugin handler

## 0.7.27

### Patch Changes

- 8a3b001: remove AutoImport plugin from Nuxe project setup

## 0.7.26

### Patch Changes

- 57e35b8: add additional framework plugins to Nuxe project setup

## 0.7.25

### Patch Changes

- ae18ad6: refactor streamable head handling and add server-head module

## 0.7.24

### Patch Changes

- 5bdaa9f: add runtime environment setup with dotenv support and integrate into config loading

## 0.7.23

### Patch Changes

- 2e7281a: enhance runtime configuration handling with environment variable support

## 0.7.22

### Patch Changes

- 35b07e3: improve error logging by using specific status codes in Nuxe app

## 0.7.21

### Patch Changes

- 3ec273d: add server polyfill and update plugin definitions in Nuxe app
- 7fc8238: add AsyncLocalStorage polyfill and update context handling in Nuxe app

## 0.7.20

### Patch Changes

- dff3ba3: add AsyncLocalStorage support to Nuxe app and request contexts

## 0.7.19

### Patch Changes

- 53c1bbc: enhance Nuxe app state management with clearNuxeState function and improved context handling

## 0.7.18

### Patch Changes

- 49c0708: streamline Nuxe app initialization and context provision

## 0.7.17

### Patch Changes

- 44e78d0: enhance Nuxe app functionality with new context providers and improved request handling

## 0.7.16

### Patch Changes

- a2d7ce4: update useState

## 0.7.15

### Patch Changes

- 2f0b6a6: remove redundant baseURL provision in main function

## 0.7.14

### Patch Changes

- 0226ed4: add baseUrl support and enhance $fetch functionality

## 0.7.13

### Patch Changes

- a9d4ea0: enhance runtime configuration handling and add comprehensive tests

## 0.7.12

### Patch Changes

- 606ac53: correct runtime-config.json serialization to use runtimeConfig

## 0.7.11

### Patch Changes

- 99cd7da: refactor runtime configuration handling and add tests for loadRuntimeConfig

## 0.7.10

### Patch Changes

- 4ed4cee: update loadRuntimeConfig

## 0.7.9

### Patch Changes

- 8cec5af: add nitro logger

## 0.7.8

### Patch Changes

- ac3338e: re-export h3event

## 0.7.7

### Patch Changes

- d6f4787: auto import client only

## 0.7.6

### Patch Changes

- d26cff9: client only

## 0.7.5

### Patch Changes

- e24a90e: createHead

## 0.7.4

### Patch Changes

- 3e89837: createStreamableHead

## 0.7.3

### Patch Changes

- ae7dc37: update workflow

## 0.7.2

### Patch Changes

- 49bb641: update template

## 0.7.1

### Patch Changes

- 28e5c62: update changeset

## 0.7.0

### Minor Changes

- dc0b4da: create nuxe
- cd3b40e: consola and create nuxe
- d70df26: update changeset

## 0.6.3

### Patch Changes

- cb8da87: add git repo

## 0.6.2

### Patch Changes

- 485a0eb: fix publish workflow

## 0.6.1

### Patch Changes

- 8a10604: fix workflow

## 0.6.0

### Minor Changes

- af51cd8: # SSR

  - renderToWebStream con streaming, chunks de head mid-stream (@unhead/vue/stream)
  - Fallback SPA por ruta (vía routeRules)
  - Render de error recovery: si falla, recrea la app y renderiza error.vue
  - Payload de datos, estado y errores serializado e inyectado como window.**NUXE**

  # Data fetching

  - useAsyncData con SSR hydration, default(), server: false, refresh(), lazy mode
  - useFetch wrapper basado en ofetch, con statusCode, hooks onResponse/onError, reactividad
  - Retry policy: retryCount/retryDelayMs con reintentos con delay

  # State & cookies

  - useState con SSR hydration (key-based payload)
  - useCookie con parse/serialize, SSR hydration

  # Request

  - useRequestEvent — acceso al Request nativo del servidor
  - useRequestHeaders — headers planos (server-only)

  # Routing

  - File-based scanner (app/pages/)
  - Typed router generado automáticamente
  - definePageMeta por ruta, route rules (redirect, ssr, prerender)
  - navigateTo (con redirectCode, replace, external)
  - abortNavigation con status codes
  - Route middleware con defineNuxeRouteMiddleware

  # Layouts

  - Auto-scan de app/layouts/, named layouts, multi-word layout files
    Plugins
  - Plugin scanner (app/plugins/) con runtime plugin system
  - Lifecycle hooks: app:created, app:mounted, page:start, page:finish
  - defineNuxtPlugin / useNuxtApp
    Configuration
  - Runtime config con separación public/server, env overrides, tipos generados

  # Error handling

  - createError, showError, useError, clearError
  - error.vue global con error boundary en NuxeRoot
  - Serialización/deserialización de errores para SSR

  # UI

  - <NuxtLoadingIndicator> con useLoadingIndicator, hooks page:start/page:finish
  - <NuxtLayout> con soporte de named layouts y transiciones
  - <NuxtPage> wrapper de <RouterView>

  # Build & CLI

  - nuxe dev, nuxe build, nuxe start
  - ViteNode SSR en dev con hot-reload
  - Nitro como servidor de producción
  - Client manifest + CSS injection
  - Tailwind CSS v4 integrado en playground

## 0.5.2

### Patch Changes

- 46f60c0: useAsyncData

## 0.5.1

### Patch Changes

- 101b1c5: middleware server only

## 0.5.0

### Minor Changes

- e026fff: Add route middleware system. Create files in `app/middleware/` with `.global.ts` for global middleware (runs on every navigation) or `.ts` for named middleware (referenced via `definePage({ meta: { middleware: 'name' } })` inyour page). Auto-imported helpers: `defineNuxeRouteMiddleware`, `navigateTo`, `abortNavigation`.

## 0.4.0

### Minor Changes

- 2efb36b: feat: add useHead composable + SSR-aware head management

## 0.2.0

### Minor Changes

- Add `useHead` composable for per-page `<title>` and `<meta>` tags. Works in SSR (tags emitted in initial HTML) and client (auto-cleanup on SPA navigation).
- Add `<NuxeLayout>` component for case-insensitive layout resolution. Layouts are auto-discovered from the consumer's `layouts/` directory; pages declare their layout via `meta.layout` without touching `app.vue`.

### Patch Changes

- Move generated `typed-router.d.ts` to `.nuxe/` directory to align with the convention for framework-generated files.
- Expand README with file conventions, configuration, CLI reference, head management usage, TypeScript sub-exports, and deployment instructions.
