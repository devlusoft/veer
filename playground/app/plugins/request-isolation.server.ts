export default defineVeerPlugin(async () => {
  if (useRequestURL().pathname !== '/request-isolation') return

  useState('isolation:owner', () => useCookie('session').value ?? null)
  await waitMs(10)

  const forwarded = await $fetch<ForwardedCredentials>('/api/me')
  const credentialsFetch = useFetch<ForwardedCredentials>('/api/me', { key: 'isolation:plugin-fetch' })
  await credentialsFetch.refresh()

  useState('isolation:plugin', () => ({
    owner: useState<string | null>('isolation:owner').value,
    session: useCookie('session').value ?? null,
    cookieHeader: useRequestHeaders().cookie ?? null,
    person: useRequestURL().searchParams.get('person'),
    forwarded,
  }))
})
