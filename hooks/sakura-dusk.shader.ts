// Sakura Dusk, drawn as the themes-for-claude ASCII scene was: two cherry branches reaching in from the top
// corners, their blossoms breathing between full and pale, petals tumbling down, and a low sun setting
// behind rolling hills with a few stars and rising motes above them, on a 14-point character grid.
//
// Three passes keep it light. `cells` works out the scene once per grid cell, `glow` works out the soft pink
// light round the branches once per cell too (the picture pass blends it smoothly between cells), and
// `picture` only looks up each pixel's cell and draws its glyph from a 5 x 7 bitmap. The sun, the one
// fixed focal subject, sits in the top-right-most room the chat column leaves it, shrinking on a narrow
// window; the branches stay in the corners and the petals roam, dimmed to a quarter over the column.
import {
  abs, buffer, clamp, composer, floor, int, length, max, min, mod, picture, px, range,
  shader, sin, size, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const C = 14
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0 S, 1 t, 2 %, 3 ;, 4 :, 5 X, 6 ., 7 ', 8 ,, 9 o, 10 +, 11 ~, 12 -, 13 v, 14 ^, 15 |, 16 =
const GLYPHS = table([
  [476686, 1582], [271304, 8486], [845892, 8563], [12672, 12424], [12672, 12672], [574788, 10801], [0, 396], [135424, 0], [0, 12424], [465, 17966], [4255, 4224], [277, 2048], [14, 0], [561, 10368], [4433, 17408], [135300, 4228], [992, 31744],
], 'int')
// the loose set, ".:',o", that halos are drawn with
const LOOSE = table([6, 4, 7, 8, 9])

// The branch drawn once by a script: 3 bits a cell (0 empty, 1 bark, 2 twig, 3 full blossom, 4 pale blossom, 5 heart), ten cells to an int, three ints a row of 28 cells
const BRANCH = table([153391689, 9353, 110592, 457773641, 4792324, 906944, 493618249, 306184195, 13842, 593494153, 112640, 18, 17, 120512, 18128, 452984833, 112640, 14171, 492830722, 3, 1760, 587202562, 0, 0], 'int')

// What a cell holds, kept in `cells` as kind / 32. Tiles have a rounded square behind their glyph.
const BARK = 1, TWIG = 2, BLOSSOM = 3, PALE = 4, HEART = 5, BRANCH_HALO = 6, SHADOW = 7
const PETAL = 8, PETAL_EDGE = 9, GROUND = 10, GROUND_DOT = 11, SUN = 12, SUN_HALO = 13, STAR = 14, MOTE = 15
// how opaque each branch part is, for kinds 1-5
const BRANCH_A = table([0.97, 0.9, 0.95, 0.9, 0.95])

const ceil = (x: number): number => -floor(-x)
const BRANCH_W = 28, BRANCH_H = 8

const hash = (a: number, b: number, c: number): number => {
  let h = int(a) * 374761393 ^ int(b) * 668265263 ^ int(c) * 1442695041
  h = int(h ^ (h >>> 13)) * 1274126177
  return unsigned(h ^ (h >>> 16)) / 4294967296
}

const sceneTime = (): number => time * v.speed * (1 - still)

// a tile's glyph changes a little over once a second, each cell on its own beat
const pick = (sx: number, sy: number, t: number, n: number): number =>
  floor(hash(sx, sy, floor(t * 1.2 + hash(sy, sx, 0) * 7)) * n)

// The branch part at a cell of the branch (0 for none). `right` mirrors it for the top right corner, and
// the blossoms trade full for pale one column in three, a different third each beat.
const branchAt = (gx: number, gy: number, right: number, beat: number): number => {
  if (gx < 0 || gx >= BRANCH_W || gy < 0 || gy >= BRANCH_H) return 0
  const ax = right > 0.5 ? BRANCH_W - 1 - gx : gx
  let d = unsigned((BRANCH.at(gy * 3 + floor(ax / 10)) >> int(3 * mod(ax, 10))) & 7)
  if ((d === BLOSSOM || d === PALE) && mod(ax + beat, 3) < 0.5) d = d === BLOSSOM ? PALE : BLOSSOM
  return d
}

// the corner a branch hangs from, in whole cells
const branchX = (right: number, cols: number): number => (right > 0.5 ? floor(cols - BRANCH_W + 0.5) : 0)
const beatOf = (right: number, t: number): number => mod(floor(t * 1.4 + right), 3)

// A branch at this cell. x: its kind (0 when it is not here), y: how opaque, z: the glyph.
const branch = (right: number, x: number, y: number, cols: number, t: number): vec3 => {
  const gx = x - branchX(right, cols), gy = y
  const beat = beatOf(right, t)
  const d = branchAt(gx, gy, right, beat)
  const seed = (1 + right) * 997
  if (d > 0) return vec3(d, BRANCH_A.at(d - 1), d === TWIG ? 16 : pick(gx + seed, gy, t, 6))
  if (gx >= -1 && gx <= BRANCH_W && gy >= -1 && gy <= BRANCH_H && hash(gx + 50, gy + 50, 5) < 0.45) {
    let near = 0
    for (const j of range(9)) near = max(near, branchAt(gx + mod(j, 3) - 1, gy + floor(j / 3) - 1, right, beat))
    if (near > 0) return vec3(BRANCH_HALO, 0.3, LOOSE.at(pick(gx + seed, gy, t, 5)))
  }
  // a soft shadow one cell down and to the right of each tile
  const s = branchAt(gx - 1, gy - 1, right, beat)
  if (s === BARK || s === BLOSSOM || s === PALE || s === HEART) return vec3(SHADOW, 0.4, 0)
  return vec3(0, 0, 0)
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

  // The sun: in the room right of the chat column, and smaller when that room is narrow, rather than
  // slide under the words.
  const room = cols - composer.z * cols
  const k = clamp((room - 3) / 17, 0.4, 1)
  const sx = min(max(cols * 0.8, composer.z * cols + 8 * k + 1), cols - 8 * k - 1)
  const hill = rows - 3 - floor(2.5 * (0.5 + 0.5 * sin(x * 0.09 + 1)) + 1.5 * (0.5 + 0.5 * sin(x * 0.23)) + 0.5)
  const d = length(vec2((x - sx) * 0.5, y - hill - 1)) / k
  if (y >= hill) {
    if (hash(x, y, 21) < 0.05) {
      kind = GROUND_DOT
      a = 0.45
      g = 6
    } else {
      kind = GROUND
      a = 0.96
      g = pick(x, y, t, 6)
    }
  } else if (d < 4) {
    kind = SUN
    a = 0.75
    g = pick(x, y, t, 6)
  } else if (d < 6 && hash(x, y, 22) < 0.4) {
    kind = SUN_HALO
    a = 0.25 + 0.15 * sin(t + x)
    g = LOOSE.at(pick(x, y, t, 5))
  } else if (y < rows * 0.45) {
    const s = hash(x, y, 9)
    if (s < 0.012) {
      kind = STAR
      a = 0.2 + 0.5 * (0.5 + 0.5 * sin(t * (1 + s * 200) + s * 1000))
      g = s < 0.012 / 3 ? 10 : 6
    }
  } else if (hash(x, floor(y - t * 0.6), 11) < 0.006) {
    kind = MOTE
    a = 0.25
    g = 6
  }

  // the two branches, then the petals in front of them
  for (const i of range(2)) {
    const b = branch(i, x, y, cols, t)
    if (b.x > 0) { kind = b.x; a = b.y; g = b.z }
  }
  const count = floor(8 + cols / 8 + 0.5)
  for (const i of range(40)) {
    if (i < count) {
      const sp = 0.8 + 1.2 * hash(i, 1, 0), span = rows + 4
      const py = mod(hash(i, 2, 0) * span + t * sp, span) - 2
      const x0 = hash(i, 3, 0) < 0.5 ? cols * (0.02 + 0.3 * hash(i, 5, 0)) : cols * (0.68 + 0.3 * hash(i, 5, 0))
      const gx = x - floor(x0 + py * 0.35 + sin(t * 0.9 + i) * 3 + 0.5), gy = y - floor(py + 0.5)
      if (gx >= 0 && gx < 2 && gy >= 0 && gy < 2) {
        // a petal turns as it falls: flat, edge-on, flat the other way
        const f = mod(floor(t * (2 + 2 * hash(i, 6, 0)) + i), 4)
        const m = 0.35 + 0.6 * hash(i, 4, 0)
        const flat = f < 0.5 ? (gx < 0.5 && gy < 0.5) : f < 1.5 ? (gx < 0.5 && gy < 0.5) : f < 2.5 ? (gx > 0.5 && gy < 0.5) : (gx < 0.5 && gy > 0.5)
        const edge = f < 0.5 ? (gx > 0.5 && gy < 0.5) : f > 1.5 && f < 2.5 ? (gx < 0.5 && gy < 0.5) : false
        if (flat) {
          kind = PETAL
          a = 0.9 * m
          g = pick(gx + (10 + i) * 997, gy, t, 6)
        } else if (edge) {
          kind = PETAL_EDGE
          a = 0.7 * m
          g = 7
        }
      }
    }
  }
  return vec4(kind / 32, clamp(a, 0, 1), g / 32, 1)
})

