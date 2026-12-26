// Koi Pond, drawn as the themes-for-claude ASCII scene was: three koi circling between lily pads and lotus
// flowers, rings spreading on the water, drifting petals and a deeper patch in the middle, on a 14-point
// character grid.
//
// Three passes keep it light. `spine` places twenty-one points along each fish a frame, `cells` composes the
// pond once per grid cell (about 100 x 60 on a laptop window), and `picture` only looks up each pixel's cell
// and draws its tile and 5 x 7 glyph.
import {
  PI, abs, atan, buffer, clamp, composer, cos, floor, int, length, max, min, mod, picture, px, range,
  shader, sin, size, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const C = 14
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0-5 are the tile glyphs, 6-23 the water's letters "abcdeghkmnopqtu_.*", 24 is +.
const GLYPHS = table([
  [476686, 1582], // S
  [271304, 8486], // t
  [845892, 8563], // %
  [12672, 12424], // ;
  [12672, 12672], // :
  [574788, 10801], // X
  [449, 15919], // a
  [541649, 17982], // b
  [464, 16942], // c
  [34289, 17967], // d
  [465, 32270], // e
  [15921, 15406], // g
  [541649, 17969], // h
  [541268, 25234], // k
  [853, 22197], // m
  [977, 17969], // n
  [465, 17966], // o
  [977, 31248], // p
  [497, 15393], // q
  [271304, 8486], // t
  [561, 18029], // u
  [0, 31], // _
  [0, 396], // .
  [21983, 15008], // *
  [4255, 4224], // +
], 'int')
// the codes of the 32 palette rows below: 1 pad, 2 rim, 3 vein, 4 petal, 5 inner, 6 heart, 7 lily shadow,
// 8 drifting petal, 9 deep water, 10-17 koi w r k g l e f F, 18-22 their darker rims, 23 koi shadow,
// 30 ripple, 31 letter, 32 glint
const BG = table([
  [0.361, 0.604, 0.263, 0.93],
  [0.247, 0.478, 0.192, 0.93],
  [0.525, 0.753, 0.4, 0.93],
  [0.949, 0.545, 0.722, 0.95],
  [0.976, 0.765, 0.855, 0.95],
  [0.965, 0.816, 0.247, 0.97],
  [0.043, 0.204, 0.188, 0.35],
  [0.957, 0.714, 0.8, 0.85],
  [0.051, 0.227, 0.22, 1],
  [0.953, 0.933, 0.898, 0.95],
  [0.871, 0.227, 0.165, 0.95],
  [0.122, 0.11, 0.106, 0.95],
  [0.949, 0.71, 0.173, 0.95],
  [0.973, 0.843, 0.412, 0.95],
  [0.071, 0.047, 0.039, 0.97],
  [0.902, 0.886, 0.847, 0.78],
  [0.961, 0.8, 0.31, 0.8],
  [0.8, 0.784, 0.754, 0.95],
  [0.731, 0.191, 0.138, 0.95],
  [0.102, 0.092, 0.089, 0.95],
  [0.797, 0.596, 0.145, 0.95],
  [0.817, 0.708, 0.346, 0.95],
  [0.043, 0.204, 0.188, 0.4],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 1],
  [0, 0, 0, 1],
  [0, 0, 0, 1],
])
const FG = table([
  [0.173, 0.333, 0.125],
  [0.114, 0.239, 0.082],
  [0.227, 0.416, 0.165],
  [0.541, 0.176, 0.333],
  [0.635, 0.275, 0.431],
  [0.478, 0.353, 0.031],
  [0.043, 0.204, 0.188],
  [0.541, 0.176, 0.333],
  [0.051, 0.227, 0.22],
  [0.647, 0.624, 0.58],
  [0.431, 0.078, 0.047],
  [0.416, 0.396, 0.376],
  [0.478, 0.322, 0.031],
  [0.541, 0.38, 0.063],
  [0.353, 0.314, 0.29],
  [0.604, 0.58, 0.541],
  [0.541, 0.38, 0.063],
  [0.647, 0.624, 0.58],
  [0.431, 0.078, 0.047],
  [0.416, 0.396, 0.376],
  [0.478, 0.322, 0.031],
  [0.541, 0.38, 0.063],
  [0.043, 0.204, 0.188],
  [0, 0, 0],
  [0, 0, 0],
  [0, 0, 0],
  [0, 0, 0],
  [0, 0, 0],
  [0, 0, 0],
  [0.839, 0.945, 0.91],
  [0.812, 0.933, 0.902],
  [0.91, 0.984, 0.965],
])
// pads: x, y as fractions of the pond, radius, the angle of the notch
const LILIES = table([[.8, .06, 4.2, 2.4], [.95, .14, 6.5, 2], [.99, .42, 5, 2.8], [.01, .55, 5.5, .2], [.2, .97, 4.8, -1.6], [.04, .95, 6.5, -.9], [.97, .95, 5.5, -2.2]])
const LOTUS = table([[.82, .08, 3.2], [.18, .87, 3.2]])
// body half-width along the fish, head to tail
const CARP_R = table([1.8, 2.8, 3.4, 3.8, 3.9, 3.9, 3.7, 3.4, 3, 2.6, 2.2, 1.8, 1.4, 1.1, .9, .8])
// the loop each fish swims: centre x, centre y, radius x, radius y (the second and third fish circle the other way)
const CARP_LOOPS = table([[.74, .3, .15, .17], [.26, .42, .13, .24], [.56, .66, .2, .12]])
// markings: along the body, across it, radius, colour code (11 red, 12 black); the first four are the first fish's
const SPOTS = table([[2, .6, 1.3, 11], [5.5, 1.6, 1.9, 11], [9.5, -1.3, 1.8, 11], [13, .8, 1.2, 11],
  [1, 0, 1.5, 11], [3.5, -1.6, 1.9, 12], [6, 1.2, 2.2, 11], [8, 2, 1.6, 12], [10, -1, 2, 11], [12, -.6, 1.6, 12], [14.5, .4, 1.2, 12]])


