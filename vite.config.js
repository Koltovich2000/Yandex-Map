import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { defineConfig } from 'vite'

function offlineShell() {
  return {
    name: 'povorot-offline',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const publicFiles = readdirSync('public', { recursive: true, withFileTypes: true })
          .filter(entry => entry.isFile())
          .map(entry => entry.parentPath + '/' + entry.name)
          .sort()
        const build = createHash('sha256')
        for (const file of publicFiles) build.update(readFileSync(file))
        build.update(readFileSync('index.html'))
        for (const name of Object.keys(bundle).sort()) build.update(name)
        const script = readFileSync('src/service-worker.js', 'utf8')
        build.update(script)
        const cache = 'povorot-shell-' + build.digest('hex').slice(0, 12)
        const paths = [...new Set(['./', './index.html', ...Object.keys(bundle).map(name => './' + name),
          ...publicFiles.map(name => './' + name.slice('public/'.length))])]
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: 'const CACHE = ' + JSON.stringify(cache)
          + '\nconst SHELL = ' + JSON.stringify(paths) + '\n' + script })
      },
    },
  }
}

export default defineConfig({ base: './', plugins: [offlineShell()] })
