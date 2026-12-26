// Clawd, drawn as the themes-for-claude ASCII scene was: a turning orange spark of tiles and rays with a warm
// glow, drifting embers and faint code characters, and a small Clawd pacing back and forth along the bottom,
// on a 14-point character grid.
//
// Two passes keep it light. `cells` works out the scene once per grid cell, and `picture` only looks up each
// pixel's cell and draws its glyph from a 5 x 7 bitmap. The glow is the one thing drawn per pixel.
import {
  PI, abs, atan, buffer, clamp, composer, cos, floor, int, length, max, min, mod, picture, pow, px, range,
  shader, sin, size, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const C = 14
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0 S, 1 t, 2 %, 3 ;, 4 :, 5 X, 6 ., 7 ', 8 ,, 9 o, then the code characters 10 < 11 > 12 ( 13 ) 14 = 15 $ 16 / 17 *
const GLYPHS = table([
  [476686, 1582], [271304, 8486], [845892, 8563], [12672, 12424], [12672, 12672], [574788, 10801], [0, 396],
  [135424, 0], [0, 12424], [465, 17966], [69904, 8322], [266305, 2184], [69896, 8322], [266306, 2184],
  [992, 31744], [147086, 6084], [33860, 8720], [21983, 15008],
], 'int')
// the loose set, ".:',o", that halos are drawn with
const LOOSE = table([6, 4, 7, 8, 9])

// What a cell holds, kept in `cells` as kind / 16. Each kind has its own colors in `picture`.
const SPARK = 1, HALO = 2, EMBER = 3, CODE = 4, BODY = 5, EYE = 6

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

// The spark sits in the top right, in the room right of the chat column; on a narrow window it shrinks to
// fit there rather than slide under the words. x, y: its centre in cells counted from the top; z: its scale.
const sparkAt = (cols: number, rows: number): vec3 => {
  const room = cols - composer.z * cols
  const s = clamp((room - 2) / 28, 0.3, 1)
  const cx = clamp(cols * 0.8, composer.z * cols + 13 * s + 1, cols - 13 * s - 1)
  return vec3(cx, rows * 0.3, s)
}

const cells: Buffer = buffer({ scale: 1 / C, filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = size.x / C, rows = size.y / C
  // the grid is counted from the top, as the old scene's was
  const x = p.cell.x, y = floor(rows) - p.cell.y
  let kind = 0, a = 0, g = 0

  // faint code characters
  const s = hash(x, y, 13)
  if (s < 0.008) {
    kind = CODE
    a = 0.15 + 0.3 * (0.5 + 0.5 * sin(t * 1.3 + s * 900))
    g = 10 + mod(floor(s * 1000), 8)
  }
  // embers rising
  if (hash(x, floor(y + t * 1.2), 11) < 0.006) {
    kind = EMBER
    a = 0.5
    g = 6
  }

  // the spark: four samples a cell against a core and eleven slowly turning rays
  const sp = sparkAt(cols, rows)
  const sc = sp.z
  if (length(vec2(x + 0.5 - sp.x, y + 0.5 - sp.y)) < 14 * sc + 3) {
    let cover = 0, glow = 0
    for (const q of range(4)) {
      const ddx = x + mod(q, 2) * 0.5 + 0.25 - sp.x, ddy = y + floor(q / 2) * 0.5 + 0.25 - sp.y
      const r = length(vec2(ddx, ddy)), ang = atan(ddy, ddx)
      let hit = 0
      if (r <= 1.2) hit = 1
      else {
        for (const k of range(11)) {
          let da = mod(abs(ang - (k * PI * 2 / 11 + t * 0.04)), PI * 2)
          da = min(da, PI * 2 - da)
          if (da < PI / 2) {
            const len = (6.5 + 5 * hash(k, 1, 0) + sin(t * 1.4 + k) * 0.7) * sc
            const along = r * cos(da), off = r * sin(da)
            if (along <= len && off <= 0.35 + 0.55 * pow(1 - along / len, 0.7)) hit = 1
            if (along <= len + 1.2 && off <= 1.6) glow = 1
          }
        }
      }
      cover += hit
    }
    if (cover >= 2) {
      kind = SPARK
      a = (0.55 + 0.1 * cover) * (1 - 0.35 * min(1, length(vec2(x + 0.5 - sp.x, y + 0.5 - sp.y)) / (12 * sc)))
      g = pick(x, y, t, 6)
    } else if (glow > 0) {
      // a glowing cell never shows an ember or a code character
      kind = 0
      if (hash(x, y, 3) < 0.3) {
        kind = HALO
        a = 0.25
        g = LOOSE.at(pick(x, y, t, 5))
      }
    }
  }

  // Clawd paces between 20% and 90% of the width and back, flipping his legs
  const lo = cols * 0.2, hi = cols * 0.9 - 9
  const pp = mod(t * 2.2 / (hi - lo), 2)
  const ox = floor(lo + (hi - lo) * (pp < 1 ? pp : 2 - pp) + 0.5)
  const oy = floor(rows + 0.999) - 8
  const gx = x - ox, gy = y - oy
  if (gx >= 0 && gx < 9 && gy >= 0 && gy < 5) {
    let body = 0
    if (gy === 0 || gy === 3) body = gx >= 1 && gx <= 7 ? 1 : 0
    else if (gy === 1) body = gx >= 1 && gx <= 7 ? 1 : 0
    else if (gy === 2) body = 1
    else if (mod(floor(t * 2), 2) === 0) body = mod(gx, 2) === 1 ? 1 : 0
    else body = mod(gx, 2) === 0 && gx < 8 ? 1 : 0
    if (body > 0) {
      kind = gy === 1 && (gx === 2 || gx === 6) ? EYE : BODY
      a = 0.95
      g = pick(gx + 997, gy, t, 6)
    }
  }
  return vec4(kind / 16, clamp(a, 0, 1), g / 32, 1)
})

const fgOf = (kind: number): vec3 => {
  if (kind === SPARK || kind === BODY) return vec3(0.231, 0.114, 0.071)
  if (kind === HALO || kind === EMBER) return vec3(0.914, 0.627, 0.514)
  return vec3(0.851, 0.467, 0.341)
}
const bgOf = (kind: number): vec3 => (kind === EYE ? vec3(0.165, 0.102, 0.078) : vec3(0.851, 0.467, 0.341))

const out = picture(p => {
  const cell = vec2(floor(p.point / C))
  const local = vec2(p.point - cell * C)
  const d = cells.at(cell)
  const kind = floor(d.x * 16 + 0.5), g = floor(d.z * 32 + 0.5)
  const keep = keepAt((cell.x + 0.5) * C)
  // the spark's tiles hold at 60% over the chat column
  const a = d.y * (kind === SPARK ? max(0.6, keep) : keep)

  // the faint grid
  let col = vec4(vec4(0.627, 0.706, 1, 1) * 0.05 * max(local.x < px ? 1 : 0, local.y < px ? 1 : 0))

  if (kind > 0.5 && a > 0.01) {
    // a tile: a rounded square inset 2 points
    if (kind === SPARK || kind === BODY || kind === EYE) {
      const q = max(abs(local - 7) - 2, 0)
      const cover = clamp(0.5 - (length(q) - 3) / px, 0, 1) * a
      col = vec4(vec4(bgOf(kind) * cover, cover) + col * (1 - cover))
    }
    // the glyph, 6 x 8.4 points, centred
    const B = 1.2
    const gx = floor((local.x - 4) / B), gy = floor((11.2 - local.y) / B)
    if (gx >= 0 && gx < 5 && gy >= 0 && gy < 7) {
      const rows = GLYPHS.at(g)
      const bits = gy < 4 ? rows[0] >> int((3 - gy) * 5 + 4 - gx) : rows[1] >> int((6 - gy) * 5 + 4 - gx)
      const on = unsigned(bits & 1) * a
      col = vec4(vec4(fgOf(kind) * on, on) + col * (1 - on))
    }
  }

  // the spark's glow: a radial falloff, 12 cells across at full size
  const rows = size.y / C
  const sp = sparkAt(size.x / C, rows)
  const centre = vec2(sp.x * C, (floor(rows) + 1 - sp.y) * C)
  const lit = clamp(1 - length(vec2(p.point - centre)) / (12 * sp.z * C), 0, 1)
  const ga = lit * (0.3 + 0.05 * sin(sceneTime() * 1.4)) * keepAt(centre.x) * 0.8
  col = vec4(vec4(vec3(0.851, 0.467, 0.341) * ga, ga) + col * (1 - ga))
  return col
})

export default shader({ fps: 30, passes: [cells, out] })
