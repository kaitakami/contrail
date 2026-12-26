import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { handleApi } from './server/imap.ts'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    { name: 'mailbox', configureServer: (s) => void s.middlewares.use(async (req, res, next) => { if (!(await handleApi(req, res))) next() }) },
  ],
  worker: { format: 'es' },
  server: { port: 4747, host: 'localhost' },
})
