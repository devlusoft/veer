import { defineEventHandler } from '@devlusoft/veer/server'

export default defineEventHandler((event): ForwardedCredentials => ({
  cookie: event.req.headers.get('cookie'),
  authorization: event.req.headers.get('authorization'),
}))
