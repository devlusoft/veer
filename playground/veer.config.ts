import { defineConfig } from '@devlusoft/veer/config'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  server: {
    ignore: ['**/fixtures/**'],
  },
  runtimeConfig: {
    apiSecret: 'default-secret',
    public: {
      apiBase: '/api',
    },
  },
  vite: {
    plugins: [
      tailwindcss(),
    ],
  },
})
