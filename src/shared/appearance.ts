/** The colours of the app. Every name becomes a CSS variable, such as `--bg`. */
export interface Colours {
  bg: string
  /** Cards, buttons and boxes. */
  raised: string
  hover: string
  line: string
  text: string
  muted: string
  /** The main button and ticked boxes, and the text on them. */
  accent: string
  'on-accent': string
  /** What the columns and states use. `running` also marks focus and colours the animations. */
  running: string
  attention: string
  done: string
  failed: string
  /** The second colour of the animations. Never used for text. */
  glow: string
}

const palette = (name: string, colours: Colours) => ({ name, colours })

/** The first is the one the app starts with. A test checks that text is readable in each. */
export const PALETTES = {
  slate: palette('Slate', {
    bg: '#1b212c', raised: '#262e3c', hover: '#2e3849', line: '#394356', text: '#edf0f5', muted: '#a5afc0',
    accent: '#83d6a1', 'on-accent': '#14201a', running: '#6cc4ee', attention: '#ffab6b', done: '#83d6a1', failed: '#ff8d85', glow: '#a78bfa'
  }),
  dark: palette('Dark', {
    bg: '#1a1513', raised: '#28201d', hover: '#332925', line: '#463832', text: '#f3ece7', muted: '#b9aaa1',
    accent: '#ef8a3d', 'on-accent': '#201206', running: '#74b8f2', attention: '#ffa04d', done: '#93cf8d', failed: '#ff8f85', glow: '#c084e8'
  }),
  'claude-dark': palette('Claude Dark', {
    bg: '#262624', raised: '#31302d', hover: '#3b3a36', line: '#4b4a45', text: '#f5f4ed', muted: '#bab7aa',
    accent: '#d97757', 'on-accent': '#1f1a17', running: '#86b8e0', attention: '#eba07f', done: '#a0c78d', failed: '#f2938b', glow: '#b79be0'
  }),
  'github-dimmed': palette('GitHub Dimmed', {
    bg: '#22272e', raised: '#2d333b', hover: '#373e47', line: '#444c56', text: '#d1d7e0', muted: '#a0acb8',
    accent: '#57ab5a', 'on-accent': '#0f1a10', running: '#6cb6ff', attention: '#f69d50', done: '#6bc46d', failed: '#ff938a', glow: '#b083f0'
  }),
  nord: palette('Nord', {
    bg: '#2e3440', raised: '#3b4252', hover: '#434c5e', line: '#55607a', text: '#eceff4', muted: '#bcc5d5',
    accent: '#88c0d0', 'on-accent': '#242933', running: '#88c0d0', attention: '#eab09b', done: '#a8c795', failed: '#f0a5ac', glow: '#b48ead'
  }),
  'catppuccin-macchiato': palette('Catppuccin Macchiato', {
    bg: '#24273a', raised: '#31354c', hover: '#3b4059', line: '#494d64', text: '#cad3f5', muted: '#a8b0d0',
    accent: '#c6a0f6', 'on-accent': '#1e2030', running: '#8aadf4', attention: '#f5a97f', done: '#a6da95', failed: '#f29aa9', glow: '#c6a0f6'
  }),
  'everforest-dark': palette('Everforest Dark', {
    bg: '#2d353b', raised: '#374247', hover: '#414d52', line: '#4f5b58', text: '#dfd3b8', muted: '#b3bcb3',
    accent: '#a7c080', 'on-accent': '#232a2e', running: '#86c3bb', attention: '#edaa8b', done: '#a7c080', failed: '#f2a0a1', glow: '#d699b6'
  })
}
export type PaletteId = keyof typeof PALETTES

export const ANIMATIONS = {
  comet: 'Comet',
  tide: 'Tide',
  aurora: 'Aurora',
  prism: 'Prism',
  ripple: 'Ripple',
  equalizer: 'Equalizer',
  starfield: 'Starfield',
  bubbles: 'Bubbles',
  helix: 'Helix',
  neon: 'Neon',
  none: 'None'
}
export type AnimationId = keyof typeof ANIMATIONS

const ids = <Id extends string>(list: Record<Id, unknown>) => Object.keys(list) as Id[]
export const PALETTE_IDS = ids(PALETTES)
export const ANIMATION_IDS = ids(ANIMATIONS)
/** What can come up by itself. */
const ROTATING: AnimationId[] = ANIMATION_IDS.filter((id) => id !== 'none')

export interface Appearance {
  palette: PaletteId
  /** On the session cards. It moves only on those that are working. */
  animation: AnimationId
  /** Whether another animation comes by itself each day. */
  rotate: boolean
}

/** What is saved. */
export interface SavedAppearance extends Appearance {
  /** The day the animation is for, as `dayOf` writes it. Empty before the first. */
  day: string
  /** The animations of this round so far. Each comes once before one comes again. */
  shown: AnimationId[]
}

export const FIRST_APPEARANCE: SavedAppearance = { palette: 'slate', animation: 'comet', rotate: true, day: '', shown: [] }

/** The day on the user's own clock, so that it changes at their midnight. */
export const dayOf = (date: Date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`

/** Moves on to another animation if this is a new day. Otherwise returns the same object. */
export function onDay(now: SavedAppearance, day: string, random = Math.random): SavedAppearance {
  if (!now.rotate || now.day === day) return now
  const others = ROTATING.filter((id) => id !== now.animation)
  const left = others.filter((id) => !now.shown.includes(id))
  const from = left.length ? left : others
  const animation = from[Math.floor(random() * from.length)]!
  return { ...now, animation, day, shown: left.length ? [...now.shown, animation] : [animation] }
}

/** Applies what the user chose. An animation they chose stays for the rest of the day, or for good if none come by themselves. */
export function withChoice(now: SavedAppearance, choice: Partial<Appearance>, day: string): SavedAppearance {
  const next = { ...now, ...choice }
  if (choice.animation === undefined && choice.rotate === undefined) return next
  const counts = ROTATING.includes(next.animation) && !now.shown.includes(next.animation)
  return { ...next, day, shown: counts ? [...now.shown, next.animation] : now.shown }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isOneOf = <Id extends string>(list: Id[], value: unknown): value is Id => list.includes(value as Id)

/** The parts of a value that can be used. */
export function readChoice(value: unknown): Partial<Appearance> {
  if (!isObject(value)) return {}
  return {
    ...(isOneOf(PALETTE_IDS, value.palette) && { palette: value.palette }),
    ...(isOneOf(ANIMATION_IDS, value.animation) && { animation: value.animation }),
    ...(typeof value.rotate === 'boolean' && { rotate: value.rotate })
  }
}

/** Anything missing or damaged gets its first value. */
export function readSaved(value: unknown): SavedAppearance {
  const saved = isObject(value) ? value : {}
  return {
    ...FIRST_APPEARANCE,
    ...readChoice(saved),
    ...(typeof saved.day === 'string' && { day: saved.day }),
    ...(Array.isArray(saved.shown) && { shown: saved.shown.filter((id) => isOneOf(ROTATING, id)) })
  }
}