const PAD = 1, RIM = 2, VEIN = 3, PETAL = 4, INNER = 5, HEART = 6, LILY_SHADOW = 7, DRIFT = 8, DEEP = 9
const KOI = 10, KOI_SHADOW = 23, RIPPLE = 30, LETTER = 31, GLINT = 32
// points along a fish, and how many of them are body rather than tail
const SPINE = 21, SPINE_BODY = 16

const hash = (a: number, b: number, c: number): number => {
  let h = int(a) * 374761393 ^ int(b) * 668265263 ^ int(c) * 1442695041
  h = int(h ^ (h >>> 13)) * 1274126177
  return unsigned(h ^ (h >>> 16)) / 4294967296
}

const sceneTime = (): number => time * v.speed * (1 - still)

const pick = (sx: number, sy: number, t: number, n: number): number =>
  floor(hash(sx, sy, floor(t * 1.2 + hash(sy, sx, 0) * 7)) * n)

const keepAt = (x: number): number => {
  const inside = min(x - composer.x * size.x, composer.z * size.x - x)
  return 1 - 0.75 * clamp((inside + C) / (3 * C), 0, 1)
}

const round = (x: number): number => floor(x + 0.5)

// How far apart the points along a fish sit, in cells: the fish keeps its size on any window.
const stride = (cols: number): number => clamp(cols / 90, 0.5, 0.75)

// Each fish circles an ellipse, the second and third the other way round, a little faster each.
const heading = (i: number): number => (i === 0 ? 1 : -1)
const angleAt = (i: number, s: number): number => s * heading(i) + i * 2
const loopAt = (i: number, s: number, cols: number, rows: number): vec2 => {
  const l = CARP_LOOPS.at(i)
  const a = angleAt(i, s)
  return vec2(cols * (l.x + l.z * cos(a)), rows * (l.y + l.w * sin(a)))
}

// Points down the fish from the head, taken by stepping back along its loop a stride at a time.
const spine: Buffer = buffer({ size: [24, 3], float: 32, filter: 'nearest' }, p => {
  const cols = -floor(-size.x / C), rows = -floor(-size.y / C)
  const i = p.cell.y
  const l = CARP_LOOPS.at(i)
  let s = sceneTime() * (0.06 + i * 0.01)
  for (const j of range(SPINE)) {
    if (j < p.cell.x) {
      const a = angleAt(i, s)
      const speed = length(vec2(cols * l.z * sin(a), rows * l.w * cos(a)))
      s -= stride(cols) / max(speed, 0.001)
    }
  }
  return vec4(loopAt(i, s, cols, rows), 0, 0)
})

