import { defineEventHandler } from '@devlusoft/veer/server'
import { $fetch } from '@devlusoft/veer/runtime'

export default defineEventHandler((): Promise<ForwardedCredentials> =>
  $fetch<ForwardedCredentials>('/api/me'),
)
