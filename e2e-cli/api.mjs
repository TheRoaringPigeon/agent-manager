// Stands in for the Claude API, so that the real claude.exe needs no login and always gets the same replies.
import http from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'

/** A real API is never instant. With instant replies, a session could stay `working` after its subagents had finished. */
const DELAY = 300
/** For `SLOW`: long enough to close the app before the reply. */
export const SLOW_DELAY = 5_000

const blocksOf = (message) => (typeof message?.content === 'string' ? [{ type: 'text', text: message.content }] : message?.content ?? [])
const textOf = (blocks) => blocks.map((b) => (b.type === 'text' ? b.text : '')).join('\n')

/** Claude shows this as a question to the user. */
const QUESTION = {
  question: 'Red or blue?', header: 'Colour', multiSelect: false,
  options: [{ label: 'Red', description: 'Pick red' }, { label: 'Blue', description: 'Pick blue' }]
}

/**
 * What to answer. The user's prompt says it: `RUN <command>` runs one, `ASK` asks a question, `FAIL` is refused,
 * `SLOW` gets its reply late, and `AGENT <prompt>` starts a subagent, whose own prompt works the same way.
 */
function choose({ tools = [], messages = [] }) {
  const last = blocksOf(messages.findLast((m) => m.role === 'user'))
  if (tools.length === 0) {
    // Claude asks a small model for titles, and after each turn for the session's state. See docs/FINDINGS.md.
    return textOf(last).includes('Current state:')
      ? { text: JSON.stringify({ state: 'done', detail: 'scripted', tempo: 'idle', output: {} }) }
      : { text: 'scripted title' }
  }
  if (last.some((b) => b.type === 'tool_result')) return { text: 'Scripted: finished.' }
  const [, word, rest] = /^(RUN|ASK|FAIL|SLOW|AGENT)\b ?(.*)$/m.exec(textOf(last)) ?? []
  if (word === 'FAIL') return { refused: true }
  if (word === 'SLOW') return { text: 'Scripted: slow.', delay: SLOW_DELAY }
  if (word === 'ASK') return { tool: 'AskUserQuestion', input: { questions: [QUESTION] } }
  if (word === 'AGENT') return { tool: 'Agent', input: { prompt: rest, description: `Scripted: ${rest}`, subagent_type: 'general-purpose' } }
  return word === 'RUN' ? { tool: 'Bash', input: { command: rest, description: 'Scripted command' } } : { text: 'Scripted: hello.' }
}

let count = 0

function stream(res, model, { text, tool, input }) {
  const id = ++count
  const usage = { input_tokens: 1, output_tokens: 1 }
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  send('message_start', { message: { id: `msg_${id}`, type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage } })
  send('content_block_start', { index: 0, content_block: tool ? { type: 'tool_use', id: `toolu_${id}`, name: tool, input: {} } : { type: 'text', text: '' } })
  send('content_block_delta', { index: 0, delta: tool ? { type: 'input_json_delta', partial_json: JSON.stringify(input) } : { type: 'text_delta', text } })
  send('content_block_stop', { index: 0 })
  send('message_delta', { delta: { stop_reason: tool ? 'tool_use' : 'end_turn', stop_sequence: null }, usage })
  send('message_stop', {})
  res.end()
}

function whole(res, model, { text }) {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({
    id: `msg_${++count}`, type: 'message', role: 'assistant', model, content: [{ type: 'text', text }],
    stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }
  }))
}

function refuse(res, status, type) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ type: 'error', error: { type, message: 'Refused by the stand-in API' } }))
}

/**
 * Listens on this computer only. `results` collects what the commands printed, as Claude reported it. `heard()` is
 * everything the user had said in the conversation that Claude sent last.
 */
export async function startApi() {
  const results = []
  let heard = ''
  const seen = new Set()
  const server = http.createServer(async (req, res) => {
    let body = ''
    for await (const part of req.setEncoding('utf8')) body += part
    if (req.method !== 'POST' || req.url.split('?')[0] !== '/v1/messages') {
      return refuse(res, 404, 'not_found_error')
    }
    const request = JSON.parse(body)
    // Every request repeats the whole conversation.
    for (const block of (request.messages ?? []).flatMap(blocksOf)) {
      if (block.type !== 'tool_result' || seen.has(block.tool_use_id)) continue
      seen.add(block.tool_use_id)
      results.push(typeof block.content === 'string' ? block.content : textOf(block.content ?? []))
    }
    if (request.tools?.length) heard = textOf((request.messages ?? []).filter((m) => m.role === 'user').flatMap(blocksOf))
    const reply = choose(request)
    await wait(reply.delay ?? DELAY)
    if (reply.refused) refuse(res, 400, 'invalid_request_error')
    else if (request.stream) stream(res, request.model, reply)
    else whole(res, request.model, reply)
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    results,
    heard: () => heard,
    close: () => new Promise((done) => { server.close(done); server.closeAllConnections() })
  }
}