// What a cell of a fish holds: x the code (0 for none), y and z the seed of its glyph. (wx, wy) is the
// cell's centre.
const fishAt = (i: number, wx: number, wy: number, t: number, cols: number): vec3 => {
  const z = stride(cols)
  let d = 1000000, u = 0
  for (const j of range(SPINE)) {
    const q = spine.at(vec2(j, i))
    const e = length(vec2(wx - q.x, wy - q.y))
    if (e < d) {
      d = e
      u = j
    }
  }
  const q = spine.at(vec2(u, i))
  const ahead = spine.at(vec2(max(0, u - 1), i)), behind = spine.at(vec2(min(SPINE - 1, u + 1), i))
  const span = max(length(vec2(ahead.x - behind.x, ahead.y - behind.y)), 0.000001)
  const nx = -(ahead.y - behind.y) / span, ny = (ahead.x - behind.x) / span
  const dx = (wx - q.x) / z, dy = (wy - q.y) / z
  d = d / z
  // across the body, with the back half swishing side to side
  const swish = sin(t * 3.2 + i * 2) * 1.3 * max(0, u - 9) / 11
  const w = dx * nx + dy * ny - swish
  const aw = abs(w)
  const finCode = i === 2 ? KOI + 7 : KOI + 6
  const radius = CARP_R.at(u)
  const paddle = 4.8 + 0.7 * sin(t * 2.4 + i)
  let code = 0
  if (u < SPINE_BODY && aw <= radius && d <= radius + 1) {
    if (u >= 1 && u <= 2 && abs(aw - 1.8) < 0.55) {
      code = KOI + 5
    } else {
      let key = i === 2 ? KOI + 3 : KOI
      const count = i === 0 ? 4 : i === 1 ? 7 : 0
      const first = i === 0 ? 0 : 4
      let found = 0
      for (const k of range(7)) {
        const sp = SPOTS.at(first + k)
        if (k < count && found < 0.5 && length(vec2(u - sp.x, w - sp.y)) < sp.z) {
          found = 1
          key = sp.w
        }
      }
      if (i === 2 && aw < 0.9 && u > 1) key = KOI + 4
      // the dark rim along the edge
      code = aw > radius - 0.8 ? key + 8 : key
    }
  } else if (u >= SPINE_BODY) {
    const tail = u - SPINE_BODY + (u === SPINE - 1 ? max(0, dy * nx - dx * ny) : 0)
    if (aw <= 0.7 + min(tail, 4.5) * 0.5 && tail <= 4 + aw * 0.8 && !(tail > 4 && aw < (tail - 4) * 1.4 + 0.5)) code = finCode
  } else if (u >= 3 && u <= 8 && ((u - 5.5) / 2.2) * ((u - 5.5) / 2.2) + ((aw - paddle) / 1.6) * ((aw - paddle) / 1.6) <= 1) {
    code = finCode
  } else if (u >= 9 && u <= 12 && ((u - 10.5) / 1.3) * ((u - 10.5) / 1.3) + ((aw - 3) / 1.1) * ((aw - 3) / 1.1) <= 1) {
    code = finCode
  }
  return vec3(code, u + i * 1037, round(w * 1.5))
}

// Whether a fish can reach this cell at all: its loop's box and the length of the fish.
const nearLoop = (i: number, wx: number, wy: number, cols: number, rows: number): number => {
  const l = CARP_LOOPS.at(i)
  return abs(wx - cols * l.x) < cols * l.z + 8 && abs(wy - rows * l.y) < rows * l.w + 8 ? 1 : 0
}

// The lily pad or lotus flower over a cell, as a palette code, or 0.
const lilyAt = (x: number, y: number, cols: number, rows: number, t: number): number => {
  const px0 = x + 0.5, py0 = y + 0.5
  let res = 0
  for (const i of range(2)) {
    const l = LOTUS.at(i)
    const dx = px0 - l.x * cols, dy = py0 - l.y * rows
    const d = length(vec2(dx, dy)), th = atan(dy, dx)
    const r = l.z * (0.55 + 0.45 * abs(cos(4 * th + l.x * 9))) * (1 + 0.07 * sin(t * 0.8 + l.x * 5))
    if (res === 0) res = d < 0.9 ? HEART : d < r * 0.55 ? INNER : d < r ? PETAL : 0
  }
  for (const i of range(7)) {
    const l = LILIES.at(i)
    const dx = px0 - l.x * cols, dy = py0 - l.y * rows
    const d = length(vec2(dx, dy)), th = atan(dy, dx)
    const off = abs(mod(th - l.w + 3 * PI, 2 * PI) - PI)
    if (res === 0 && d <= l.z && !(off < 0.3 && d > 0.4)) {
      const spoke = abs(mod((th - l.w) * 11 / (2 * PI), 1) - 0.5)
      res = d > l.z - 0.8 ? RIM : d < 0.8 || (d > 1.2 && spoke > 0.5 - 0.35 / d) ? VEIN : PAD
    }
  }
  return res
}