// The soft pink light round each branch's middle, 5 cells out. Kept in a buffer of its own so the picture can
// blend it smoothly from cell to cell.
const glow: Buffer = buffer({ scale: 1 / C, filter: 'linear' }, p => {
  const cols = ceil(size.x / C), rows = ceil(size.y / C)
  const at = vec2((p.cell + 0.5) * C)
  let seen = 0
  for (const i of range(2)) {
    const centre = vec2((branchX(i, cols) + BRANCH_W / 2) * C, (rows - BRANCH_H / 2) * C)
    const k = 0.16 * clamp(1 - length(at - centre) / (5 * C), 0, 1) * keepAt(centre.x)
    seen = 1 - (1 - seen) * (1 - k)
  }
  return vec4(seen, 0, 0, 1)
})

const fgOf = (kind: number): vec3 => {
  if (kind === BARK) return vec3(0.071, 0.039, 0.063)
  if (kind === TWIG) return vec3(0.243, 0.157, 0.204)
  if (kind === BLOSSOM || kind === PETAL) return vec3(0.604, 0.239, 0.384)
  if (kind === PALE) return vec3(0.722, 0.376, 0.494)
  if (kind === HEART) return vec3(0.604, 0.353, 0.125)
  if (kind === BRANCH_HALO || kind === GROUND_DOT) return vec3(0.969, 0.659, 0.769)
  if (kind === PETAL_EDGE || kind === MOTE) return vec3(1, 0.839, 0.894)
  if (kind === GROUND) return vec3(0.173, 0.114, 0.204)
  if (kind === SUN) return vec3(0.753, 0.376, 0.227)
  if (kind === SUN_HALO) return vec3(1, 0.706, 0.541)
  return vec3(0.953, 0.863, 0.937)
}
const bgOf = (kind: number): vec3 => {
  if (kind === BARK) return vec3(0.165, 0.102, 0.141)
  if (kind === BLOSSOM || kind === PETAL) return vec3(0.969, 0.659, 0.769)
  if (kind === PALE) return vec3(1, 0.839, 0.894)
  if (kind === HEART) return vec3(1, 0.914, 0.659)
  if (kind === SHADOW) return vec3(0.063, 0.035, 0.102)
  if (kind === GROUND) return vec3(0.102, 0.071, 0.133)
  return vec3(1, 0.706, 0.541)
}

