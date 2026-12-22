import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const directory = fileURLToPath(new URL('../content/encounters/', import.meta.url))

export default defineConfig({
  base: './',
  server: { fs: { allow: ['.', '../content', '../assets/runtime'] } },
  plugins: [
    {
      name: 'fey-project-maps',
      configureServer(server) {
        server.middlewares.use('/__fey/maps', async (req, res, next) => {
          if (req.url !== '/') return next()
          try {
            const { serveMaps } = await server.ssrLoadModule('/dev/maps.ts')
            await serveMaps(directory, req, res)
          } catch (error) {
            next(error)
          }
        })
      },
    },
  ],
})
