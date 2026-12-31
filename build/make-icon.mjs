// Draws icon.ico from icon.svg. Run it with `npx electron build/make-icon.mjs` after changing the drawing.
import { readFileSync, writeFileSync } from 'node:fs'
import { app, BrowserWindow } from 'electron'

const SIZES = [16, 24, 32, 48, 64, 128, 256]
const at = (name) => new URL(name, import.meta.url)

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false })
  await win.loadURL('about:blank')
  const svg = `data:image/svg+xml;base64,${readFileSync(at('icon.svg')).toString('base64')}`
  const images = await win.webContents.executeJavaScript(`(async () => {
    const image = new Image()
    image.src = ${JSON.stringify(svg)}
    await image.decode()
    return ${JSON.stringify(SIZES)}.map((size) => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      canvas.getContext('2d').drawImage(image, 0, 0, size, size)
      return canvas.toDataURL('image/png').split(',')[1]
    })
  })()`)
  const pngs = images.map((png) => Buffer.from(png, 'base64'))
  const header = Buffer.alloc(6 + 16 * pngs.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(pngs.length, 4)
  let offset = header.length
  pngs.forEach((png, i) => {
    const entry = 6 + 16 * i
    // 256 is written as 0.
    header.writeUInt8(SIZES[i] % 256, entry)
    header.writeUInt8(SIZES[i] % 256, entry + 1)
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(png.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    offset += png.length
  })
  writeFileSync(at('icon.ico'), Buffer.concat([header, ...pngs]))
  app.quit()
})
