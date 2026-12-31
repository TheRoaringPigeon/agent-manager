// A stand-in for the Claude API. It picks a scripted reply from the last prompt.
// Usage: node server.mjs <log file> [port]. Prints its port. Listens on 127.0.0.1 only.
import http from 'node:http'
import { appendFileSync } from 'node:fs'

const log = process.argv[2]
const note = (o) => appendFileSync(log, JSON.stringify(o) + '\n')
let n = 0

const blocks = (m) =>
  typeof m?.content === 'string' ? [{ type: 'text', text: m.content }] : (m?.content ?? [])

/** Decides the reply: a tool call for a script word, otherwise plain text. */
function reply(body) {
  const tools = (body.tools ?? []).map((t) => t.name)
  const users = (body.messages ?? []).filter((m) => m.role === 'user')
  const last = blocks(users.at(-1))
  if (!tools.length) {
    // After each turn Claude asks a small model which state the session is in. "Scripted end: failed" picks one.
    const all = last.map((b) => b.text ?? '').join('\n')
    if (!all.includes('Current state:')) return { text: 'scripted title' }
    const state = all.match(/Scripted end: (\w+)/)?.[1] ?? 'done'
    return { text: JSON.stringify({ state, detail: 'scripted', tempo: state === 'blocked' ? 'blocked' : 'idle', output: {} }) }
  }
  if (last.some((b) => b.type === 'tool_result')) return { text: 'Scripted: finished.' }
  const text = last.filter((b) => b.type === 'text').map((b) => b.text).join('\n')
  const run = text.match(/SCRIPT_RUN (.+)/)
  if (run) return { tool: tools.includes('Bash') ? 'Bash' : 'PowerShell', input: { command: run[1].trim(), description: 'Scripted command' } }
  if (text.includes('SCRIPT_ASK'))
    return {
      tool: 'AskUserQuestion',
      input: { questions: [{ question: 'Red or blue?', header: 'Colour', multiSelect: false,
        options: [{ label: 'Red', description: 'Pick red' }, { label: 'Blue', description: 'Pick blue' }] }] }
    }
  const end = text.match(/SCRIPT_END (\w+)/)
  if (end) return { text: `Scripted end: ${end[1]}` }
  if (text.includes('SCRIPT_FAIL')) return { fail: true }
  return { text: 'Scripted: hello.' }
}

http.createServer((req, res) => {
  let raw = ''
  req.on('data', (d) => (raw += d))
  req.on('end', () => {
    const path = req.url.split('?')[0]
    if (req.method !== 'POST' || path !== '/v1/messages') {
      note({ method: req.method, path })
      res.writeHead(404, { 'content-type': 'application/json' })
      return res.end('{"type":"error","error":{"type":"not_found_error","message":"not scripted"}}')
    }
    const body = JSON.parse(raw)
    if (process.env.DUMP && !body.stream) appendFileSync(process.env.DUMP, raw + '\n')
    const r = reply(body)
    // Header names only, so no key is ever logged.
    note({ method: req.method, path, model: body.model, stream: !!body.stream, tools: (body.tools ?? []).length,
      auth: ['authorization', 'x-api-key'].filter((h) => req.headers[h]), reply: r })
    if (r.fail) {
      res.writeHead(400, { 'content-type': 'application/json' })
      return res.end('{"type":"error","error":{"type":"invalid_request_error","message":"Scripted failure"}}')
    }
    const id = `${Date.now()}${++n}`
    const stop_reason = r.tool ? 'tool_use' : 'end_turn'
    const block = r.tool ? { type: 'tool_use', id: `toolu_${id}`, name: r.tool, input: r.input } : { type: 'text', text: r.text }
    const message = { id: `msg_${id}`, type: 'message', role: 'assistant', model: body.model, stop_sequence: null }
    const usage = { input_tokens: 10, output_tokens: 10 }
    if (!body.stream) {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ ...message, content: [block], stop_reason, usage }))
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    send('message_start', { message: { ...message, content: [], stop_reason: null, usage } })
    send('content_block_start', { index: 0, content_block: r.tool ? { ...block, input: {} } : { type: 'text', text: '' } })
    send('content_block_delta', { index: 0, delta: r.tool
      ? { type: 'input_json_delta', partial_json: JSON.stringify(r.input) } : { type: 'text_delta', text: r.text } })
    send('content_block_stop', { index: 0 })
    send('message_delta', { delta: { stop_reason, stop_sequence: null }, usage })
    send('message_stop', {})
    res.end()
  })
}).listen(Number(process.argv[3] ?? 0), '127.0.0.1', function () { console.log(this.address().port) })
