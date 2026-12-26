// Cloud Drift, drawn as the themes-for-claude ASCII scene was: ten banks of glyph-tile cloud drifting at
// their own speeds, two thin wisps of cirrus high up and two flocks of birds, on a 14-point character grid.
//
// Two passes keep it light. `cells` works out the scene once per grid cell, and `picture` only looks up
// each pixel's cell and draws its glyph from a 5 x 7 bitmap. Nothing here is a fixed focal subject: every
// bank roams the whole window, and the part over the chat column is dimmed to a quarter.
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
// the loose set, ".:',o", that halos are drawn with
const LOOSE = table([6, 4, 7, 8, 9])

// The cloud banks, drawn once by a script: 3 bits a cell (0 empty, 1-4 from the shaded base to the bright top), ten cells to an int, four ints a row
const ART = table([110808, 0, 0, 0, 74896, 0, 0, 0, 2396745, 0, 0, 0, 0, 0, 0, 0, 306783378, 74898, 0, 0, 153391689, 2396745, 0, 0, 98520, 0, 0, 0, 74896, 0, 0, 0, 2396745, 0, 0, 0, 0, 0, 0, 0, 306783378, 9362, 0, 0, 153391689, 299593, 0, 0, 110808, 0, 0, 0, 74896, 0, 0, 0, 2396745, 0, 0, 0, 76546048, 0, 0, 0, 460161216, 1563, 0, 0, 306783376, 1170, 0, 0, 153391689, 299593, 0, 0, 613416960, 4, 0, 0, 460161024, 219, 0, 0, 460175064, 14043, 0, 0, 306783376, 9362, 0, 0, 153391689, 2396745, 0, 0, 153391689, 2396745, 0, 0, 613548032, 0, 0, 0, 460175064, 195, 0, 0, 306783376, 146, 0, 0, 153391689, 4681, 0, 0, 545259520, 4, 0, 0, 460062720, 27, 0, 0, 460162776, 14043, 0, 0, 306783376, 9362, 0, 0, 153391689, 2396745, 0, 0, 153391689, 2396745, 0, 0, 76546048, 32, 0, 0, 460076736, 7190232, 0, 0, 306783376, 4793490, 0, 0, 153391689, 153391689, 0, 0], 'int')
// where each bank starts in ART, and its width and height in cells
const ARTM = table([[0,8,3],[12,18,3],[24,8,3],[36,17,3],[48,8,3],[60,17,4],[76,18,6],[100,15,4],[116,18,6],[140,20,4]], 'int')
// x, y as fractions of the window, cells a second, how opaque
const SKYP = table([[0.1,0.14,0.8,0.65],[0.55,0.08,0.95,0.6],[0.8,0.3,0.75,0.65],[0.35,0.3,0.85,0.6],[0.95,0.2,1,0.65],[0.15,0.48,1.6,1],[0.62,0.42,1.9,1],[0.88,0.72,1.7,1],[0.36,0.78,2.2,1],[0.05,0.86,1.5,1]])
// the thin wisps: 2 bits a cell, 1 ~, 2 -
const WISP = table([102077529,345680], 'int')

// What a cell holds, kept in `cells` as kind / 32. Kinds 1-4 are cloud tiles, from the shaded base to the bright top.
const WISP_TILDE = 5, WISP_DASH = 6, BIRD = 7, HALO = 8
// the bank opacities for kinds 1-4
const BANK_A = table([0.86, 0.9, 0.93, 0.96])

const hash = (a: number, b: number, c: number): number => {
  let h = int(a) * 374761393 ^ int(b) * 668265263 ^ int(c) * 1442695041
  h = int(h ^ (h >>> 13)) * 1274126177
  return unsigned(h ^ (h >>> 16)) / 4294967296
}

const sceneTime = (): number => time * v.speed * (1 - still)

// a tile's glyph changes a little over once a second, each cell on its own beat
const pick = (sx: number, sy: number, t: number, n: number): number =>
  floor(hash(sx, sy, floor(t * 1.2 + hash(sy, sx, 0) * 7)) * n)

// the shade (0 for none) of a bank's cell, kept three bits a cell
const shade = (off: number, w: number, h: number, gx: number, gy: number): number => {
  if (gx < 0 || gx >= w || gy < 0 || gy >= h) return 0
  const word = ART.at(off + gy * 4 + floor(gx / 10))
  return unsigned((word >> int(3 * mod(gx, 10))) & 7)
}

