export default defineVeerRouteMiddleware(async () => {
  await waitMs(10)
  const forwarded = await $fetch<ForwardedCredentials>('/api/me')
  useState('isolation:middleware', () => forwarded)
})
