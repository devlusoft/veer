import { describe, expect, it } from 'vitest'
import { DEFAULT_SERVER_IGNORE, resolveServerIgnore } from '../../lib/config/server-ignore'

describe('resolveServerIgnore', () => {
  it('returns only the defaults when the user adds no patterns', () => {
    expect(resolveServerIgnore([])).toEqual([...DEFAULT_SERVER_IGNORE])
  })

  it('adds the user patterns after the defaults without replacing them', () => {
    expect(resolveServerIgnore(['**/fixtures/**'])).toEqual([...DEFAULT_SERVER_IGNORE, '**/fixtures/**'])
  })

  it('ignores spec and test files of every supported extension by default', () => {
    expect(DEFAULT_SERVER_IGNORE).toContain('**/*.{spec,test}.{ts,js,mts,mjs,cts,cjs,tsx,jsx}')
  })
})