const cells: Buffer = buffer({ scale: 1 / C, filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = -floor(-size.x / C), rows = -floor(-size.y / C)
  // the grid is counted from the top, as the old scene's was
  const x = p.cell.x, y = floor(size.y / C) - p.cell.y
  let code = 0, a = 0, g = 0, sx = x, sy = y

  // water: glints, letters, a deeper patch, rings, a drifting petal; lily pads and their shadows over it
  const s = hash(x, y, 9)
  if (s < 0.004) {
    code = GLINT
    a = 0.2 + 0.5 * (0.5 + 0.5 * sin(t * (1 + s * 200) + s * 1000))
    g = s < 0.004 / 3 ? 24 : 22
  }
  if (hash(x, y, 71) < 0.03) {
    code = LETTER
    a = 0.2
    g = 6 + floor(hash(x, y, 72) * 18)
  }
  const deep = ((x - cols * 0.5) / (cols * 0.2)) * ((x - cols * 0.5) / (cols * 0.2))
    + ((y - rows * 0.45) / (rows * 0.28)) * ((y - rows * 0.45) / (rows * 0.28))
  if (deep < 1) {
    code = DEEP
    a = 0.45 * (1 - deep)
  }
  // rings: a thin double ring spreading from five spots, each fading as it grows
  let ring = 0, ringA = 0
  for (const i of range(5)) {
    const rr = mod(t * 1.6 + i * 3.7, 10)
    const d = length(vec2(x - hash(i, 61, 0) * cols, y - hash(i, 62, 0) * rows))
    if (ring < 0.5 && (abs(d - rr) < 0.5 || abs(d - rr + 2.2) < 0.5) && hash(x, y, 63) < 0.7) {
      ring = 1
      ringA = 0.4 * (1 - rr / 10)
    }
  }
  if (ring > 0.5) {
    code = RIPPLE
    a = ringA
    g = 16
  }
  if (hash(x - floor(t * 0.3), y + floor(t * 0.12), 77) < 0.004) {
    code = DRIFT
    a = 0.85
    g = pick(x, y, t, 6)
  }
  if (lilyAt(x - 1, y - 1, cols, rows, t) > 0) {
    code = LILY_SHADOW
    a = 0.35
  }
  const lily = lilyAt(x, y, cols, rows, t)
  if (lily > 0) {
    code = lily
    a = BG.at(lily - 1).w
    g = pick(x, y, t, 6)
  }

  // the fish, one after another: each one's shadow a cell down and right, then the fish
  for (const i of range(3)) {
    if (nearLoop(i, x + 0.5, y + 0.5, cols, rows) > 0) {
      const sh = fishAt(i, x - 0.5, y - 0.5, t, cols)
      if (sh.x > 0 && (code < KOI || code > KOI_SHADOW - 1)) {
        code = KOI_SHADOW
        a = 0.4
      }
      const f = fishAt(i, x + 0.5, y + 0.5, t, cols)
      if (f.x > 0) {
        code = f.x
        a = BG.at(f.x - 1).w
        g = pick(f.y, f.z, t, 6)
      }
    }
  }
  return vec4(code / 64, clamp(a, 0, 1), g / 32, 1)
})

const out = picture(p => {
  const cell = vec2(floor(p.point / C))
  const local = vec2(p.point - cell * C)
  const d = cells.at(cell)
  const code = floor(d.x * 64 + 0.5), g = floor(d.z * 32 + 0.5)
  const a = d.y * keepAt((cell.x + 0.5) * C)

  // the faint grid
  let col = vec4(vec4(0.627, 0.706, 1, 1) * 0.05 * max(local.x < px ? 1 : 0, local.y < px ? 1 : 0))

  if (code > 0.5 && a > 0.01) {
    // a tile: a rounded square inset 2 points
    if (code < RIPPLE) {
      const q = max(abs(local - 7) - 2, 0)
      const cover = clamp(0.5 - (length(q) - 3) / px, 0, 1) * a
      col = vec4(vec4(BG.at(code - 1).rgb * cover, cover) + col * (1 - cover))
    }
    // the glyph, 6 x 8.4 points, centred; shadows and the deep patch have none
    const B = 1.2
    const gx = floor((local.x - 4) / B), gy = floor((11.2 - local.y) / B)
    if (code !== LILY_SHADOW && code !== DEEP && code !== KOI_SHADOW && gx >= 0 && gx < 5 && gy >= 0 && gy < 7) {
      const rows = GLYPHS.at(g)
      const bits = gy < 4 ? rows[0] >> int((3 - gy) * 5 + 4 - gx) : rows[1] >> int((6 - gy) * 5 + 4 - gx)
      const on = unsigned(bits & 1) * a
      col = vec4(vec4(FG.at(code - 1) * on, on) + col * (1 - on))
    }
  }
  return col
})

export default shader({ fps: 30, passes: [spine, cells, out] })
