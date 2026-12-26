// Snow Cabin, drawn as the themes-for-claude ASCII scene was: a log cabin with a warm window and curling smoke
// under snowy peaks, pines swaying, snow falling and a few stars, on a 14-point character grid.
//
// Two passes keep it light. `cells` works out the scene once per grid cell (about 140 x 80 on a laptop
// window), and `picture` only looks up each pixel's cell and draws its glyph from a 5 x 7 bitmap.
import {
  abs, buffer, clamp, composer, floor, int, length, max, min, mod, picture, pow, px, range,
  shader, sin, size, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const C = 14
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0-5 are the tile set, "St%;:X"; 6-9 the loose ones, ".:',o" (with ":" from the first set); the rest are fixed characters.
const GLYPHS = table([
  [476686,1582], [271304,8486], [845892,8563], [12672,12424], [12672,12672], [574788,10801], [0,396], [135424,0], [0,12424], [465,17966], [4782,21632], [277,2048], [4255,4224],
], 'int')
const GL_STAR = 10, GL_TILDE = 11, GL_PLUS = 12
// the loose set, ".:',o", that halos are drawn with
const LOOSE = table([6, 4, 7, 8, 9])

// Colors by palette index: the glyph's color, and the tile behind it (fourth number 1) when it has one.
const FG = table([
  [0, 0, 0], [0.337, 0.408, 0.549], [1, 1, 1], [0.506, 0.584, 0.722], [0.133, 0.184, 0.302], [0.788, 0.827, 0.902], [1, 1, 1], [0.875, 0.91, 0.965], [0.902, 0.929, 0.973], [0.875, 0.91, 0.965], [0.624, 0.706, 0.831], [0.102, 0.071, 0.055], [0.071, 0.043, 0.031], [0.18, 0.118, 0.071], [0.141, 0.086, 0.047], [0.102, 0.063, 0.031], [0.353, 0.227, 0.063], [0.18, 0.118, 0.071], [0.769, 0.478, 0.165], [0.659, 0.376, 0.11], [0.557, 0.635, 0.769], [0.051, 0.118, 0.106], [0.102, 0.063, 0.031],
])
const BG = table([
  [0, 0, 0, 0], [0.239, 0.302, 0.431, 1], [0, 0, 0, 0], [0.722, 0.78, 0.875, 1], [0.094, 0.137, 0.239, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0.91, 0.941, 0.984, 1], [0.227, 0.165, 0.141, 1], [0.165, 0.11, 0.094, 1], [0.353, 0.231, 0.149, 1], [0.29, 0.184, 0.118, 1], [0.227, 0.145, 0.086, 1], [0.878, 0.643, 0.345, 1], [0.353, 0.231, 0.149, 1], [1, 0.827, 0.541, 1], [0.965, 0.722, 0.376, 1], [0.859, 0.902, 0.965, 1], [0.122, 0.227, 0.208, 1], [0.227, 0.145, 0.086, 1],
])
const P_NONE = 0, P_GROUND = 1, P_SPARKLE = 2, P_SNOWCAP = 3, P_MTN = 4, P_SMOKE = 5, P_FLAKE = 6, P_FLAKE_S = 7, P_STAR = 8, P_HALO = 9, P_CAB_N = 10, P_CAB_C = 11, P_CAB_R = 12, P_CAB_L = 13, P_CAB_l = 14, P_CAB_D = 15, P_CAB_d = 16, P_CAB_y = 17, P_CAB_Y = 18, P_CAB_Z = 19, P_PINE_N = 20, P_PINE_G = 21, P_PINE_T = 22
// the cabin, 18 x 11: 10 symbols (N C R L l D d y Y, and Z for the window's second light), 3 ints a row
const CABIN = table([0, 35651584, 0, 0, 35721489, 0, 17825792, 17895697, 1, 17895424, 17895697, 273, 53678352, 53687091, 4371, 71582720, 71582788, 1092, 93885696, 105137220, 1382, 76055552, 105137220, 1126, 93885696, 105137220, 1383, 89478400, 106255701, 1382, 17895697, 17895697, 4369], 'int')
// a pine, 9 x 11: N snow, G needles, T trunk, 2 ints a row
const PINE = table([65536, 0, 1183744, 0, 35791360, 0, 2170880, 0, 19013888, 0, 35791392, 2, 35725824, 0, 35791376, 18, 35791394, 34, 196608, 0, 196608, 0], 'int')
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


// The cabin and the pines stay in the room left and right of the chat column, so the words never sit on them.
const cabinX = (cols: number): number =>
  clamp(floor(cols * 0.05 + 0.5), 1, max(1, floor(composer.x * cols) - 19))
const groundAt = (x: number, rows: number): number => floor(rows * 0.84 + sin(x * 0.09) * 1.2 + 0.5)
// four peaks, two on each side of the window
const peak = (x: number, cols: number, rows: number): number =>
  max(max(max(0, rows * 0.34 - abs(x - cols * 0.1) * 0.9), rows * 0.26 - abs(x - cols * 0.24) * 1.1),
    max(rows * 0.38 - abs(x - cols * 0.9) * 0.85, rows * 0.22 - abs(x - cols * 0.74) * 1.2))

// The pines: one left of the column, between the cabin and the words, and three packed into the room on its
// right. Their sizes (and so how much of them shows) are 1, 0.7, 1 and 0.8.
const treeX = (i: number, cols: number): number => {
  const u = i < 1.5 ? 0 : i < 2.5 ? 0.5 : 1
  const left = max(cabinX(cols) + 19, min(floor(cols * 0.34 + 0.5), floor(composer.x * cols) - 10))
  const right = composer.z * cols + 1 + max(0, cols - composer.z * cols - 11) * u
  return i < 0.5 ? left : floor(right + 0.5)
}
const treeSize = (i: number): number => i < 0.5 ? 1 : i < 1.5 ? 0.7 : i < 2.5 ? 1 : 0.8
const treeY = (i: number, cols: number, rows: number): number =>
  groundAt(treeX(i, cols) + 4, rows) - 11 + floor((1 - treeSize(i)) * 3 + 0.5)

// the pine's symbol at a column and row, its top four rows swayed `sw` columns
const treeSym = (gx: number, gy: number, sw: number): number => {
  const k = gx - (gy < 3.5 ? sw : 0)
  if (k < -0.5 || k > 8.5 || gy < -0.5 || gy > 10.5) return 0
  return sym(PINE.at(gy * 2 + floor(k / 7)), mod(k, 7))
}

const layout: Buffer = buffer({ size: [1, 1], filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = ceilOf(size.x / C), rows = ceilOf(size.y / C)
  const cx = cabinX(cols)
  return vec4(cx, groundAt(cx + 9, rows) - 10, 0.32 + 0.06 * sin(t * 3), 0)
})

const cells: Buffer = buffer({ scale: 1 / C, filter: 'nearest' }, p => {
  const t = sceneTime()
  const cols = ceilOf(size.x / C), rows = ceilOf(size.y / C)
  // the grid is counted from the top, as the old scene's was
  const x = p.cell.x, y = rows - 1 - p.cell.y
  const ground = groundAt(x, rows)
  const pk = peak(x, cols, rows)
  const ridge = floor(rows * 0.84 - pk + 0.5)
  let c = vec3(0, 0, 0)

  if (y >= ground) {
    c = hash(x, y, 21) < 0.02
      ? charAt(P_SPARKLE, 0.3 + 0.5 * pow(sin(t * 2 + x * 7), 2), GL_STAR)
      : tileAt(P_GROUND, 0.85, x, y, t)
  } else if (y >= ridge) {
    c = y < ridge + 2 + hash(x, 13, 0) * 2 && pk > 6 ? tileAt(P_SNOWCAP, 0.7, x, y, t) : tileAt(P_MTN, 0.9, x, y, t)
  } else {
    const lay = layout.at(vec2(0, 0))
    const dy = lay.y + 1 - y
    const fall = (sp: number, odds: number, seed: number): boolean =>
      hash(x + floor(sin(y * 0.3 + t * 0.5 + seed) * 1.5 + 0.5), floor(y - t * sp), seed) < odds
    const smoke = lay.x + 12.5 + sin(t * 0.8 - dy * 0.5) * 1.2 + dy * 0.45
    if (dy > 0.5 && dy < 11.5 && abs(x - smoke) <= 1 + dy * 0.12 && hash(x, floor(y + t * 1.6), 17) < 0.55) {
      c = charAt(P_SMOKE, 0.4 * (1 - dy / 12), dy < 3.5 ? 9 : GL_TILDE)
    } else if (fall(3.2, 0.012, 31)) {
      c = charAt(P_FLAKE, 0.7, GL_STAR)
    } else if (fall(1.6, 0.02, 33)) {
      c = charAt(P_FLAKE_S, 0.45, 6)
    } else if (y < rows * 0.45 && hash(x, y, 9) < 0.01) {
      const s = hash(x, y, 9)
      c = charAt(P_STAR, 0.2 + 0.5 * (0.5 + 0.5 * sin(t * (1 + s * 200) + s * 1000)), s < 0.01 / 3 ? GL_PLUS : 6)
    }
  }

  // the cabin; its window's light shifts between two ambers
  const lay = layout.at(vec2(0, 0))
  const cgx = x - lay.x, cgy = y - lay.y
  if (cgx > -0.5 && cgx < 17.5 && cgy > -0.5 && cgy < 10.5) {
    let s = sym(CABIN.at(cgy * 3 + floor(cgx / 7)), mod(cgx, 7))
    if (s > 8.5 && s < 9.5 && cgy > 5.5 && cgy < 8.5 && mod(floor(t * 1.6), 2) > 0.5) s = 10
    if (s > 0.5) c = tileAt(P_CAB_N + s - 1, s > 8.5 ? 1 : 0.95, x, y, t)
  }

  // the pines
  for (const i of range(4)) {
    const m = 0.6 + 0.4 * treeSize(i)
    const gx = x - treeX(i, cols), gy = y - treeY(i, cols, rows)
    if (gx > -1.5 && gx < 9.5 && gy > -1.5 && gy < 11.5) {
      const kf = mod(floor(t * 0.8 + i * 1.3), 4)
      const sw = kf > 0.5 && kf < 1.5 ? 1 : kf > 2.5 ? -1 : 0
      const s = treeSym(gx, gy, sw)
      if (s > 0.5) {
        c = tileAt(P_PINE_N + s - 1, (s < 1.5 ? 0.92 : 0.95) * m, x, y, t)
      } else if (c.x < 0.5 && hash(gx + 50, gy + 50, 5) < 0.45) {
        // a halo of loose glyphs around the pine
        let near = 0
        for (const j of range(9)) near = max(near, treeSym(gx + mod(j, 3) - 1, gy + floor(j / 3) - 1, sw) > 0.5 ? 1 : 0)
        if (near > 0.5) c = charAt(P_HALO, 0.3 * m, LOOSE.at(pick(gx + i * 997, gy, t, 5)))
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

    // the cabin's window light, a warm glow over its roof and the snow around it
  const lay = layout.at(vec2(0, 0))
  const centre = vec2((lay.x + 9) * C, (ceilOf(size.y / C) - lay.y - 5.5) * C)
  col = glow(col, vec2(p.point), centre, 7 * C, vec3(1, 0.722, 0.361), lay.z)
  return col
})

export default shader({ fps: 30, passes: [layout, cells, out] })
