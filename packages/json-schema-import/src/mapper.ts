import { stdin, stdout } from 'node:process'
import { convert } from './convert.js'

let buffer = Buffer.alloc(0)
for await (const chunk of stdin) {
  buffer = Buffer.concat([buffer, chunk])
  while (true) {
    const boundary = buffer.indexOf('\r\n\r\n')
    if (boundary < 0) break
    const header = buffer.toString('ascii', 0, boundary)
    const length = /^Content-Length: (\d+)/im.exec(header)
    if (!length) throw Error('Missing Content-Length')
    const start = boundary + 4
    const end = start + Number(length[1])
    if (buffer.length < end) break
    const { id, method, params } = JSON.parse(buffer.toString('utf8', start, end))
    buffer = buffer.subarray(end)
    const result = respond(method, params)
    const body = JSON.stringify({ jsonrpc: '2.0', id, result })
    stdout.write('Content-Length: ' + Buffer.byteLength(body) + '\r\n\r\n' + body)
  }
}

function respond(method: string, { content }: { content: string }) {
  switch (method) {
    case 'initialize': return { positionEncoding: 'utf-16', diagnosticSource: 'schema-yaml' }
    case 'openProject': return {}
    case 'closeProject': return null
    case 'transform': {
      const output = convert(content)
      return 'literal' in output
        ? { extension: '.ts', text: 'export default ' + output.literal + ' as const' }
        : { extension: '.ts', text: 'export default undefined', diagnostics: output.diagnostics }
    }
    default: throw Error('Unsupported request: ' + method)
  }
}
