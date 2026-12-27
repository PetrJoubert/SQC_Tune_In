import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Port 5210 is reserved for this app. strictPort fails loudly instead of drifting to another port.
export default defineConfig({
  base: '/SQC_Tune_In/', // must equal the GitHub repository name
  plugins: [react()],
  server: { port: 5210, strictPort: true },
  preview: { port: 5210, strictPort: true },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
})
