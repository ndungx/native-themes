// Jellyfish, drawn as the themes-for-claude ASCII scene was: four jellyfish of tiles rising through deep water
// with pulsing bells and trailing tentacles, a big arc of light with moving beads in the top left, and small
// bubbles rising, on a 14-point character grid.
//
// Two passes keep it light. `cells` works out the scene once per grid cell, and `picture` only looks up each
// pixel's cell and draws its glyph from a 5 x 7 bitmap.
import {
  abs, atan, buffer, clamp, composer, floor, int, length, max, min, mix, mod, picture, px, range,
  shader, sin, size, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const C = 14
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0 S, 1 t, 2 %, 3 ;, 4 :, 5 X, 6 ., 7 ', 8 ,, 9 o, 10 ~
const GLYPHS = table([
  [476686, 1582], [271304, 8486], [845892, 8563], [12672, 12424], [12672, 12672], [574788, 10801], [0, 396],
  [135424, 0], [0, 12424], [465, 17966], [277, 2048],
], 'int')

// Each jellyfish: x as a fraction of the width, cells risen a second, how solid it is.
const JELLIES = table([[0.25, 0.6, 0.7], [0.82, 0.9, 0.95], [0.06, 0.75, 0.9], [0.55, 1.1, 0.6]])
const JELLY_COLORS = table([
  [0.604, 0.498, 0.878], [0.937, 0.561, 0.388], [0.925, 0.573, 0.776], [0.498, 0.706, 0.937],
])

// What a cell holds, kept in `cells` as kind / 32: 1 the arc's beads, 2 its fainter outer ring, 3 a bubble, and
// from 4 on a jellyfish's parts, six to each jellyfish: bell, highlight, rim, collar, tentacle, bead.
const BEAD = 1, RING = 2, BUBBLE = 3, FIRST = 4
const BELL = 0, HILITE = 1, RIM = 2, COLLAR = 3, STRAND = 4, TIP = 5

const hash = (a: number, b: number, c: number): number => {
  let h = int(a) * 374761393 ^ int(b) * 668265263 ^ int(c) * 1442695041
  h = int(h ^ (h >>> 13)) * 1274126177
  return unsigned(h ^ (h >>> 16)) / 4294967296
}

const sceneTime = (): number => time * v.speed * (1 - still)

// a tile's glyph changes a little over once a second, each cell on its own beat
const pick = (sx: number, sy: number, t: number, n: number): number =>
  floor(hash(sx, sy, floor(t * 1.2 + hash(sy, sx, 0) * 7)) * n)

// how much of the scene shows over the chat column: a quarter, so the words stay easy to read
const keepAt = (x: number): number => {
  const inside = min(x - composer.x * size.x, composer.z * size.x - x)
  return 1 - 0.75 * clamp((inside + C) / (3 * C), 0, 1)
}

// A jellyfish's art is 13 x 22 cells. Which part (0 none, else 1 + the part) is at column gx, row gy while its
// bell is open (phase 0) or squeezed (phase 1). Tentacles are strands every other column, 16 cells long, with
// gaps and beads that stay put.
const partAt = (gx: number, gy: number, phase: number): number => {
  let part = 0
  if (gy === 0) {
    if (phase === 0 ? gx >= 3 && gx <= 9 : gx >= 4 && gx <= 8) part = 1 + BELL
  } else if (gy === 1) {
    if (phase === 0 ? gx >= 1 && gx <= 11 : gx >= 2 && gx <= 10) part = 1 + BELL
  } else if (gy === 2) {
    if (gx >= 1 && gx <= 11) part = 1 + (gx === 3 || gx === 9 ? HILITE : BELL)
  } else if (gy === 3) {
    if (phase === 0 ? gx >= 1 && gx <= 11 : gx <= 12) part = 1 + RIM
  } else if (gy === 4) {
    if (gx >= 3 && gx <= 9) part = 1 + COLLAR
  } else if (gy <= 20 && gx >= 1 && gx <= 11 && mod(gx, 2) === 1) {
    const r = hash((gx - 1) / 2, gy - 5, 7)
    if (r >= 0.18) part = 1 + (r < 0.42 ? TIP : STRAND)
  }
  return part
}

const cells: Buffer = buffer({ scale: 1 / C, filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = size.x / C, rows = size.y / C
  // the grid is counted from the top, as the old scene's was
  const x = p.cell.x, y = floor(rows) - p.cell.y
  let kind = 0, a = 0, g = 0

  // bubbles rising
  if (hash(x, floor(y + t * 0.6), 11) < 0.01) {
    kind = BUBBLE
    a = 0.35
    g = 6
  }
  // the arc: a circle centred above and left of the window, a bead in every third cell along it, travelling
  const cx = -cols * 0.15, cy = -rows * 0.35, R = rows * 0.75 + cols * 0.1
  const d = length(vec2(x - cx, y - cy))
  if (abs(d - R - 1.6) < 0.55 && hash(x, y, 71) < 0.4) {
    kind = RING
    a = 0.35
    g = 10
  }
  if (abs(d - R) < 0.55 && mod(atan(y - cy, x - cx) * R - t * 3, 3) < 1) {
    kind = BEAD
    a = 0.55
    g = 9
  }

  // the jellyfish, later ones over earlier ones
  const rowsI = floor(rows + 0.999)
  const span = rowsI + 34
  for (const i of range(4)) {
    const j = JELLIES.at(i)
    const ox = floor(j.x * cols + sin(t * 0.35 + i) * 2.5 - 6.5 + 0.5)
    const oy = floor(rowsI + 4 - mod(t * j.y + i * span / 4, span) + 0.5)
    const gx = x - ox, gy = y - oy
    if (gx >= 0 && gx < 13 && gy >= 0 && gy < 22) {
      const part = partAt(gx, gy, mod(floor(t * 1.1 + i * 0.5), 2))
      if (part > 0) {
        const k = part - 1
        kind = FIRST + i * 6 + k
        // the strand tiles are the lightest, the beads have no tile
        a = j.z * (k === BELL ? 0.72 : k === HILITE ? 0.85 : k === RIM ? 0.78 : k === COLLAR ? 0.6 : k === STRAND ? 0.62 : 0.5)
        g = k === TIP ? 9 : pick(gx + i * 997, gy, t, 6)
      }
    }
  }
  return vec4(kind / 32, clamp(a, 0, 1), g / 16, 1)
})

// A jellyfish colour, lightened (k > 0) or darkened (k < 0) by that fraction.
const shade = (c: vec3, k: number): vec3 => mix(c, k > 0 ? vec3(1) : vec3(0), abs(k))

const out = picture(p => {
  const cell = vec2(floor(p.point / C))
  const local = vec2(p.point - cell * C)
  const d = cells.at(cell)
  const kind = floor(d.x * 32 + 0.5), g = floor(d.z * 16 + 0.5)
  const a = d.y * keepAt((cell.x + 0.5) * C)

  // the faint grid
  let col = vec4(vec4(0.627, 0.706, 1, 1) * 0.05 * max(local.x < px ? 1 : 0, local.y < px ? 1 : 0))

  if (kind > 0.5 && a > 0.01) {
    let fg = vec3(0.859, 0.91, 0.984)
    let bg = vec3(0)
    let tile = 0
    if (kind === RING || kind === BUBBLE) fg = vec3(0.612, 0.784, 1)
    if (kind >= FIRST) {
      const i = floor((kind - FIRST) / 6), k = kind - FIRST - i * 6
      const c = JELLY_COLORS.at(i)
      // every part but the bead is a tile
      if (k !== TIP) tile = 1
      if (k === BELL || k === STRAND) { bg = c; fg = shade(c, -0.6) }
      if (k === HILITE) { bg = shade(c, 0.55); fg = c }
      if (k === RIM) { bg = shade(c, 0.15); fg = shade(c, -0.6) }
      if (k === COLLAR) { bg = shade(c, -0.15); fg = shade(c, -0.65) }
      if (k === TIP) fg = shade(c, 0.3)
    }
    // a tile: a rounded square inset 2 points
    if (tile > 0) {
      const q = max(abs(local - 7) - 2, 0)
      const cover = clamp(0.5 - (length(q) - 3) / px, 0, 1) * a
      col = vec4(vec4(bg * cover, cover) + col * (1 - cover))
    }
    // the glyph, 6 x 8.4 points, centred
    const B = 1.2
    const gx = floor((local.x - 4) / B), gy = floor((11.2 - local.y) / B)
    if (gx >= 0 && gx < 5 && gy >= 0 && gy < 7) {
      const rows = GLYPHS.at(g)
      const bits = gy < 4 ? rows[0] >> int((3 - gy) * 5 + 4 - gx) : rows[1] >> int((6 - gy) * 5 + 4 - gx)
      const on = unsigned(bits & 1) * a
      col = vec4(vec4(fg * on, on) + col * (1 - on))
    }
  }
  return col
})

export default shader({ fps: 30, passes: [cells, out] })
