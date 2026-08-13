import { fileURLToPath } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const resolvePath = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@bb/engine': resolvePath('../engine/src/index.ts'),
      '@bb/content': resolvePath('../content/src/index.ts'),
      '@bb/sim': resolvePath('../sim/src/index.ts'),
    },
  },
  server: { port: 5173 },
})