const out = picture(p => {
  const cell = vec2(floor(p.point / C))
  const local = vec2(p.point - cell * C)
  const d = cells.at(cell)
  const kind = floor(d.x * 32 + 0.5), g = floor(d.z * 32 + 0.5)
  // the sun stays a little visible even behind the chat column
  const a = d.y * max(kind === SUN ? 0.3 : 0, keepAt((cell.x + 0.5) * C))

  // the faint grid
  let col = vec4(vec4(0.627, 0.706, 1, 1) * 0.05 * max(local.x < px ? 1 : 0, local.y < px ? 1 : 0))

  // the branches' glow, under their tiles
  const lit = glow.sample(p.uv).x
  col = vec4(vec4(vec3(0.969, 0.659, 0.769) * lit, lit) + col * (1 - lit))

  if (kind > 0.5 && a > 0.01) {
    // a tile: a rounded square inset 2 points
    const tile = kind === BARK || kind === BLOSSOM || kind === PALE || kind === HEART || kind === SHADOW
      || kind === PETAL || kind === GROUND || kind === SUN
    if (tile) {
      const q = max(abs(local - 7) - 2, 0)
      const cover = clamp(0.5 - (length(q) - 3) / px, 0, 1) * a
      col = vec4(vec4(bgOf(kind) * cover, cover) + col * (1 - cover))
    }
    // the glyph, 6 x 8.4 points, centred; a shadow has none
    const B = 1.2
    const gx = floor((local.x - 4) / B), gy = floor((11.2 - local.y) / B)
    if (kind !== SHADOW && gx >= 0 && gx < 5 && gy >= 0 && gy < 7) {
      const rows = GLYPHS.at(g)
      const bits = gy < 4 ? rows[0] >> int((3 - gy) * 5 + 4 - gx) : rows[1] >> int((6 - gy) * 5 + 4 - gx)
      const on = unsigned(bits & 1) * a
      col = vec4(vec4(fgOf(kind) * on, on) + col * (1 - on))
    }
  }
  return col
})

export default shader({ fps: 30, passes: [cells, glow, out] })
