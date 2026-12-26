// Serves the built site and the mailbox helper, on this computer only.
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleApi } from './imap.ts'

const root = fileURLToPath(new URL('../dist', import.meta.url))
const port = Number(process.env.PORT) || 4747
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' }

if (!existsSync(join(root, 'index.html'))) {
  console.error('Run "pnpm build" first.')
  process.exit(1)
}

createServer(async (req, res) => {
  if (await handleApi(req, res)) return
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]))
  let file = join(root, path)
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html')
  res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream')
  createReadStream(file).pipe(res)
}).listen(port, '127.0.0.1', () => console.log(`Contrail is ready at http://localhost:${port}`))
