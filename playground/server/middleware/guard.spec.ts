import { defineEventHandler } from '@devlusoft/veer/server'

export default defineEventHandler(() => {
  throw new Error('server/middleware/guard.spec.ts must not be registered')
})
