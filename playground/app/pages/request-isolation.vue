<script setup lang="ts">
definePage({
  meta: {
    layout: 'default',
    middleware: 'request-isolation',
  },
})

const { data: afterAwaits } = useAsyncData('isolation:async', async () => {
  await waitMs(10)
  const first = await $fetch<ForwardedCredentials>('/api/me')
  await waitMs(10)
  const second = await $fetch<ForwardedCredentials>('/api/me')
  return { first, second }
})

const fromMiddleware = useState('isolation:middleware')
const fromPlugin = useState('isolation:plugin')
</script>

<template>
  <div>
    <h1>Request isolation</h1>
    <p>Credentials each server-side call received, one block per call site.</p>
    <pre>{{ JSON.stringify({ fromPlugin, fromMiddleware, afterAwaits }, null, 2) }}</pre>
  </div>
</template>
