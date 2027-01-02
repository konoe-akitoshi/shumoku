import { defineConfig } from 'vite-plus'

export default defineConfig({
  run: {
    tasks: {
      build: {
        command: 'tsc',
        dependsOn: ['@shumoku/core#build'],
      },
    },
  },
})
