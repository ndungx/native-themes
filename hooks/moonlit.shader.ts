// Moonlit, drawn as the themes-for-claude ASCII scene was: a crescent moon of glyph tiles, twinkling stars,
// four clouds drifting cell by cell and a shooting star every so often, on a 14-point character grid.
//
// Two passes keep it light. `cells` works out the scene once per grid cell (about 140 x 80 on a laptop
// window), and `picture` only looks up each pixel's cell and draws its glyph from a 5 x 7 bitmap. The
// shooting star alone is drawn per pixel, as a smooth streak, since glyph tiles made it look blocky.
import {
  PI, abs, buffer, clamp, composer, dot, exp, floor, int, length, max, min, mix, mod, picture, px, range,
  shader, sin, size, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const C = 14
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0 S, 1 t, 2 %, 3 ;, 4 :, 5 X, 6 ., 7 ', 8 ,, 9 o, 10 +, 11 \, 12 /
const GLYPHS = table([
  [476686, 1582], [271304, 8486], [845892, 8563], [12672, 12424], [12672, 12672], [574788, 10801], [0, 396],
  [135424, 0], [0, 12424], [465, 17966], [4255, 4224], [540932, 2081], [33860, 8720],
], 'int')
// the loose set, ".:',o", that halos are drawn with
const LOOSE = table([6, 4, 7, 8, 9])
// what a shooting star leaves along its tail: . + '
const SPARKS = table([6, 10, 7])

// x, y as fractions of the grid, width in cells, cells a second
const CLOUDS = table([[0.08, 0.14, 26, 0.6], [0.55, 0.36, 22, 0.45], [0.3, 0.6, 24, 0.5], [0.85, 0.8, 18, 0.7]])
const NIGHT = table([0.35, 0.5, 0.65, 0.82])

// What a cell holds, kept in `cells` as kind / 16. Each kind has its own colors in `picture`.
const STAR = 1, MOON = 2, MOON_HALO = 3, CLOUD = 4, CLOUD_HALO = 5, SPARK = 6

// the shooting star's tail, in points
const TAIL = 260

const hash = (a: number, b: number, c: number): number => {
  let h = int(a) * 374761393 ^ int(b) * 668265263 ^ int(c) * 1442695041
  h = int(h ^ (h >>> 13)) * 1274126177
  return unsigned(h ^ (h >>> 16)) / 4294967296
}

const sceneTime = (): number => time * v.speed * (1 - still)

// a tile's glyph changes a little over once a second, each cell on its own beat
const pick = (sx: number, sy: number, t: number, n: number): number =>
  floor(hash(sx, sy, floor(t * 1.2 + hash(sy, sx, 0) * 7)) * n)

const inCloud = (gx: number, gy: number, w: number): number => {
  if (gx < 0 || gx > w || gy < 0 || gy > 5) return 0
  const cx = w / 2
  const e1 = ((gx - cx) / (w / 2)) * ((gx - cx) / (w / 2)) + ((gy - 3) / 1.6) * ((gy - 3) / 1.6)
  const e2 = ((gx - cx - w * 0.1) / (w * 0.28)) * ((gx - cx - w * 0.1) / (w * 0.28)) + ((gy - 1.4) / 1.2) * ((gy - 1.4) / 1.2)
  return min(e1, e2) <= 1 ? 1 : 0
}

// A shooting star every 12 s of scene time, crossing 520 points in 1.2 s at a shallow angle down.
// x, y: its head in points (y up); z: how bright it is now (0 when none); w: 1 when it falls to the left.
const dirOf = (left: number): vec2 => vec2(left > 0.5 ? -0.87 : 0.87, -0.5)
const meteor = (t: number): vec4 => {
  const k = floor(t / 12), f = (t - k * 12) / 1.2
  if (f >= 1) return vec4(0, 0, 0, 0)
  const left = hash(k, 3, 0) < 0.5 ? 1 : 0
  const start = vec2(size.x * (0.15 + 0.7 * hash(k, 1, 0)), size.y * (0.95 - 0.25 * hash(k, 2, 0)))
  return vec4(vec2(start + dirOf(left) * (520 * f)), sin(PI * f), left)
}

// Where a point sits against the streak: x how far back along the tail, y how far off its line.
const along = (point: vec2, m: vec4): vec2 => {
  const d = dirOf(m.w), r = vec2(point - m.xy)
  return vec2(-dot(r, d), abs(r.x * d.y - r.y * d.x))
}

// how much of the scene shows over the chat column: a quarter, so the words stay easy to read
const keepAt = (x: number): number => {
  const inside = min(x - composer.x * size.x, composer.z * size.x - x)
  return 1 - 0.75 * clamp((inside + C) / (3 * C), 0, 1)
}

const cells: Buffer = buffer({ scale: 1 / C, filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = size.x / C, rows = size.y / C
  // the grid is counted from the top, as the old scene's was
  // (less a hair, so a height that is a whole number of cells still has a row 0)
  const x = p.cell.x, y = floor(rows - 0.001) - p.cell.y
  let kind = 0, a = 0, g = 0

  // stars
  const s = hash(x, y, 9)
  if (s < 0.014) {
    kind = STAR
    a = 0.2 + 0.5 * (0.5 + 0.5 * sin(t * (1 + s * 200) + s * 1000))
    g = s < 0.014 / 3 ? 10 : 6
  }

  // The crescent moon sits in the top right corner, in the room right of the chat column: on a narrow
  // window it shrinks to fit there rather than slide under the words.
  const room = cols - composer.z * cols
  const R = clamp((room - 4) / 2, 3.5, 6.5)
  const mx = floor(cols - R - 2.5 + 0.5), my = floor(R + 2.5 + 0.5)
  const d1 = length(vec2(x - mx, y - my)), d2 = length(vec2(x - mx - 3.4 * R / 6.5, y - my + 1.8 * R / 6.5))
  if (d1 <= R && d2 > R * 0.85) {
    kind = MOON
    a = 0.9
    g = pick(x, y, t, 6)
  } else if (d1 <= R + 1.6 && d2 > R * 0.85 + 0.6 && hash(x, y, 5) < 0.45) {
    kind = MOON_HALO
    a = 0.25 + 0.15 * sin(t * 2 + x)
    g = LOOSE.at(pick(x, y, t, 5))
  }

  // clouds, moved a whole cell at a time
  for (const i of range(4)) {
    const c = CLOUDS.at(i)
    const w = c.z, span = cols + w * 2
    const ox = floor(mod(c.x * span + t * c.w, span) - w - w / 2 + 0.5), oy = floor(c.y * rows - 3 + 0.5)
    const gx = x - ox, gy = y - oy
    if (inCloud(gx, gy, w) > 0) {
      kind = CLOUD
      a = NIGHT.at(min(3, floor(4 * gx / (w + 1))))
      g = pick(gx + i * 997, gy, t, 6)
    } else if (gx >= -1 && gx <= w + 1 && gy >= -1 && gy <= 6 && hash(gx + 50, gy + 50, 5) < 0.45) {
      let near = 0
      for (const j of range(9)) near = max(near, inCloud(gx + mod(j, 3) - 1, gy + floor(j / 3) - 1, w))
      if (near > 0) {
        kind = CLOUD_HALO
        a = 0.3
        g = LOOSE.at(pick(gx + i * 997, gy, t, 5))
      }
    }
  }

  // sparks: a few loose glyphs along the shooting star's tail, fading toward its end
  const m = meteor(t)
  if (m.z > 0) {
    const q = along(vec2((p.cell + 0.5) * C), m)
    if (q.x > C && q.x < TAIL && q.y < C * 1.2 && hash(x, y, floor(t / 12) + 77) < 0.45) {
      kind = SPARK
      a = 0.6 * m.z * (1 - q.x / TAIL)
      g = SPARKS.at(floor(hash(y, x, 31) * 3))
    }
  }
  return vec4(kind / 16, clamp(a, 0, 1), g / 16, 1)
})

const fgOf = (kind: number): vec3 => {
  if (kind === MOON) return vec3(0.227, 0.208, 0.141)
  if (kind === MOON_HALO) return vec3(0.851, 0.788, 0.561)
  if (kind === CLOUD) return vec3(0.094, 0.129, 0.29)
  if (kind === CLOUD_HALO) return vec3(0.557, 0.635, 0.902)
  if (kind === SPARK) return vec3(1, 0.965, 0.816)
  return vec3(0.859, 0.886, 0.961)
}
const bgOf = (kind: number): vec3 =>
  kind === MOON ? vec3(0.851, 0.788, 0.561) : vec3(0.439, 0.533, 0.847)

const out = picture(p => {
  const cell = vec2(floor(p.point / C))
  const local = vec2(p.point - cell * C)
  const d = cells.at(cell)
  const kind = floor(d.x * 16 + 0.5), g = floor(d.z * 16 + 0.5)
  const a = d.y * keepAt((cell.x + 0.5) * C)

  // the faint grid
  let col = vec4(vec4(0.627, 0.706, 1, 1) * 0.05 * max(local.x < px ? 1 : 0, local.y < px ? 1 : 0))

  if (kind > 0.5 && a > 0.01) {
    // a tile: a rounded square inset 2 points
    if (kind === MOON || kind === CLOUD) {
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

  // the shooting star: a thin streak that thins and fades toward its tail, and a soft glow at its head
  const m = meteor(sceneTime())
  if (m.z > 0) {
    const q = along(vec2(p.point), m)
    const u = clamp(q.x / TAIL, 0, 1)
    const width = 0.4 + 1.4 * (1 - u)
    const streak = q.x > 0 && q.x < TAIL ? (1 - u) * (1 - u) * clamp((width - q.y) / px, 0, 1) : 0
    const r = vec2(p.point - m.xy)
    const glow = exp(-dot(r, r) / 18) + 0.35 * exp(-dot(r, r) / 260)
    const s = clamp((0.95 * streak + glow) * m.z * keepAt(p.point.x), 0, 1)
    const c = mix(vec3(0.859, 0.886, 0.961), vec3(1, 0.965, 0.816), 1 - u)
    col = vec4(vec4(c * s, s) + col * (1 - s))
  }
  return col
})

export default shader({ fps: 30, passes: [cells, out] })
