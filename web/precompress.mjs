// Writes a .gz next to every compressible file of the build, for nginx's `gzip_static on`
// (web/nginx.conf.template): the shell and chunks are compressed once at build time, at the
// highest level, instead of on every request. Node's zlib only, no dependency.
// Brotli is not written: stock nginx has no brotli_static, so a .br would ship unused.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync, constants } from 'node:zlib'

const dir = process.argv[2] || 'dist'
const compressible = /\.(js|css|html|json|svg|webmanifest|txt|wasm|map)$/i
let n = 0
const walk = (d) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name)
    if (statSync(p).isDirectory()) walk(p)
    else if (compressible.test(name) && statSync(p).size >= 1024) {
      const buf = readFileSync(p)
      const gz = gzipSync(buf, { level: constants.Z_BEST_COMPRESSION })
      if (gz.length < buf.length) { writeFileSync(p + '.gz', gz); n++ }
    }
  }
}
walk(dir)
console.log(`precompress: ${n} files -> .gz`)
