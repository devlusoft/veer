import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as v from 'valibot'
import { describe, expect, it } from 'vitest'
import { loadVeerConfig } from '../../lib/config'
import { VeerConfigSchema } from '../../lib/config'

async function withConfigFile<T>(source: string, run: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = mkdtempSync(join(tmpdir(), 'veer-server-ignore-'))
  writeFileSync(join(cwd, 'veer.config.ts'), source)
  try {
    return await run(cwd)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

describe('VeerConfigSchema — server.ignore', () => {
  it('defaults to an empty list', () => {
    const result = v.safeParse(VeerConfigSchema, {})
    expect(result.success && result.output.server.ignore).toEqual([])
  })

  it('does not share the default list between parses', () => {
    const first = v.parse(VeerConfigSchema, {})
    const second = v.parse(VeerConfigSchema, {})
    expect(first.server.ignore).not.toBe(second.server.ignore)
  })

  it('accepts a list of glob patterns', () => {
    const result = v.safeParse(VeerConfigSchema, { server: { ignore: ['**/fixtures/**'] } })
    expect(result.success && result.output.server.ignore).toEqual(['**/fixtures/**'])
  })
})

describe('loadVeerConfig — server.ignore', () => {
  it('exposes the configured patterns', async () => {
    const ignore = await withConfigFile(
      `export default { server: { ignore: ['**/fixtures/**'] } }\n`,
      (cwd) => loadVeerConfig({ cwd }).then((config) => config.server.ignore),
    )
    expect(ignore).toEqual(['**/fixtures/**'])
  })

  it('rejects a value that is not a list, naming server.ignore', async () => {
    await withConfigFile(`export default { server: { ignore: '**/fixtures/**' } }\n`, async (cwd) => {
      await expect(loadVeerConfig({ cwd })).rejects.toThrow(/server\.ignore/)
    })
  })

  it('rejects a list with a non-string entry, naming server.ignore', async () => {
    await withConfigFile(`export default { server: { ignore: ['**/fixtures/**', 1] } }\n`, async (cwd) => {
      await expect(loadVeerConfig({ cwd })).rejects.toThrow(/server\.ignore/)
    })
  })
})
