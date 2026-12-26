// Neon Rain, drawn as the themes-for-claude ASCII scene was: two rows of city blocks with lit windows, neon
// signs that buzz and glow, rain slanting down, a lightning bolt now and then and two umbrellas walking the
// street, on a 14-point character grid.
//
// Two passes keep it light. `cells` works out the scene once per grid cell (about 140 x 80 on a laptop
// window), and `picture` only looks up each pixel's cell and draws its glyph from a 5 x 7 bitmap. The sign
// positions, which take a search along the skyline, are found once in a two-texel `layout` buffer.
import {
  abs, buffer, clamp, composer, exp, floor, int, length, max, min, mod, picture, pow, px, range,
  shader, sin, size, smoothstep, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const C = 14
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0-5 are the tile set, "St%;:X"; 6-9 the loose ones, ".:',o" (with ":" from the first set); the rest are fixed characters.
const GLYPHS = table([
  [476686,1582], [271304,8486], [845892,8563], [12672,12424], [12672,12672], [574788,10801], [0,396], [135424,0], [0,12424], [465,17966], [0,31], [4782,21632], [135300,4228], [14,0], [4255,4224], [540932,2081], [33860,8720], [277,2048], [1001022,21073], [476735,17969], [585397,17969], [1032734,16927], [583347,17969], [575039,17969], [476721,17966], [1020036,4228], [541200,16927], [462980,4238],
], 'int')
const GL_UNDER = 10, GL_STAR = 11, GL_BAR = 12, GL_DASH = 13, GL_PLUS = 14, GL_BACK = 15, GL_SLASH = 16, GL_TILDE = 17, GL_R = 18, GL_A = 19, GL_M = 20, GL_E = 21, GL_N = 22, GL_H = 23, GL_O = 24, GL_T = 25, GL_L = 26, GL_I = 27
// the loose set, ".:',o", that halos and drops are drawn with
const LOOSE = table([6, 4, 7, 8, 9])

// Colors by palette index: the glyph's color, and the tile behind it (fourth number 1) when it has one.
const FG = table([
  [0, 0, 0], [0.169, 0.208, 0.353], [0.227, 0.271, 0.439], [0.196, 0.235, 0.392], [0.106, 0.129, 0.251], [0.165, 0.141, 0.086], [0.416, 0.29, 0.063], [0.478, 0.353, 0.094], [0.114, 0.29, 0.416], [0.227, 0.271, 0.439], [0.663, 0.769, 0.941], [1, 0.373, 0.635], [0.31, 0.89, 1], [0.953, 0.773, 0.42], [1, 0.302, 0.369], [0.663, 0.769, 0.941], [0.933, 0.953, 1], [1, 0.373, 0.635], [0.31, 0.89, 1], [1, 0.373, 0.635], [0.451, 0.169, 0.286], [0.31, 0.89, 1], [0.141, 0.4, 0.451], [0.4, 0.149, 0.255], [0.302, 0.11, 0.192], [0.38, 0.302, 0.122], [0.286, 0.227, 0.09], [0.737, 0.824, 0.961], [0.541, 0.573, 0.69], [0.102, 0.094, 0.157], [0.071, 0.082, 0.149], [0.082, 0.102, 0.18], [0.047, 0.055, 0.094],
])
const BG = table([
  [0, 0, 0, 0], [0.106, 0.133, 0.259, 1], [0.165, 0.2, 0.345, 1], [0.137, 0.169, 0.306, 1], [0.071, 0.09, 0.188, 1], [0.416, 0.353, 0.227, 1], [0.953, 0.773, 0.42, 1], [1, 0.886, 0.627, 1], [0.561, 0.827, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0.11, 0.043, 0.102, 1], [0.11, 0.043, 0.102, 1], [0.11, 0.043, 0.102, 1], [0.11, 0.043, 0.102, 1], [1, 0.373, 0.635, 1], [0.749, 0.278, 0.478, 1], [0.949, 0.757, 0.306, 1], [0.71, 0.569, 0.231, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0.227, 0.208, 0.314, 1], [0.145, 0.165, 0.259, 1], [0.184, 0.208, 0.329, 1], [0.11, 0.125, 0.204, 1],
])
const P_NONE = 0, P_WALL = 1, P_ROOF = 2, P_DARK = 3, P_FAR = 4, P_FARWIN = 5, P_WIN = 6, P_WIN2 = 7, P_WIN3 = 8, P_PAVE = 9, P_PUDDLE = 10, P_SMEAR = 11, P_SMEAR2 = 12, P_SMEAR3 = 13, P_BEACON = 14, P_RAIN = 15, P_BOLT = 16, P_TUBE = 17, P_TUBE2 = 18, P_LET = 19, P_LET_DIM = 20, P_LET2 = 21, P_LET2_DIM = 22, P_UMB = 23, P_UMB_L = 24, P_UMB2 = 25, P_UMB2_L = 26, P_DRIP = 27, P_HANDLE = 28, P_HEAD = 29, P_COAT = 30, P_COAT2 = 31, P_LEGS = 32
// the umbrella walkers: two steps of 8 rows, 7 symbols a row (u U d | h c C l, 0 for empty)
const WALK = table([73984, 1188368, 19014177, 50348035, 20480, 423424, 423424, 526336, 73984, 1188368, 19014177, 16384, 50352131, 423424, 423424, 32768], 'int')
// the neon words, a letter per sign row
const WORDS = table([18, 19, 20, 21, 22, 23, 24, 25, 21, 26])

// street rows under the buildings, seconds between lightning strikes, rain speed in cells a second
const STREET = 3, STORM = 23, RAIN_V = 11
// the bolt: columns wide, rows tall
const BOLT_W = 9, BOLT_H = 12

const hash = (a: number, b: number, c: number): number => {
  let h = int(a) * 374761393 ^ int(b) * 668265263 ^ int(c) * 1442695041
  h = int(h ^ (h >>> 13)) * 1274126177
  return unsigned(h ^ (h >>> 16)) / 4294967296
}

const sceneTime = (): number => time * v.speed * (1 - still)

// a tile's glyph changes a little over once a second, each cell on its own beat
const pick = (sx: number, sy: number, t: number, n: number): number =>
  floor(hash(sx, sy, floor(t * 1.2 + hash(sy, sx, 0) * 7)) * n)

const ceilOf = (x: number): number => -floor(-x)

// A cell's content is (palette index, alpha, glyph).
const tileAt = (pal: number, a: number, x: number, y: number, t: number): vec3 => vec3(pal, a, pick(x, y, t, 6))
const charAt = (pal: number, a: number, g: number): vec3 => vec3(pal, a, g)

// the symbol at column `k` of a packed row (7 symbols of 4 bits to an int)
const sym = (word: number, k: number): number => unsigned((int(word) >> int(4 * k)) & 15)

// Building height in rows: taller toward the sides of the window, where the chat column does not hide it.
const heightOf = (b: number, cur: number, w: number, seed: number, lo: number, hi: number, pw: number, cols: number, rows: number): number => {
  const e = min(1, abs(cur + w / 2 - cols / 2) / max(1, cols / 2))
  return floor(rows * (lo + hi * pow(e, pw) * (0.6 + 0.4 * hash(b, seed + 1, 0))) + 0.5)
}

// The building a column belongs to: x its height, y its first column, z its last, w its number.
const cityAt = (x: number, seed: number, lo: number, hi: number, pw: number, cols: number, rows: number): vec4 => {
  let cur = 0, out = vec4(0, 0, 0, 0)
  for (const b of range(64)) {
    const w = 4 + floor(hash(b, seed, 0) * 5)
    if (x >= cur && x < cur + w) out = vec4(heightOf(b, cur, w, seed, lo, hi, pw, cols, rows), cur, cur + w - 1, b)
    cur += w
  }
  return out
}

// a sign dips softly, now and then, as if the current wavered
const signLevel = (t: number, i: number): number => {
  const u = mod(t + i * 4.5, 9)
  return 1 - 0.5 * smoothstep(0, 0.25, u) * (1 - smoothstep(0.3, 0.7, u))
}

// The lightning: x which strike it is, y how bright it is now. One bolt every STORM seconds that flares up and
// fades over about half a second.
const strike = (t: number): vec2 => {
  const k = floor(t / STORM), p = t - k * STORM
  return vec2(k, p < 0.8 ? smoothstep(0, 0.05, p) * exp(-p * 6) : 0)
}
const boltX = (k: number, cols: number): number =>
  floor(cols * (hash(k, 62, 0) < 0.5 ? 0.06 + 0.14 * hash(k, 63, 0) : 0.78 + 0.14 * hash(k, 63, 0)) + 0.5)
const boltY = (rows: number): number => floor(rows * 0.03 + 0.5)

// Moving parts the whole picture needs, worked out once a frame. Texels 0 and 1 are the signs: x the left
// column, y the top row (counted from the top), z 1 when a tall enough building stands in the left 30% (RAMEN)
// or the right 30% (HOTEL) of the window, w how bright the sign is. Texel 2 is the lightning: x, y the bolt's
// top left cell, z how bright it is, w which strike it is.
const layout: Buffer = buffer({ size: [3, 1], float: 32, filter: 'nearest' }, p => {
  const cols = ceilOf(size.x / C), rows = ceilOf(size.y / C)
  const t = sceneTime()
  if (p.cell.x > 1.5) {
    const st = strike(t)
    return vec4(boltX(st.x, cols), boltY(rows), st.y, st.x)
  }
  const right = p.cell.x > 0.5
  const from = right ? floor(cols * 0.7) : 0, to = right ? cols : cols * 0.3
  let best = vec4(0, 0, 0, 0), cur = 0
  for (const b of range(64)) {
    const w = 4 + floor(hash(b, 1, 0) * 5)
    const h = heightOf(b, cur, w, 1, 0.08, 0.52, 2, cols, rows)
    if (cur + w - 1 >= from && cur < to && h > best.x) best = vec4(h, cur, cur + w - 1, 0)
    cur += w
  }
  const ok = best.x >= 10 ? 1 : 0
  return vec4(right ? best.y - 2 : best.z, rows - STREET - best.x + 2, ok, signLevel(t, right ? 1 : 0))
})

const street = (x: number, y: number, t: number): vec3 => {
  if (y < 0.5) return charAt(P_PAVE, 0.55, GL_UNDER)
  if (hash(x, y, 40 + floor(t * 1.5)) < 0.025) return charAt(P_PUDDLE, 0.5, 9)
  if (hash(x, floor(t * 1.5) + y, 41) < 0.12) return charAt(P_SMEAR + floor(hash(x, 42, 0) * 3), 0.28, y < 1.5 ? GL_BAR : GL_TILDE)
  return vec3(0, 0, 0)
}

// slanted rain: a streak two cells long every third cell down a track
const rain = (x: number, y: number, t: number): vec3 => {
  const q = floor(y - t * RAIN_V), track = floor(x + y * 0.3), m = mod(q, 3)
  if (m < 1.5 && hash(track, floor(q / 3), 27) < 0.09) return charAt(P_RAIN, m > 0.5 ? 0.6 : 0.28, GL_SLASH)
  return vec3(0, 0, 0)
}

const cells: Buffer = buffer({ scale: 1 / C, filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = ceilOf(size.x / C), rows = ceilOf(size.y / C)
  // the grid is counted from the top, as the old scene's was
  const x = p.cell.x, y = rows - 1 - p.cell.y
  const ground = rows - STREET
  let c = vec3(0, 0, 0)

  if (y >= ground) {
    c = street(x, y - ground, t)
  } else {
    const near = cityAt(x, 1, 0.08, 0.52, 2, cols, rows)
    const top = ground - near.x
    if (y >= top) {
      c = tileAt(P_WALL, 0.95, x, y, t)
      if (y < top + 0.5) {
        c = tileAt(P_ROOF, 0.95, x, y, t)
      } else if (x > near.y && x < near.z && mod(x - near.y, 2) > 0.5 && mod(ground - y, 2) < 0.5 && y > top + 1) {
        // windows go on and off over minutes, each on its own beat
        const lit = (hash(x, y, 21) < 0.45) !== (hash(x, y, 22 + floor(t / 7 + hash(x, y, 24) * 7)) < 0.08)
        const s = hash(x, y, 23)
        c = lit ? tileAt(s < 0.6 ? P_WIN : s < 0.85 ? P_WIN2 : P_WIN3, 0.85, x, y, t) : tileAt(P_DARK, 0.95, x, y, t)
      }
    } else if (y > top - 1.5 && x === floor((near.y + near.z) / 2) && hash(near.w, 31, 0) < 0.35) {
      c = charAt(P_BEACON, 0.2 + 0.75 * smoothstep(0.1, 0.5, sin(t * 2.5 + near.w)), GL_STAR)
    } else {
      const far = cityAt(x, 5, 0.16, 0.48, 1.4, cols, rows)
      if (y >= ground - far.x) {
        c = tileAt(P_FAR, 0.75, x, y, t)
        if (far.z - far.y > 2 && mod(x - far.y, 2) > 0.5 && mod(ground - y, 3) < 0.5 && hash(x, y, 25) < 0.3) c = tileAt(P_FARWIN, 0.5, x, y, t)
      } else {
        c = rain(x, y, t)
      }
    }
  }

  // the bolt: a random walk of / | \ down the sky
  const bolt = layout.at(vec2(2, 0))
  const bx = bolt.x, by = bolt.y
  if (bolt.z > 0.02 && x >= bx && x < bx + BOLT_W && y >= by && y < by + BOLT_H) {
    let col = 4, step = 0
    for (const r of range(BOLT_H)) {
      if (r <= y - by) {
        step = floor(hash(bolt.w, r, 61) * 3) - 1
        col = max(0, min(BOLT_W - 1, col + step))
      }
    }
    if (x - bx > col - 0.5 && x - bx < col + 0.5) c = charAt(P_BOLT, bolt.z, step < -0.5 ? GL_SLASH : step > 0.5 ? GL_BACK : GL_BAR)
  }

  // the neon signs: a vertical frame of tube glyphs with a lettered tile on each row
  for (const i of range(2)) {
    const sg = layout.at(vec2(i, 0))
    const gx = x - sg.x, gy = y - sg.y
    if (sg.z > 0.5 && gx > -0.5 && gx < 2.5 && gy > -0.5 && gy < 6.5) {
      const level = sg.w
      const k = floor(t * 1.5)
      // now and then one letter dims
      const dim = hash(k, i, 51) < 0.1 && floor(hash(k, i, 52) * 5) === gy - 1
      if (gy < 0.5 || gy > 5.5) {
        c = charAt(P_TUBE + i, 0.9 * level, gx > 0.5 && gx < 1.5 ? GL_DASH : GL_PLUS)
      } else if (gx > 0.5 && gx < 1.5) {
        c = charAt(P_LET + i * 2 + (dim ? 1 : 0), (dim ? 0.9 : 0.95) * level, WORDS.at(i * 5 + gy - 1))
      } else {
        c = charAt(P_TUBE + i, 0.9 * level, GL_BAR)
      }
    }
  }

  // two walkers with umbrellas, one going right and one left, stepping every third of a second
  for (const i of range(2)) {
    const sp = i > 0.5 ? 1.1 : 1.5
    const span = cols + 14
    const run = mod((i > 0.5 ? 0.98 : 0.97) * span + t * sp, span) - 7
    const wx = floor((i > 0.5 ? cols - run : run) - 3.5 + 0.5)
    const gx = x - wx, gy = y - (rows - 11)
    if (gx > -0.5 && gx < 6.5 && gy > -0.5 && gy < 7.5) {
      const s = sym(WALK.at(mod(floor(t * 3 + i), 2) * 8 + gy), gx)
      if (s > 0.5) {
        if (s < 2.5) c = tileAt(P_UMB + i * 2 + (s < 1.5 ? 1 : 0), 0.95, x, y, t)
        else if (s < 3.5) c = charAt(P_DRIP, 0.6, 6)
        else if (s < 4.5) c = charAt(P_HANDLE, 0.9, GL_BAR)
        else c = tileAt(P_DRIP + s - 3, 0.95, x, y, t)
      }
    }
  }
  return vec4(c.x / 255, c.y, c.z / 255, 1)
})

// how much of the scene shows over the chat column: a quarter, so the words stay easy to read
const keepAt = (x: number): number => {
  const inside = min(x - composer.x * size.x, composer.z * size.x - x)
  return 1 - 0.75 * clamp((inside + C) / (3 * C), 0, 1)
}

// a soft radial glow, brightest at its centre and gone at `radius`, laid over what is drawn
const glow = (col: vec4, point: vec2, centre: vec2, radius: number, color: vec3, a: number): vec4 => {
  const k = clamp(1 - length(vec2(point - centre)) / radius, 0, 1) * a * keepAt(centre.x)
  return vec4(vec4(color * k, k * 0.6) + col * (1 - k * 0.6))
}

const out = picture(p => {
  const cell = vec2(floor(p.point / C))
  const local = vec2(p.point - cell * C)
  const d = cells.at(cell)
  const pal = floor(d.x * 255 + 0.5), g = floor(d.z * 255 + 0.5)
  const a = d.y * keepAt((cell.x + 0.5) * C)

  // the faint grid
  let col = vec4(vec4(0.627, 0.706, 1, 1) * 0.05 * max(local.x < px ? 1 : 0, local.y < px ? 1 : 0))

  if (pal > 0.5 && a > 0.01) {
    // a tile: a rounded square inset 2 points
    const bg = BG.at(pal)
    if (bg.w > 0.5) {
      const q = max(abs(local - 7) - 2, 0)
      const cover = clamp(0.5 - (length(q) - 3) / px, 0, 1) * a
      col = vec4(vec4(bg.rgb * cover, cover) + col * (1 - cover))
    }
    // the glyph, 6 x 8.4 points, centred
    const B = 1.2
    const gx = floor((local.x - 4) / B), gy = floor((11.2 - local.y) / B)
    if (gx >= 0 && gx < 5 && gy >= 0 && gy < 7) {
      const rows = GLYPHS.at(g)
      const bits = gy < 4 ? rows[0] >> int((3 - gy) * 5 + 4 - gx) : rows[1] >> int((6 - gy) * 5 + 4 - gx)
      const on = unsigned(bits & 1) * a
      col = vec4(vec4(FG.at(pal) * on, on) + col * (1 - on))
    }
  }

  // sign glow, tinted by the sign's color
  const rowsN = ceilOf(size.y / C)
  for (const i of range(2)) {
    const sg = layout.at(vec2(i, 0))
    if (sg.z > 0.5) {
      const centre = vec2((sg.x + 1.5) * C, (rowsN - sg.y - 3.5) * C)
      col = glow(col, vec2(p.point), centre, 6 * C, i > 0.5 ? vec3(0.31, 0.89, 1) : vec3(1, 0.373, 0.635), 0.35 * sg.w)
    }
  }
  // lightning glow
  const bolt = layout.at(vec2(2, 0))
  if (bolt.z > 0.02) {
    const centre = vec2((bolt.x + BOLT_W / 2) * C, (rowsN - bolt.y - BOLT_H / 2) * C)
    col = glow(col, vec2(p.point), centre, 16 * C, vec3(0.663, 0.737, 1), 0.45 * bolt.z)
  }
  return col
})

export default shader({ fps: 30, passes: [layout, cells, out] })
