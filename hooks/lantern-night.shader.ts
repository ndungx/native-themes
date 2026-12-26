// Lantern Night, drawn as the themes-for-claude ASCII scene was: nine paper lanterns drifting down a river
// under a dark treeline, each with a flickering flame, a soft amber glow and a reflection that wavers below it,
// over faint ripples and a few stars, on a 14-point character grid.
//
// Three passes keep it light. `cells` works out the scene once per grid cell, `glow` works out the lanterns'
// light once per cell too (the picture pass blends it smoothly between cells), and `picture` only looks up
// each pixel's cell and draws its glyph from a 5 x 7 bitmap. Nothing here is a fixed focal subject: the
// lanterns roam the whole window, and the part over the chat column is dimmed to a quarter.
import {
  abs, buffer, clamp, composer, floor, int, length, max, min, mod, picture, px, range,
  shader, sin, size, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const C = 14
const ceil = (x: number): number => -floor(-x)
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0 S, 1 t, 2 %, 3 ;, 4 :, 5 X, 6 ., 7 ', 8 ,, 9 o, 10 +, 11 ~, 12 -, 13 v, 14 ^, 15 |, 16 =
const GLYPHS = table([
  [476686, 1582], [271304, 8486], [845892, 8563], [12672, 12424], [12672, 12672], [574788, 10801], [0, 396], [135424, 0], [0, 12424], [465, 17966], [4255, 4224], [277, 2048], [14, 0], [561, 10368], [4433, 17408], [135300, 4228], [992, 31744],
], 'int')

// The lanterns and their reflections, drawn once by a script: 3 bits a cell, eight cells to an int, an int a row.
// 0 empty, 1 roof, 2 bright paper, 3 dim paper, 4 flame, 5 base, 6 dark base, 7 reflection.
// Rows 0-10 the near lantern, 11-25 its three reflections of 5 rows, 26-30 the far lantern, 31-39 its three reflections of 3 rows.
const LANT = table([37440, 299592, 2396745, 861336, 869528, 870552, 861336, 861336, 1497960, 14380470, 1797552, 262080, 32256, 229824, 32256, 28672, 262136, 233408, 32256, 448, 3584, 2097088, 258496, 32256, 229376, 28672, 4681, 1688, 1816, 2920, 28086, 4088, 448, 56, 511, 3640, 448, 32760, 448, 3584], 'int')
// x as a fraction of the grid, how far down the river (0 far, 1 near), cells a second
const LANTERNS = table([
  [0.05, 0.1, 0.12], [0.4, 0.05, 0.1], [0.75, 0.18, 0.14], [0.2, 0.35, 0.2], [0.6, 0.42, 0.18],
  [0.9, 0.3, 0.22], [0.12, 0.72, 0.3], [0.5, 0.85, 0.26], [0.82, 0.68, 0.32],
])
// how opaque each lantern part is, for kinds 1-7
const PART_A = table([0.95, 0.97, 0.95, 0.95, 0.95, 0.92, 0.4])

// What a cell holds, kept in `cells` as kind / 32. Kinds 1-7 are the lantern parts, in the order of LANT.
const STAR = 8, HILL = 9, WINDOW = 10, GLINT = 11, RIPPLE = 12

// the treeline takes this share of the window's height from the top before the river starts
const BANK = 0.3

const hash = (a: number, b: number, c: number): number => {
  let h = int(a) * 374761393 ^ int(b) * 668265263 ^ int(c) * 1442695041
  h = int(h ^ (h >>> 13)) * 1274126177
  return unsigned(h ^ (h >>> 16)) / 4294967296
}

const sceneTime = (): number => time * v.speed * (1 - still)

// a tile's glyph changes a little over once a second, each cell on its own beat
const pick = (sx: number, sy: number, t: number, n: number): number =>
  floor(hash(sx, sy, floor(t * 1.2 + hash(sy, sx, 0) * 7)) * n)

// Where lantern i is, in whole cells from the top left. x, y: its corner; z: how many cells wide;
// w: how many tall, reflection included.
const lanternAt = (i: number, cols: number, rows: number, t: number): vec4 => {
  const L = LANTERNS.at(i)
  const near = L.y > 0.5
  const bw = near ? 8 : 5
  const span = cols + bw * 2
  const top = rows * BANK + 1 + L.y * (rows * (1 - BANK) - 16)
  return vec4(
    floor(mod(L.x * span + t * L.z, span) - bw + 0.5),
    floor(top + sin(t * 0.8 + i * 2) * 0.5 + 0.5),
    bw,
    near ? 16 : 8,
  )
}

// how much of the scene shows over the chat column: a quarter, so the words stay easy to read
const keepAt = (x: number): number => {
  const inside = min(x - composer.x * size.x, composer.z * size.x - x)
  return 1 - 0.75 * clamp((inside + C) / (3 * C), 0, 1)
}

const cells: Buffer = buffer({ scale: 1 / C, filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = ceil(size.x / C), rows = ceil(size.y / C)
  // the grid is counted from the top, as the old scene's was
  const x = p.cell.x, y = rows - 1 - p.cell.y
  let kind = 0, a = 0, g = 0

  const bank = floor(rows * BANK + 0.5)
  const roof = bank - 1 - floor(2.6 * (0.5 + 0.5 * sin(x * 0.21)) + hash(floor(x / 3), 7, 0) * 2.2)
  if (y < roof) {
    // stars
    const s = hash(x, y, 9)
    if (s < 0.012) {
      kind = STAR
      a = 0.2 + 0.5 * (0.5 + 0.5 * sin(t * (1 + s * 200) + s * 1000))
      g = s < 0.012 / 3 ? 10 : 6
    }
  } else if (y < bank) {
    // the treeline, with a few lit windows
    kind = HILL
    a = 0.97
    g = pick(x, y, t, 6)
    if (y < bank - 1 && hash(x, y, 41) < 0.07) {
      const w = sin(t * 0.7 + x)
      kind = WINDOW
      a = 0.55 + 0.3 * w * w
    }
  } else {
    // a window's light, broken up on the water just under the bank
    if (y < bank + 4 && hash(x, bank - 2, 41) < 0.07 && hash(x, y + floor(t * 2), 43) < 0.55) {
      kind = GLINT
      a = 0.35 * (1 - (y - bank) / 4)
      g = 15
    } else if (hash(floor(x / 4 + t * 0.25 * (1 + mod(y, 3) * 0.3)), y, 45) < 0.07) {
      kind = RIPPLE
      a = 0.16
      g = mod(x + y, 2) > 0.5 ? 11 : 12
    }
  }

  // the lanterns, each in front of the ones before it
  for (const i of range(9)) {
    const L = LANTERNS.at(i)
    const P = lanternAt(i, cols, rows, t)
    const near = L.y > 0.5
    const gx = x - P.x, gy = y - P.y
    if (gx >= 0 && gx < P.z && gy >= 0 && gy < P.w) {
      // each lantern runs through six looks: flame steady or dimmed, and three reflections
      const look = mod(floor(t * 2 + i * 1.7), 6)
      const baseLen = near ? 11 : 5, reflLen = near ? 5 : 3
      const row = gy < baseLen
        ? (near ? 0 : 26) + gy
        : (near ? 11 : 31) + mod(look, 3) * reflLen + (gy - baseLen)
      let d = unsigned((LANT.at(row) >> int(3 * gx)) & 7)
      if (d === 2 && look >= 3 && gy < baseLen && (gy === 3 || gy === baseLen - 4)) d = 3
      if (d > 0) {
        kind = d
        a = PART_A.at(d - 1) * (0.7 + 0.3 * L.y)
        g = pick(gx + (60 + i) * 997, gy, t, 6)
      }
    }
  }
  return vec4(kind / 32, clamp(a, 0, 1), g / 32, 1)
})

// The lanterns' light, an amber falloff round the middle of each (7 cells for a near lantern, 4 for a far one).
// Kept in a buffer of its own so the picture can blend it smoothly from cell to cell.
const glow: Buffer = buffer({ scale: 1 / C, filter: 'linear' }, p => {
  const t = sceneTime()
  const cols = ceil(size.x / C), rows = ceil(size.y / C)
  const at = vec2((p.cell + 0.5) * C)
  let seen = 0
  for (const i of range(9)) {
    const near = LANTERNS.at(i).y > 0.5
    const P = lanternAt(i, cols, rows, t)
    const centre = vec2((P.x + P.z / 2) * C, (rows - (P.y + P.w / 2)) * C)
    const r = (near ? 7 : 4) * C
    const k = (near ? 0.42 : 0.28) * clamp(1 - length(at - centre) / r, 0, 1) * keepAt(centre.x)
    seen = 1 - (1 - seen) * (1 - k)
  }
  return vec4(seen, 0, 0, 1)
})

const fgOf = (kind: number): vec3 => {
  if (kind === 1) return vec3(0.09, 0.035, 0.02)
  if (kind === 2) return vec3(0.769, 0.416, 0.11)
  if (kind === 3) return vec3(0.478, 0.227, 0.047)
  if (kind === 4) return vec3(0.353, 0.165, 0.031)
  if (kind === 5) return vec3(0.118, 0.071, 0.039)
  if (kind === 6) return vec3(0.071, 0.039, 0.024)
  if (kind === 7) return vec3(0.478, 0.227, 0.047)
  if (kind === HILL) return vec3(0.075, 0.11, 0.188)
  if (kind === WINDOW) return vec3(0.416, 0.227, 0.047)
  if (kind === STAR) return vec3(1, 0.945, 0.812)
  if (kind === GLINT) return vec3(0.949, 0.714, 0.353)
  return vec3(0.561, 0.69, 0.839)
}
const bgOf = (kind: number): vec3 => {
  if (kind === 1) return vec3(0.227, 0.102, 0.078)
  if (kind === 2) return vec3(1, 0.847, 0.537)
  if (kind === 3) return vec3(0.957, 0.639, 0.278)
  if (kind === 4) return vec3(0.878, 0.478, 0.165)
  if (kind === 5) return vec3(0.29, 0.18, 0.11)
  if (kind === 6) return vec3(0.18, 0.11, 0.071)
  if (kind === 7) return vec3(0.965, 0.69, 0.306)
  if (kind === HILL) return vec3(0.016, 0.027, 0.055)
  return vec3(0.949, 0.714, 0.353)
}

const out = picture(p => {
  const cell = vec2(floor(p.point / C))
  const local = vec2(p.point - cell * C)
  const d = cells.at(cell)
  const kind = floor(d.x * 32 + 0.5), g = floor(d.z * 32 + 0.5)
  const a = d.y * keepAt((cell.x + 0.5) * C)

  // the faint grid
  let col = vec4(vec4(0.627, 0.706, 1, 1) * 0.05 * max(local.x < px ? 1 : 0, local.y < px ? 1 : 0))

  // the lanterns' glow, under their tiles
  const lit = glow.sample(p.uv).x
  col = vec4(vec4(vec3(1, 0.702, 0.278) * lit, lit) + col * (1 - lit))

  if (kind > 0.5 && a > 0.01) {
    // a tile: a rounded square inset 2 points
    if (kind < 7.5 || kind === HILL || kind === WINDOW) {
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
  return col
})

export default shader({ fps: 30, passes: [cells, glow, out] })
