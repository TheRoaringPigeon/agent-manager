import { describe, expect, it } from 'vitest'
import { dayOf, FIRST_APPEARANCE, onDay, PALETTES, readChoice, readSaved, withChoice, type Colours } from './appearance'

/** How well two colours can be told apart, from 1 to 21, as WCAG defines it. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y)
  return (high! + 0.05) / (low! + 0.05)
}

describe('palettes', () => {
  it.each(Object.values(PALETTES))('$name has readable text', ({ colours }) => {
    const onBoth: (keyof Colours)[] = ['text', 'muted', 'running', 'attention', 'done', 'failed']
    for (const name of onBoth) {
      for (const behind of ['bg', 'raised'] as const) expect(contrast(colours[name], colours[behind]), `${name} on ${behind}`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(colours['on-accent'], colours.accent)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('the animation of the day', () => {
  it('changes once a day, and each comes once before one comes again', () => {
    for (let run = 0; run < 50; run++) {
      let now = FIRST_APPEARANCE
      const seen: string[] = []
      for (let day = 1; day <= 20; day++) {
        const next = onDay(now, `day ${day}`)
        expect(next.animation).not.toBe(now.animation)
        expect(onDay(next, `day ${day}`)).toBe(next)
        seen.push(next.animation)
        now = next
      }
      // The first round cannot start with the one the app starts with, but still has all ten.
      expect(new Set(seen.slice(0, 10)).size).toBe(10)
      expect(new Set(seen.slice(10)).size).toBe(10)
      expect(seen).not.toContain('none')
    }
  })

  it('stays as chosen for the rest of the day, and counts as shown', () => {
    const chosen = withChoice(onDay(FIRST_APPEARANCE, 'mon'), { animation: 'helix' }, 'mon')
    expect(onDay(chosen, 'mon').animation).toBe('helix')
    expect(chosen.shown).toContain('helix')
    expect(onDay(chosen, 'tue').animation).not.toBe('helix')
  })

  it('comes back the day after None was chosen', () => {
    const none = withChoice(FIRST_APPEARANCE, { animation: 'none' }, 'mon')
    expect(onDay(none, 'mon').animation).toBe('none')
    expect(onDay(none, 'tue').animation).not.toBe('none')
  })

  it('stays for good if none come by themselves, and for today once they do again', () => {
    const fixed = withChoice(FIRST_APPEARANCE, { animation: 'tide', rotate: false }, 'mon')
    expect(onDay(fixed, 'fri')).toBe(fixed)
    const again = withChoice(fixed, { rotate: true }, 'fri')
    expect(onDay(again, 'fri').animation).toBe('tide')
    expect(onDay(again, 'sat').animation).not.toBe('tide')
  })

  it('is not held back by choosing colours', () => {
    const chosen = withChoice({ ...FIRST_APPEARANCE, day: 'mon' }, { palette: 'nord' }, 'tue')
    expect(chosen).toMatchObject({ palette: 'nord', day: 'mon' })
  })

  it('follows the local date', () => {
    expect(dayOf(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
    expect(dayOf(new Date(2027, 0, 1, 0, 0))).toBe('2027-1-1')
  })
})

describe('reading a choice', () => {
  it('keeps only what is known', () => {
    expect(readChoice({ palette: 'nord', animation: 'toString', rotate: 1, other: 1 })).toEqual({ palette: 'nord' })
    expect(readChoice(null)).toEqual({})
  })

  it('replaces what is damaged in a saved one', () => {
    expect(readSaved(undefined)).toEqual(FIRST_APPEARANCE)
    expect(readSaved({ palette: 'x', animation: 'none', rotate: false, day: 4, shown: ['tide', 'none', 7] }))
      .toEqual({ ...FIRST_APPEARANCE, animation: 'none', rotate: false, shown: ['tide'] })
  })

})
