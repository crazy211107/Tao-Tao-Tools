import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig(async ({ mode }) => ({
  base: './',
  plugins: [
    react(),
    {
      name: 'private-home-files',
      configResolved(config) {
        config.server.fs.deny.push('**/.taotao-data/**')
      },
    },
    ['home', 'studio'].includes(mode) && (await import('./server/knowledge.mjs')).knowledgePlugin(),
    ['studio', 'kafka', 'home'].includes(mode) &&
      (await import('./server/wallpaper.mjs')).wallpaperPlugin(mode === 'home'),
    ['studio', 'kafka'].includes(mode) && (await import('./server/kafka.mjs')).localPlugin(loadEnv),
    ['studio', 'kafka'].includes(mode) && {
      name: 'tdengine-local',
      async configurePreviewServer(server) {
        const { tdBridge } = await import('./server/tdengine.mjs')
        server.middlewares.use(tdBridge(loadEnv('kafka', process.cwd(), 'TAOTAO_TD_')))
        const { mongoBridge } = await import('./server/mongo.mjs')
        server.middlewares.use(mongoBridge())
      },
    },
    mode === 'studio' && (await import('./server/studio.mjs')).studioPlugin(),
  ],
  worker: { format: 'es' },
  optimizeDeps: {
    include: [
      'lossless-json',
      'diff',
      'colord',
      'sql-formatter',
      'xml-formatter',
      'prettier/standalone',
      'prettier/plugins/typescript',
      'prettier/plugins/estree',
      'prettier/plugins/postcss',
      'prettier/plugins/babel',
      'marked',
      'js-md5',
      'qrcode',
      'papaparse',
      'terser',
      'csso',
      'fast-xml-parser',
      'sql.js',
      'fflate',
      'ajv',
      'ajv/dist/2019.js',
      'ajv/dist/2020.js',
      'ajv-formats',
      'jsonc-parser',
      'highlight.js/lib/core',
      ...['javascript', 'css', 'xml', 'json', 'typescript', 'java', 'sql'].map(
        (lang) => 'highlight.js/lib/languages/' + lang,
      ),
    ],
  },
}))
