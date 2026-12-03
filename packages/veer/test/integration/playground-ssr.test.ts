import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'
import { parse } from 'devalue'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const playgroundDir = resolve(__dirname, '../../../../playground')

function waitForPort(port: number, timeout = 15000): Promise<void> {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const tryConnect = async () => {
      try {
        const response = await fetch(`http://localhost:${port}/api/ping`)
        if (response.ok) {
          resolve()
          return
        }
      } catch {
        // not ready yet
      }
      if (Date.now() - start > timeout) {
        reject(new Error(`Server did not start on port ${port} within ${timeout}ms`))
        return
      }
      setTimeout(tryConnect, 200)
    }
    void tryConnect()
  })
}

function readVeerData(html: string): unknown {
  const payload = html.match(/<script[^>]*\bid="__VEER_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
  if (payload === undefined) throw new Error('__VEER_DATA__ not found in the HTML')
  return parse(payload)
}

function stopServer(server: ReturnType<typeof spawn> | null): void {
  if (!server?.pid) return
  try {
    process.kill(-server.pid, 'SIGTERM')
  } catch {
    server.kill('SIGTERM')
  }
}

describe('playground SSR integration', () => {
  let server: ReturnType<typeof spawn> | null = null
  let port: number

  beforeAll(async () => {
    port = 3000 + Math.floor(Math.random() * 1000)

    execSync('pnpm build', {
      cwd: playgroundDir,
      stdio: 'pipe',
      env: { ...process.env, NODE_ENV: 'production' },
    })

    server = spawn('node', ['.output/server/index.mjs'], {
      cwd: playgroundDir,
      env: { ...process.env, PORT: String(port), VEER_DEV: 'false', NODE_ENV: 'production' },
      detached: true,
    })

    await waitForPort(port)
  }, 120_000)

  afterAll(() => {
    if (server && server.pid) {
      try {
        process.kill(-server.pid, 'SIGTERM')
      } catch {
        server.kill('SIGTERM')
      }
    }
  })

  it('serves the home page with SSR', async () => {
    const response = await fetch(`http://localhost:${port}/`)
    const html = await response.text()
    expect(response.status).toBe(200)
    expect(html).toContain('veer playground')
    expect(html).toContain('Home')
  })

  it('serves the state page with cookies and SSR payload', async () => {
    const response = await fetch(`http://localhost:${port}/state`, {
      headers: {
        Cookie: 'session=demo123',
        'User-Agent': 'VeerIntegration/1.0',
      },
    })
    const html = await response.text()
    expect(response.status).toBe(200)
    expect(html).toContain('Session cookie: demo123')
    expect(html).toMatch(/<script(?=[^>]*\bid="__VEER_DATA__")(?=[^>]*\btype="application\/json")[^>]*>/)
    expect(html).toContain('window.__VEER__')
  })

  it('sends the 404 error page in the SSR payload', async () => {
    const response = await fetch(`http://localhost:${port}/no-existe`)
    const html = await response.text()
    expect(response.status).toBe(404)
    expect(html).toContain('Page not found')
    expect(readVeerData(html)).toMatchObject({
      error: {
        statusCode: 404,
        statusMessage: 'Page not found',
      },
    })
  })

  it('does not add an error to the payload of a page without errors', async () => {
    const response = await fetch(`http://localhost:${port}/state`, { headers: { Cookie: 'session=demo123' } })
    expect(readVeerData(await response.text())).not.toHaveProperty('error')
  })

  it('serves API routes through nitro', async () => {
    const response = await fetch(`http://localhost:${port}/api/ping`)
    const json = await response.json()
    expect(response.status).toBe(200)
    expect(json.message).toBe('pong')
  })

  it.each(['/api/ping.spec', '/api/ping.test', '/api/admin/ping.spec', '/health.spec'])(
    'does not register the spec or test file behind %s',
    async (path) => {
      const response = await fetch(`http://localhost:${port}${path}`)
      expect(response.status).toBe(404)
    },
  )

  it('does not register files matched by server.ignore', async () => {
    const response = await fetch(`http://localhost:${port}/api/fixtures/sample`)
    expect(response.status).toBe(404)
  })

  it.each(['/api/specs', '/api/latest'])('keeps %s registered although its name contains spec or test', async (path) => {
    const response = await fetch(`http://localhost:${port}${path}`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ registered: true })
  })
})

describe('playground dev SSR integration', () => {
  let server: ReturnType<typeof spawn> | null = null
  let port: number

  beforeAll(async () => {
    port = 3000 + Math.floor(Math.random() * 1000)

    server = spawn('pnpm', ['dev'], {
      cwd: playgroundDir,
      env: { ...process.env, PORT: String(port), NODE_ENV: 'development' },
      detached: true,
    })

    await waitForPort(port, 30_000)
  }, 60_000)

  afterAll(() => {
    stopServer(server)
  })

  it('sends the 404 error page in the SSR payload', async () => {
    const response = await fetch(`http://localhost:${port}/no-existe`)
    const html = await response.text()
    expect(response.status).toBe(404)
    expect(html).toContain('Page not found')
    expect(readVeerData(html)).toMatchObject({
      error: {
        statusCode: 404,
        statusMessage: 'Page not found',
      },
    })
  })
})

describe('playground runtime config injection', () => {
  let server: ReturnType<typeof spawn> | null = null
  let port: number

  beforeAll(async () => {
    port = 3000 + Math.floor(Math.random() * 1000)

    execSync('pnpm build', {
      cwd: playgroundDir,
      stdio: 'pipe',
      env: { ...process.env, NODE_ENV: 'production' },
    })

    server = spawn('node', ['.output/server/index.mjs'], {
      cwd: playgroundDir,
      env: {
        ...process.env,
        PORT: String(port),
        VEER_DEV: 'false',
        NODE_ENV: 'production',
        VEER_PUBLIC_RUNTIME_INJECTED: 'hello-from-runtime',
      },
      detached: true,
    })

    await waitForPort(port)
  }, 120_000)

  afterAll(() => {
    if (server && server.pid) {
      try {
        process.kill(-server.pid, 'SIGTERM')
      } catch {
        server.kill('SIGTERM')
      }
    }
  })

  it('injects VEER_PUBLIC_* env vars into window.__VEER__ at request time', async () => {
    const response = await fetch(`http://localhost:${port}/`)
    const html = await response.text()
    expect(response.status).toBe(200)
    expect(html).toContain('window.__VEER__')
    const match = html.match(/window\.__VEER__=([\s\S]*?);<\/script>/)
    expect(match).not.toBeNull()
    expect(match![1]).toContain('hello-from-runtime')
    expect(match![1]).toContain('runtimeInjected')
  })
})
