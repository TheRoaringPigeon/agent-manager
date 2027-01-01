import { memo, type CSSProperties, type ReactNode } from 'react'
import type { AnimationId } from '../../shared/appearance'
import './art.css'

/** `count` pieces that differ in `--at` and `--nth`, spread evenly but not in order, so that no pattern shows. */
const pieces = (count: number) => Array.from({ length: count }, (_, i) => {
  const spread = (step: number) => ((i + 1) * step) % 1
  return <i key={i} style={{ '--at': spread(0.618), '--nth': spread(0.414), '--size': spread(0.732) } as CSSProperties} />
})

/** A wave that repeats every 100 units, so that moving it by one repeat shows no jump. */
function wave(height: number, middle: number, width = 400): string {
  let path = `M0 ${middle}`
  for (let x = 0; x < width; x += 100) path += ` C${x + 18} ${middle - height} ${x + 32} ${middle - height} ${x + 50} ${middle} S${x + 82} ${middle + height} ${x + 100} ${middle}`
  return path
}

// Twice as wide as the card, which shows two of the four repeats.
const Waves = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 400 60" preserveAspectRatio="none">{children}</svg>

/** The middle of a helix's strands is 30, and they are 24 tall at most. The rungs join them. */
const RUNGS = Array.from({ length: 40 }, (_, i) => i * 10 + 5)
const strand = (x: number) => 19 * Math.sin((x / 100) * 2 * Math.PI)

const ART: Record<AnimationId, ReactNode> = {
  comet: <><i /><b /></>,
  tide: <><Waves><path d={`${wave(7, 30)} V60 H0 Z`} /></Waves><Waves><path d={`${wave(5, 36)} V60 H0 Z`} /></Waves></>,
  aurora: <><i /><i /><i /></>,
  prism: <i />,
  ripple: pieces(5),
  equalizer: pieces(18),
  starfield: <><b />{pieces(22)}</>,
  bubbles: pieces(9),
  helix: (
    <Waves>
      {RUNGS.map((x) => <line key={x} x1={x} x2={x} y1={30 - strand(x)} y2={30 + strand(x)} />)}
      <path d={wave(26, 30)} /><path d={wave(-26, 30)} />
    </Waves>
  ),
  neon: <><i /><i /></>,
  none: null
}

/** Decorates the box it is in, behind the text. Standing still it shows one moment of the animation. */
export const Art = memo(function Art({ animation, moving }: { animation: AnimationId; moving: boolean }) {
  if (animation === 'none') return null
  return <div className={`art art-${animation}${moving ? ' moving' : ''}`} aria-hidden="true">{ART[animation]}</div>
})
