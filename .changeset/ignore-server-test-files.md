---
"@devlusoft/veer": minor
---

Ignore test files inside `server/`. Files ending in `.spec` or `.test` followed by a code extension (`.ts`, `.js`, `.mts`, `.mjs`, `.cts`, `.cjs`, `.tsx`, `.jsx`) are no longer registered as routes, middleware or plugins, in any subfolder of `server/`, in both `veer dev` and `veer build`. Before, `server/api/users.spec.ts` was served at `/api/users.spec` and the build tried to bundle what the test imports, failing when `vitest` could not be resolved. Files that only contain the word in their name, like `server/api/specs.get.ts`, are still registered.

Add `server.ignore` to `veer.config` to skip more files. It takes a list of glob patterns relative to `server/` that are added to the defaults and never replace them:

    export default defineConfig({
      server: {
        ignore: ['**/fixtures/**'],
      },
    })

Loading `veer.config` fails with an error naming `server.ignore` when it is not a list of strings.