// A bank at this cell. x: its kind (0 when it is not here), y: how opaque, z: the glyph.
const bank = (i: number, x: number, y: number, cols: number, rows: number, t: number): vec3 => {
  const m = ARTM.at(i), P = SKYP.at(i)
  const off = unsigned(m[0]), w = unsigned(m[1]), h = unsigned(m[2])
  const span = cols + w * 2
  const gx = x - floor(mod(P.x * span + t * P.z, span) - w - w / 2 + 0.5)
  const gy = y - floor(P.y * rows - h / 2 + 0.5)
  const s = shade(off, w, h, gx, gy)
  if (s > 0) return vec3(s, BANK_A.at(s - 1) * P.w, pick(gx + i * 997, gy, t, 6))
  if (gx >= -1 && gx <= w && gy >= -1 && gy <= h && hash(gx + 50, gy + 50, 5) < 0.45) {
    let near = 0
    for (const j of range(9)) near = max(near, shade(off, w, h, gx + mod(j, 3) - 1, gy + floor(j / 3) - 1))
    if (near > 0) return vec3(HALO, 0.3 * P.w, LOOSE.at(pick(gx + i * 997, gy, t, 5)))
  }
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

  // cirrus, two wisps that cross slowly
  for (const i of range(2)) {
    const fx = i < 1 ? 0.2 : 0.7, fy = i < 1 ? 0.05 : 0.13, sp = i < 1 ? 2.6 : 2.2
    const span = cols + 28
    const gx = x - floor(mod(fx * span + t * sp, span) - 14 - 7 + 0.5)
    const gy = y - floor(fy * rows + 0.5)
    if (gx >= 0 && gx < 14 && gy >= 0 && gy < 2) {
      const ch = unsigned((WISP.at(gy) >> int(2 * gx)) & 3)
      if (ch > 0) {
        kind = ch === 1 ? WISP_TILDE : WISP_DASH
        a = ch === 1 ? 0.55 : 0.45
        g = ch === 1 ? 11 : 12
      }
    }
  }

  // the far banks, then the birds in front of them, then the near banks
  for (const i of range(5)) {
    const b = bank(i, x, y, cols, rows, t)
    if (b.x > 0) { kind = b.x; a = b.y; g = b.z }
  }
  for (const f of range(2)) {
    for (const j of range(4)) {
      const bx = j < 1 ? 0 : j < 2 ? 2 : j < 3 ? 4 : 1.5
      const by = j < 1 ? 0 : j < 2 ? -1 : j < 3 ? 0 : 1.5
      const span = cols + 12
      const ox = floor(mod(hash(f, 21, 0) * span + t * (2.4 + f * 0.4), span) - 6 + bx + 0.5)
      const oy = floor(rows * (0.25 + 0.25 * f) + sin(t * 0.7 + f) * 1.5 + by + 0.5)
      if (x === ox && y === oy) {
        kind = BIRD
        a = 0.8
        g = mod(floor(t * 2 + j * 0.5), 2) < 1 ? 13 : 14
      }
    }
  }
  for (const i of range(5, 10)) {
    const b = bank(i, x, y, cols, rows, t)
    if (b.x > 0) { kind = b.x; a = b.y; g = b.z }
  }
  return vec4(kind / 32, clamp(a, 0, 1), g / 32, 1)
})

const fgOf = (kind: number): vec3 => {
  if (kind === 4) return vec3(0.616, 0.702, 0.776)
  if (kind === 3) return vec3(0.576, 0.663, 0.741)
  if (kind === 2) return vec3(0.525, 0.612, 0.69)
  if (kind === 1) return vec3(0.478, 0.565, 0.643)
  if (kind === BIRD) return vec3(0.247, 0.384, 0.502)
  return vec3(1, 1, 1)
}
const bgOf = (kind: number): vec3 => {
  if (kind === 4) return vec3(1, 1, 1)
  if (kind === 3) return vec3(0.949, 0.965, 0.98)
  if (kind === 2) return vec3(0.878, 0.914, 0.945)
  return vec3(0.792, 0.843, 0.89)
}

const out = picture(p => {
  const cell = vec2(floor(p.point / C))
  const local = vec2(p.point - cell * C)
  const d = cells.at(cell)
  const kind = floor(d.x * 32 + 0.5), g = floor(d.z * 32 + 0.5)
  const a = d.y * keepAt((cell.x + 0.5) * C)

  // the faint grid
  let col = vec4(vec4(0.627, 0.706, 1, 1) * 0.05 * max(local.x < px ? 1 : 0, local.y < px ? 1 : 0))

  if (kind > 0.5 && a > 0.01) {
    // a tile: a rounded square inset 2 points
    if (kind < 4.5) {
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

export default shader({ fps: 30, passes: [cells, out] })
