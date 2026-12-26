// Star Voyage, drawn as the themes-for-claude ASCII scene was: a ringed planet with a small moon circling it, a
// little rocket crossing the sky with a puffing trail, shooting stars, twinkling stars and slow dust, on a
// 14-point character grid.
//
// Two passes keep it light. `cells` works out the scene once per grid cell (about 140 x 80 on a laptop
// window), and `picture` only looks up each pixel's cell and draws its glyph from a 5 x 7 bitmap. The shooting
// star alone is drawn per pixel, as a smooth streak, since glyph tiles made it look blocky.
import {
  PI, abs, buffer, clamp, composer, cos, dot, exp, floor, int, length, max, min, mix, mod, picture, px,
  range, shader, sin, size, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const C = 14
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0-5 are the tile set, "St%;:X"; 6-9 the loose ones, ".:',o" (with ":" from the first set); the rest are fixed characters.
const GLYPHS = table([
  [476686,1582], [271304,8486], [845892,8563], [12672,12424], [12672,12672], [574788,10801], [0,396], [135424,0], [0,12424], [465,17966], [4255,4224], [532610,4368], [277,2048],
], 'int')
const GL_PLUS = 10, GL_GT = 11, GL_TILDE = 12
// the loose set, ".:',o", that halos are drawn with
const LOOSE = table([6, 4, 7, 8, 9])
// what a shooting star leaves along its tail: . + '
const SPARKS = table([6, GL_PLUS, 7])

// Colors by palette index: the glyph's color, and the tile behind it (fourth number 1) when it has one.
const FG = table([
  [0, 0, 0], [0.353, 0.227, 0.502], [0.192, 0.118, 0.306], [0.192, 0.118, 0.306], [0.192, 0.118, 0.306], [0.192, 0.118, 0.306], [0.192, 0.118, 0.306], [0.192, 0.118, 0.306], [0.192, 0.118, 0.306], [0.192, 0.118, 0.306], [0.192, 0.118, 0.306], [0.243, 0.149, 0.337], [0.243, 0.149, 0.337], [0.243, 0.149, 0.337], [0.243, 0.149, 0.337], [0.243, 0.149, 0.337], [0.243, 0.149, 0.337], [0.243, 0.149, 0.337], [0.243, 0.149, 0.337], [0.243, 0.149, 0.337], [0.314, 0.173, 0.325], [0.314, 0.173, 0.325], [0.314, 0.173, 0.325], [0.314, 0.173, 0.325], [0.314, 0.173, 0.325], [0.314, 0.173, 0.325], [0.314, 0.173, 0.325], [0.314, 0.173, 0.325], [0.314, 0.173, 0.325], [0.216, 0.133, 0.314], [0.216, 0.133, 0.314], [0.216, 0.133, 0.314], [0.216, 0.133, 0.314], [0.216, 0.133, 0.314], [0.216, 0.133, 0.314], [0.216, 0.133, 0.314], [0.216, 0.133, 0.314], [0.216, 0.133, 0.314], [0.165, 0.098, 0.275], [0.165, 0.098, 0.275], [0.165, 0.098, 0.275], [0.165, 0.098, 0.275], [0.165, 0.098, 0.275], [0.165, 0.098, 0.275], [0.165, 0.098, 0.275], [0.165, 0.098, 0.275], [0.165, 0.098, 0.275], [0.788, 0.651, 1], [1, 0.702, 0.278], [1, 0.82, 0.918], [0.604, 0.651, 0.847], [0.902, 0.925, 1], [1, 0.82, 0.918], [0.353, 0.376, 0.502], [0.29, 0.314, 0.439], [0.788, 0.804, 0.878], [0.416, 0.439, 0.565], [0.29, 0.314, 0.439], [0.353, 0.094, 0.22], [0.051, 0.227, 0.29], [1, 0.435, 0.71], [0.478, 0.227, 0], [1, 0.478, 0.239],
])
const BG = table([
  [0, 0, 0, 0], [0.902, 0.788, 1, 1], [0.216, 0.133, 0.341, 1], [0.263, 0.165, 0.42, 1], [0.31, 0.192, 0.494, 1], [0.361, 0.224, 0.573, 1], [0.408, 0.255, 0.647, 1], [0.455, 0.282, 0.722, 1], [0.506, 0.333, 0.773, 1], [0.557, 0.404, 0.796, 1], [0.608, 0.475, 0.82, 1], [0.275, 0.169, 0.376, 1], [0.333, 0.204, 0.463, 1], [0.396, 0.243, 0.545, 1], [0.455, 0.278, 0.631, 1], [0.518, 0.318, 0.714, 1], [0.576, 0.353, 0.796, 1], [0.627, 0.404, 0.847, 1], [0.667, 0.467, 0.863, 1], [0.706, 0.529, 0.878, 1], [0.353, 0.196, 0.369, 1], [0.427, 0.239, 0.447, 1], [0.506, 0.282, 0.529, 1], [0.584, 0.325, 0.612, 1], [0.663, 0.369, 0.694, 1], [0.741, 0.412, 0.776, 1], [0.792, 0.463, 0.824, 1], [0.812, 0.522, 0.843, 1], [0.835, 0.576, 0.863, 1], [0.243, 0.149, 0.353, 1], [0.298, 0.184, 0.431, 1], [0.353, 0.216, 0.51, 1], [0.408, 0.251, 0.588, 1], [0.459, 0.282, 0.667, 1], [0.514, 0.318, 0.745, 1], [0.565, 0.369, 0.796, 1], [0.612, 0.435, 0.816, 1], [0.655, 0.502, 0.839, 1], [0.188, 0.11, 0.306, 1], [0.227, 0.137, 0.376, 1], [0.271, 0.161, 0.443, 1], [0.314, 0.184, 0.514, 1], [0.353, 0.212, 0.58, 1], [0.396, 0.235, 0.647, 1], [0.443, 0.286, 0.698, 1], [0.502, 0.361, 0.729, 1], [0.561, 0.435, 0.761, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0.847, 0.863, 0.925, 1], [0.659, 0.682, 0.784, 1], [0, 0, 0, 0], [0.875, 0.894, 0.961, 1], [0.667, 0.694, 0.8, 1], [1, 0.435, 0.71, 1], [0.31, 0.89, 1, 1], [0, 0, 0, 0], [1, 0.702, 0.278, 1], [0, 0, 0, 0],
])
const P_NONE = 0, P_RING = 1, P_PLANET0_0 = 2, P_PLANET0_1 = 3, P_PLANET0_2 = 4, P_PLANET0_3 = 5, P_PLANET0_4 = 6, P_PLANET0_5 = 7, P_PLANET0_6 = 8, P_PLANET0_7 = 9, P_PLANET0_8 = 10, P_PLANET1_0 = 11, P_PLANET1_1 = 12, P_PLANET1_2 = 13, P_PLANET1_3 = 14, P_PLANET1_4 = 15, P_PLANET1_5 = 16, P_PLANET1_6 = 17, P_PLANET1_7 = 18, P_PLANET1_8 = 19, P_PLANET2_0 = 20, P_PLANET2_1 = 21, P_PLANET2_2 = 22, P_PLANET2_3 = 23, P_PLANET2_4 = 24, P_PLANET2_5 = 25, P_PLANET2_6 = 26, P_PLANET2_7 = 27, P_PLANET2_8 = 28, P_PLANET3_0 = 29, P_PLANET3_1 = 30, P_PLANET3_2 = 31, P_PLANET3_3 = 32, P_PLANET3_4 = 33, P_PLANET3_5 = 34, P_PLANET3_6 = 35, P_PLANET3_7 = 36, P_PLANET3_8 = 37, P_PLANET4_0 = 38, P_PLANET4_1 = 39, P_PLANET4_2 = 40, P_PLANET4_3 = 41, P_PLANET4_4 = 42, P_PLANET4_5 = 43, P_PLANET4_6 = 44, P_PLANET4_7 = 45, P_PLANET4_8 = 46, P_PLANET_HALO = 47, P_TRAIL_O = 48, P_TRAIL = 49, P_DUST = 50, P_STAR = 51, P_SPARK = 52, P_MOON_M = 53, P_MOON_m = 54, P_MOON_HALO = 55, P_HULL_B = 56, P_HULL_b = 57, P_HULL_W = 58, P_HULL_o = 59, P_NOSE = 60, P_FLAME_F = 61, P_FLAME_f = 62
// the rocket in its three flame frames, 13 x 5: B b W o (hull and window tiles), n nose, F f flame, 2 ints a row
const ROCKET = table([12288, 0, 17903616, 33, 68236903, 5443857, 17903616, 33, 12288, 0, 12288, 0, 17903728, 33, 68236902, 5443857, 17903728, 33, 12288, 0, 12288, 0, 17905408, 33, 68236912, 5443857, 17903616, 33, 12288, 0], 'int')

// the rocket's speed in cells a second, its width in cells
const SPEED = 4, ROCKET_W = 13
// A shooting star every 9 s, crossing 24 columns in 1.3 s; its tail is TAIL points long.
const EVERY = 9, FALL = 1.3, TAIL = 190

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


const rocketY = (t: number, rows: number): number => rows * 0.12 + 1.5 * sin(t * 0.9)

// A shooting star's head: x, y in points (y up), z how bright it is now (0 when none), w 1 when it falls left.
const dirOf = (left: number): vec2 => vec2(left > 0.5 ? -0.894 : 0.894, -0.447)
const meteor = (t: number, cols: number, rows: number): vec4 => {
  const k = floor(t / EVERY), f = (t - k * EVERY) / FALL
  if (f >= 1) return vec4(0, 0, 0, 0)
  const left = hash(k, 3, 0) < 0.5 ? 1 : 0
  const run = 24 * f * C
  const x = cols * (0.2 + 0.6 * hash(k, 1, 0)) * C + (left > 0.5 ? -run : run)
  const y = (rows - rows * (0.3 + 0.3 * hash(k, 2, 0))) * C - run * 0.5
  return vec4(x, y, sin(PI * f), left)
}

// Where a point sits against the streak: x how far back along the tail, y how far off its line.
const along = (point: vec2, m: vec4): vec2 => {
  const d = dirOf(m.w), r = vec2(point - m.xy)
  return vec2(-dot(r, d), abs(r.x * d.y - r.y * d.x))
}

// Moving parts the whole picture needs, worked out once a frame. Texel 0 is the planet: x, y its centre in
// cells (y counted from the top), z its radius. It sits in the top right corner, in the room right of the chat
// column, and shrinks to fit there on a narrow window instead of sliding under the words. Texel 1 is the
// rocket: x, y its top left cell, z its glow. Texel 2 is the small moon: x, y its top left cell, z 1 when it
// is in front of the planet. Texel 3 is the shooting star.
const layout: Buffer = buffer({ size: [4, 1], float: 32, filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = ceilOf(size.x / C), rows = ceilOf(size.y / C)
  const room = cols - composer.z * cols
  const R = clamp((room - 4) / 5.6, 3, 9)
  const cx = cols - 2.8 * R - 3, cy = R + 4
  if (p.cell.x < 0.5) return vec4(cx, cy, R, 0)
  if (p.cell.x < 1.5) {
    const span = cols + ROCKET_W * 2
    const rx = mod(0.3 * span + t * SPEED, span) - ROCKET_W
    return vec4(floor(rx - ROCKET_W / 2 + 0.5), floor(rocketY(t, rows) + 0.5), 0.3 + 0.05 * sin(t * 5), rx)
  }
  if (p.cell.x < 2.5) {
    const m = t * 0.35
    const behind = sin(m) < 0 && abs(cos(m) * R * 2.8) < R + 2
    return vec4(floor(cx + cos(m) * R * 2.8 - 2 + 0.5), floor(cy + sin(m) * R * 0.9 - 1.5 + 0.5), behind ? 0 : 1, 0)
  }
  return meteor(t, cols, rows)
})

// the small moon, 4 x 3: a lighter core ringed by darker cells
const moonSym = (gx: number, gy: number): number => {
  if (gx < -0.5 || gx > 3.5 || gy < -0.5 || gy > 2.5) return 0
  const core = gx > 0.5 && gx < 2.5
  if (gy > 0.5 && gy < 1.5) return core ? 2 : 1
  return core ? 1 : 0
}

const cells: Buffer = buffer({ scale: 1 / C, filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = ceilOf(size.x / C), rows = ceilOf(size.y / C)
  // the grid is counted from the top, as the old scene's was
  const x = p.cell.x, y = rows - 1 - p.cell.y
  const pl = layout.at(vec2(0, 0)), rk = layout.at(vec2(1, 0)), mn = layout.at(vec2(2, 0)), ms = layout.at(vec2(3, 0))
  let c = vec3(0, 0, 0)

  // the planet, its ring a band of tiles with a slow shimmer, and a halo of loose glyphs
  const R = pl.z
  const dx = x + 0.5 - pl.x, dy = y + 0.5 - pl.y, d = length(vec2(dx, dy))
  const ringX = dx / (R * 2.1), ringY = (dy - dx * 0.12) / (R * 0.5)
  const ring = ringX * ringX + ringY * ringY
  const onRing = ring > 0.78 && ring < 1.05
  const front = dy + dx * 0.12 > 0
  if (onRing && (front || d > R)) {
    c = tileAt(P_RING, (0.55 + 0.25 * sin(dx * 0.6 - t * 1.5)) * (d > R ? 0.8 : 1), x, y, t)
  } else if (d <= R) {
    const bi = floor((dy / R + 1) * 2.5 + 0.4 * sin(dx * 0.5 + t * 0.3))
    const band = bi < 0 ? 0 : mod(bi, 5)
    // lit from the upper left, in nine steps from dark to bright
    const level = floor((clamp((-dx - dy) / (R * 1.6), -0.55, 0.25) + 0.55) * 10 + 0.5)
    c = tileAt(P_PLANET0_0 + band * 9 + level, 0.92, x, y, t)
  } else if ((onRing || d <= R + 1.5) && hash(x, y, 3) < 0.35) {
    c = charAt(P_PLANET_HALO, 0.22, LOOSE.at(pick(x, y, t, 5)))
  } else {
    // the rocket's trail: puffs left where it was a moment ago, fading with distance
    const td = rk.w - ROCKET_W / 2 - x
    const ty = rocketY(t - td / SPEED, rows) + 2
    if (td > 0 && td < 16 && abs(y - ty) < 0.7 && hash(x, y, floor(t * 3)) < 0.55 - td * 0.025) {
      c = td < 5 ? charAt(P_TRAIL_O, 0.6 * (1 - td / 16), 9) : charAt(P_TRAIL, 0.6 * (1 - td / 16), 6)
    } else if (hash(floor(x + t * 0.8), y, 17) < 0.004) {
      // slow dust drifting left
      c = charAt(P_DUST, 0.35, 6)
    } else {
      const s = hash(x, y, 9)
      if (s < 0.018) c = charAt(P_STAR, 0.2 + 0.5 * (0.5 + 0.5 * sin(t * (1 + s * 200) + s * 1000)), s < 0.018 / 3 ? GL_PLUS : 6)
    }
  }

  // the small moon, with a halo of loose glyphs when it is in front
  if (mn.z > 0.5) {
    const gx = x - mn.x, gy = y - mn.y
    const s = moonSym(gx, gy)
    if (s > 0.5) {
      c = tileAt(P_MOON_M + 2 - s, s > 1.5 ? 0.95 : 0.9, x, y, t)
    } else if (gx > -1.5 && gx < 4.5 && gy > -1.5 && gy < 3.5 && c.x < 0.5 && hash(gx + 50, gy + 50, 5) < 0.45) {
      let near = 0
      for (const j of range(9)) near = max(near, moonSym(gx + mod(j, 3) - 1, gy + floor(j / 3) - 1) > 0.5 ? 1 : 0)
      if (near > 0.5) c = charAt(P_MOON_HALO, 0.3, LOOSE.at(pick(gx, gy, t, 5)))
    }
  }

  // the rocket, its flame shifting between three shapes
  const rgx = x - rk.x, rgy = y - rk.y
  if (rgx > -0.5 && rgx < 12.5 && rgy > -0.5 && rgy < 4.5) {
    const s = sym(ROCKET.at((mod(floor(t * 5), 3) * 5 + rgy) * 2 + floor(rgx / 7)), mod(rgx, 7))
    if (s > 0.5) c = s < 4.5 ? tileAt(P_HULL_B + s - 1, 0.95, x, y, t) : s < 5.5 ? charAt(P_NOSE, 0.8, GL_GT) : s < 6.5 ? tileAt(P_FLAME_F, 0.9, x, y, t) : charAt(P_FLAME_f, 0.8, GL_TILDE)
  }

  // sparks: a few loose glyphs along the shooting star's tail, fading toward its end
  if (ms.z > 0) {
    const q = along(vec2((p.cell + 0.5) * C), ms)
    if (q.x > C && q.x < TAIL && q.y < C * 1.2 && hash(x, y, floor(t / EVERY) + 77) < 0.45) {
      c = charAt(P_SPARK, 0.6 * ms.z * (1 - q.x / TAIL), SPARKS.at(floor(hash(y, x, 31) * 3)))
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

    // the planet's violet glow and the rocket's engine glow
  const pl = layout.at(vec2(0, 0)), rk = layout.at(vec2(1, 0))
  const rowsN = ceilOf(size.y / C)
  col = glow(col, vec2(p.point), vec2((floor(pl.x) + 0.5) * C, (rowsN - floor(pl.y) - 0.5) * C), pl.z * 2.2 * C, vec3(0.608, 0.373, 0.839), 0.22)
  col = glow(col, vec2(p.point), vec2((rk.x + ROCKET_W / 2) * C, (rowsN - rk.y - 2.5) * C), 5 * C, vec3(1, 0.702, 0.278), rk.z)

  // the shooting star: a thin streak that thins and fades toward its tail, and a soft glow at its head
  const m = layout.at(vec2(3, 0))
  if (m.z > 0) {
    const q = along(vec2(p.point), m)
    const u = clamp(q.x / TAIL, 0, 1)
    const width = 0.4 + 1.4 * (1 - u)
    const streak = q.x > 0 && q.x < TAIL ? (1 - u) * (1 - u) * clamp((width - q.y) / px, 0, 1) : 0
    const r = vec2(p.point - m.xy)
    const halo = exp(-dot(r, r) / 18) + 0.35 * exp(-dot(r, r) / 260)
    const s = clamp((0.95 * streak + halo) * m.z * keepAt(p.point.x), 0, 1)
    const c = mix(mix(vec3(1, 0.953, 0.984), vec3(1, 0.82, 0.918), clamp(u * 2, 0, 1)), vec3(0.902, 0.925, 1), clamp(u * 2 - 1, 0, 1))
    col = vec4(vec4(c * s, s) + col * (1 - s))
  }
  return col
})

export default shader({ fps: 30, passes: [layout, cells, out] })
