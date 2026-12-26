import {once} from 'node:events'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {extname, resolve, sep} from 'node:path'

const types = {
  '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript',
  '.mjs':'text/javascript', '.json':'application/json', '.svg':'image/svg+xml',
  '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.woff2':'font/woff2', '.avif':'image/avif'
}

// Serve only the built Pages subpath, so origin-rooted asset references fail.
export async function serve() {
  const root = resolve('dist')
  const prefix = '/vivia-lp/'
  const server = createServer(async (req,res) => {
    try {
      const path = new URL(req.url,'http://localhost').pathname
      if (!path.startsWith(prefix)) throw Error()
      const file = resolve(root,decodeURIComponent(path.slice(prefix.length)) || 'index.html')
      if (!file.startsWith(root + sep)) throw Error()
      const data = await readFile(file)
      res.writeHead(200,{'Content-Type':types[extname(file)] || 'application/octet-stream'}).end(data)
    } catch { res.writeHead(404).end() }
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return {base:'http://127.0.0.1:' + server.address().port + prefix, close:()=>server.close()}
}
