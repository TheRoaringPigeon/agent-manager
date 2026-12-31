import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { inView, readPlace } from './windowPlace'

const left = { x: 0, y: 0, width: 1920, height: 1032 }
const right = { x: 1920, y: 0, width: 1536, height: 816 }

describe('inView', () => {
  it.each([
    ['on the second monitor', { x: 2050, y: 100, width: 900, height: 600 }],
    ['across both', { x: 1500, y: 100, width: 1000, height: 700 }],
    ['partly past the left edge', { x: -500, y: 200, width: 1000, height: 700 }],
    ['partly below the bottom', { x: 100, y: 900, width: 1000, height: 700 }]
  ])('leaves a window alone that is %s', (_where, bounds) => {
    expect(inView(bounds, [left, right])).toEqual(bounds)
  })

  it.each([
    ['on a monitor that is gone', { x: 2050, y: 100, width: 900, height: 600 }],
    ['almost completely past the edge', { x: 1900, y: 100, width: 900, height: 600 }],
    ['with its title bar above the top', { x: 100, y: -200, width: 900, height: 600 }],
    ['with its title bar below the bottom', { x: 100, y: 1020, width: 900, height: 600 }]
  ])('centers a window that is %s', (_where, bounds) => {
    expect(inView(bounds, [left])).toEqual({ x: 510, y: 216, width: 900, height: 600 })
  })

  it('makes a window fit if the monitor left is smaller', () => {
    expect(inView({ x: -3000, y: 0, width: 2500, height: 1400 }, [right])).toEqual(right)
  })
})

describe('readPlace', () => {
  let folder: string
  let file: string
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'place-test-'))
    file = join(folder, 'window.json')
  })
  afterEach(() => rmSync(folder, { recursive: true }))

  it('reads a saved place', () => {
    const place = { bounds: { x: -5, y: 10, width: 900, height: 600 }, maximized: true }
    writeFileSync(file, JSON.stringify(place))
    expect(readPlace(file)).toEqual(place)
  })

  it('has none without a file', () => {
    expect(readPlace(null)).toBeNull()
    expect(readPlace(file)).toBeNull()
  })

  it.each([
    '', 'null', '[]', '{"bounds":null}',
    '{"bounds":{"x":1,"y":1,"width":900}}',
    '{"bounds":{"x":1,"y":"1","width":900,"height":600}}',
    '{"bounds":{"x":1.5,"y":1,"width":900,"height":600}}',
    '{"bounds":{"x":1,"y":1,"width":0,"height":600}}'
  ])('has none if the file holds %j', (content) => {
    writeFileSync(file, content)
    expect(readPlace(file)).toBeNull()
  })
})
