const xterm = new Terminal({ fontFamily: 'Cascadia Mono, Consolas, monospace', fontSize: 14, theme: { background: '#1e2430' } })
const fit = new FitAddon.FitAddon()
xterm.loadAddon(fit)
xterm.open(document.getElementById('t'))
fit.fit()
xterm.focus()

const size = () => ({ cols: xterm.cols, rows: xterm.rows })
window.term.onData((d) => xterm.write(d))
xterm.onData((d) => window.term.input(d))
window.addEventListener('resize', () => { fit.fit(); window.term.resize(size()) })
window.term.start(size())

window.readScreen = () => {
  const b = xterm.buffer.active
  return Array.from({ length: xterm.rows }, (_, i) => b.getLine(b.viewportY + i)?.translateToString(true) ?? '').join('\n')
}
