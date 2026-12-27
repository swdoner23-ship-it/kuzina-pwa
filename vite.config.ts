import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => {
  const useHttps = mode !== 'http'
  const apiTarget = process.env.VITE_API_TARGET || 'http://10.1.4.67:8086'

  const proxy = {
    '/api': {
      target: apiTarget,
      changeOrigin: true,
    },
    '/healthz': {
      target: apiTarget,
      changeOrigin: true,
    },
    '/readyz': {
      target: apiTarget,
      changeOrigin: true,
    },
  }

  return {
    plugins: useHttps ? [react(), basicSsl()] : [react()],
    server: {
      host: true,
      port: useHttps ? 5174 : 5173,
      proxy,
    },
    preview: {
      host: true,
      port: useHttps ? 4174 : 4173,
      proxy,
    },
  }
})
