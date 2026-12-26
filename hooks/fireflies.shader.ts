// Fireflies, drawn as the themes-for-claude ASCII scene was: tall grass of glyphs along the bottom and eighteen
// fireflies wandering and blinking over it, each a lit tile with a soft glow, on a 14-point character grid.
//
// `cells` works out the scene once per grid cell, `glow` sums the fireflies' halos once per cell too (a linear
// buffer, so it reads back smooth), and `picture` only looks up each pixel's cell and draws its glyph from a
// 5 x 7 bitmap.
import {
  abs, buffer, clamp, composer, cos, floor, int, length, max, min, mod, picture, pow, px, range,
  shader, sin, size, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const C = 14
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0 S, 1 t, 2 %, 3 ;, 4 :, 5 X, 6 ., 7 ', 8 ,, 9 o
const GLYPHS = table([
  [476686, 1582], [271304, 8486], [845892, 8563], [12672, 12424], [12672, 12672], [574788, 10801], [0, 396],
  [135424, 0], [0, 12424], [465, 17966],
], 'int')
// the grass is drawn with S X t % S
const GRASS = table([0, 5, 1, 2, 0])

// What a cell holds, kept in `cells` as kind / 16. Each kind has its own colors in `picture`.
const BLADE = 1, FLY = 2, SPARKLE = 3

const FLIES = 18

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

// Where firefly i is: x, y the top left of its 3 x 3 art in whole cells counted from the top, z how lit it is
// (0 to 1), w its blink brightness before the clamp that keeps a faint floor under it.
const flyAt = (i: number, t: number, cols: number, rows: number): vec4 => {
  const b = clamp(sin(t * (0.6 + 0.5 * hash(i, 5, 0)) + i * 3) * 1.4 - 0.2, 0, 1)
  const x = hash(i, 1, 0) * cols + sin(t * 0.2 * (1 + hash(i, 2, 0)) + i) * 6 - 1
  const y = rows * (0.08 + 0.65 * hash(i, 3, 0)) + cos(t * 0.17 * (1 + hash(i, 4, 0)) + i * 2) * 3.5 - 1
  return vec4(floor(x + 0.5), floor(y + 0.5), 0.12 + 0.88 * b, b)
}

const cells: Buffer = buffer({ scale: 1 / C, filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = size.x / C, rows = size.y / C
  // the grid is counted from the top, as the old scene's was; r counts up from the bottom edge
  const x = p.cell.x, y = floor(rows) - p.cell.y, r = p.cell.y
  let kind = 0, a = 0, g = 0

  // grass: ragged blades 2 to 9 cells tall, brighter at the root
  const h = 2 + floor(pow(hash(x, 7, 0), 2) * 8)
  if (r < h && !(r > 0 && hash(x, y, 8) > 0.75)) {
    kind = BLADE
    a = 0.5 + 0.45 * (h - 1 - r) / h
    g = GRASS.at(pick(x, y, t * 0.5, 5))
  }

  // fireflies, later ones over earlier ones
  for (const i of range(FLIES)) {
    const f = flyAt(i, t, cols, rows)
    const gx = x - f.x, gy = y - f.y
    if (gx >= 0 && gx < 3 && gy >= 0 && gy < 3) {
      const m = mod(i, 3)
      if (gx === 1 && gy === 1) {
        kind = FLY
        a = f.z
        g = pick(gx + i * 997, gy, t, 6)
      } else {
        let sym = -1
        if (m === 0 && gx === 0 && gy === 0) sym = 4
        if (m === 0 && gx === 2 && gy === 2) sym = 9
        if (m === 1 && gx === 2 && gy === 0) sym = 7
        if (m === 2 && gx === 0 && gy === 2) sym = 7
        if (m === 2 && gx === 2 && gy === 2) sym = 4
        if (sym >= 0) {
          kind = SPARKLE
          a = f.z * (sym === 9 ? 0.4 : 0.55)
          g = sym
        }
      }
    }
  }
  return vec4(kind / 16, clamp(a, 0, 1), g / 16, 1)
})

// The fireflies' halos summed, 3.4 cells across, already dimmed over the chat column.
const halos: Buffer = buffer({ scale: 1 / C, filter: 'linear' }, p => {
  const t = sceneTime()
  const cols = size.x / C, rows = size.y / C
  const x = p.cell.x + 0.5, y = floor(rows) - p.cell.y + 0.5
  let sum = 0
  for (const i of range(FLIES)) {
    const f = flyAt(i, t, cols, rows)
    const cx = f.x + 1.5, cy = f.y + 1.5
    const lit = clamp(1 - length(vec2(x - cx, y - cy)) / 3.4, 0, 1)
    sum += lit * (0.18 + 0.3 * f.w) * keepAt(cx * C)
  }
  return vec4(clamp(sum, 0, 1), 0, 0, 1)
})

const fgOf = (kind: number): vec3 => {
  if (kind === BLADE) return vec3(0.31, 0.722, 0.361)
  if (kind === FLY) return vec3(0.173, 0.2, 0.031)
  return vec3(0.914, 0.961, 0.478)
}

// Lays one cell's glyph, and its rounded tile for a firefly, over `col`.
const lay = (local: vec2, kind: number, g: number, a: number, col: vec4): vec4 => {
  let out = col
  if (kind === FLY) {
    const q = max(abs(local - 7) - 2, 0)
    const cover = clamp(0.5 - (length(q) - 3) / px, 0, 1) * a
    out = vec4(vec4(vec3(0.914, 0.961, 0.478) * cover, cover) + out * (1 - cover))
  }
  // the glyph, 6 x 8.4 points, centred
  const B = 1.2
  const gx = floor((local.x - 4) / B), gy = floor((11.2 - local.y) / B)
  if (gx >= 0 && gx < 5 && gy >= 0 && gy < 7) {
    const rows = GLYPHS.at(g)
    const bits = gy < 4 ? rows[0] >> int((3 - gy) * 5 + 4 - gx) : rows[1] >> int((6 - gy) * 5 + 4 - gx)
    const on = unsigned(bits & 1) * a
    out = vec4(vec4(fgOf(kind) * on, on) + out * (1 - on))
  }
  return out
}

const out = picture(p => {
  const cell = vec2(floor(p.point / C))
  const local = vec2(p.point - cell * C)
  const d = cells.at(cell)
  const kind = floor(d.x * 16 + 0.5), g = floor(d.z * 16 + 0.5)
  const a = d.y * keepAt((cell.x + 0.5) * C)

  // the faint grid
  let col = vec4(vec4(0.627, 0.706, 1, 1) * 0.05 * max(local.x < px ? 1 : 0, local.y < px ? 1 : 0))

  // the grass lies under the fireflies' glow, the fireflies themselves over it
  if (kind === BLADE && a > 0.01) col = lay(local, kind, g, a, col)
  const ga = halos.sample(p.point / (halos.size * C)).x * 0.8
  col = vec4(vec4(vec3(0.812, 0.91, 0.416) * ga, ga) + col * (1 - ga))
  if (kind > 1.5 && a > 0.01) col = lay(local, kind, g, a, col)
  return col
})

export default shader({ fps: 30, passes: [cells, halos, out] })
