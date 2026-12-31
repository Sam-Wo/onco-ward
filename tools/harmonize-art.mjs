// harmonize-art.mjs — Unifies pixel density ("no mixels"), warm outline color, edge-halo cleanup,
// and optional Row-4 (north/back-view) strip compositing across Onco-Ward's backgrounds and 4-dir cast.
//
// What it does:
//   1. Rooms (`assets/backgrounds/bg_*.png` -> `.webp`):
//      Locks every painted room onto the shared 480x270 cozy pixel grid (exact 2x integer factor of
//      the 960x540 game canvas), applies a gentle warm cream/honey color harmony pass, and upscales
//      2x with nearest-neighbor into near-lossless WebP so rooms have crisp 2x2 pixel clusters.
//   2. Cast (`assets/sprites/*_dir.png`):
//      - Optionally composites a chroma-keyed (#ff00ff) 4-frame back-view strip onto Row 4 (North/Up),
//        matching each frame's exact foot baseline and horizontal center to Row 1.
//      - Strips white/magenta anti-aliasing halos along outer transparent edges.
//      - Snaps each 128x128 cell to a 64x64 pixel grid (upscaled 2x nearest back to 128x128 so Phaser
//        frame indices/colliders stay unchanged while character pixel size matches the 480x270 rooms!).
//      - Warms harsh #000000 black outlines to deep espresso-walnut (#30211a) to match room linework.
//
// Backups of untouched originals are saved once to `tools/_art_backup/` (gitignored) so this script
// is 100% idempotent and reversible.
//
// Usage:
//   node tools/harmonize-art.mjs
//   node tools/harmonize-art.mjs --back player=path/to/player_row4_back.png --back npc_onc=path/to/onc_back.png

import { mkdir, stat, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import sharp from 'sharp'

const ROOT = resolve(import.meta.dirname, '..')
const BACKUP_DIR = resolve(ROOT, 'tools/_art_backup')

const ROOM_KEYS = [
  'bg_lobby',
  'bg_corridor',
  'bg_wardhall',
  'bg_wardhall_b',
  'bg_lab',
  'bg_cantina',
  'bg_library',
  'bg_pharmacy',
  'bg_tumorboard',
  'bg_breakroom',
  'bg_sepsis',
  'bg_terrace',
  'bg_commute',
]

const CAST_KEYS = ['player', 'npc_onc', 'npc_nurse', 'npc_mum']

// Parse `--back key=path`, `--sheet key=path`, and `--only-cast` flags
const backOverrides = {}
const sheetOverrides = {}
let onlyCast = false
for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i] === '--only-cast') {
    onlyCast = true
  } else if ((process.argv[i] === '--back' || process.argv[i] === '--sheet') && process.argv[i + 1]) {
    const target = process.argv[i] === '--back' ? backOverrides : sheetOverrides
    const eq = process.argv[i + 1].indexOf('=')
    if (eq > 0) {
      const k = process.argv[i + 1].slice(0, eq)
      const p = process.argv[i + 1].slice(eq + 1)
      target[k] = resolve(p)
    }
    i++
  }
}

async function exists(p) {
  try {
    await stat(p)
    return true
  } catch {
    return false
  }
}

async function ensureBackup(livePath, name) {
  await mkdir(BACKUP_DIR, { recursive: true })
  const bk = resolve(BACKUP_DIR, name)
  if (!(await exists(bk)) && (await exists(livePath))) {
    await copyFile(livePath, bk)
  }
  return (await exists(bk)) ? bk : livePath
}

// ---- 1. Background Pixel-Grid & Warmth Pass (480x270 -> 960x540 nearest) ----
async function harmonizeRoom(key) {
  const pngPath = resolve(ROOT, `assets/backgrounds/${key}.png`)
  if (!(await exists(pngPath))) return null
  const webpPath = resolve(ROOT, `assets/backgrounds/${key}.webp`)

  // Downsample cleanly to 480x270 true pixel grid with a subtle warm golden-hour lift
  const low = await sharp(pngPath)
    .resize(480, 270, { fit: 'cover', kernel: sharp.kernel.lanczos3 })
    .modulate({ saturation: 1.04, brightness: 1.01 })
    .recomb([
      [1.02, 0.01, 0.0],
      [0.0, 1.0, 0.0],
      [0.0, 0.01, 0.96],
    ])
    .raw()
    .toBuffer()

  // Slight colour-step snap (quantize subtle gradient mush to clean 6-bit-ish cozy steps without banding)
  for (let i = 0; i < low.length; i++) {
    low[i] = Math.min(255, Math.round(low[i] / 4) * 4)
  }

  // Upscale 2x with nearest-neighbor -> crisp 2x2 pixel clusters at 960x540 in near-lossless WebP
  await sharp(low, { raw: { width: 480, height: 270, channels: 3 } })
    .resize(960, 540, { kernel: sharp.kernel.nearest })
    .webp({ nearLossless: true, quality: 75, effort: 6 })
    .toFile(webpPath)

  const sz = (await stat(webpPath)).size
  return `${key}.webp (${(sz / 1024).toFixed(0)} KB)`
}

// Chroma-key a #ff00ff 4-frame strip into 512x128 RGBA and align each cell's vertical foot baseline to Row 1
async function prepareBackRow(stripPath, baseRaw, W) {
  const { data: sData } = await sharp(stripPath)
    .resize(512, 128, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  // 1) Remove magenta background & magenta edge spill
  for (let i = 0; i < sData.length; i += 4) {
    const r = sData[i], g = sData[i + 1], b = sData[i + 2]
    const magDist = Math.hypot(r - 255, g - 0, b - 255)
    const isMagentaish = (r > 155 && b > 145 && r - g > 55 && b - g > 48) || magDist < 115
    if (isMagentaish) {
      sData[i + 3] = 0
    } else if (r - g > 28 && b - g > 28) {
      // De-spill faint pink bounce on dark hair/outlines
      const clampRB = Math.min(r, g + 22)
      sData[i] = clampRB
      sData[i + 2] = Math.min(b, g + 22)
    }
  }

  // 2) Align each 128x128 cell horizontally & vertically to Row 1's bounding box so feet never jump!
  const aligned = Buffer.alloc(512 * 128 * 4, 0)
  for (let col = 0; col < 4; col++) {
    const x0 = col * 128
    // Measure Row 1 bounds in baseRaw
    let refBot = 116, refTop = 16, refCxSum = 0, refN = 0
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const a = baseRaw[(y * W + (x0 + x)) * 4 + 3]
        if (a > 120) {
          if (y > refBot || refN === 0) refBot = Math.max(refN === 0 ? y : refBot, y)
          if (y < refTop || refN === 0) refTop = Math.min(refN === 0 ? y : refTop, y)
          refCxSum += x
          refN++
        }
      }
    }
    const refCx = refN ? refCxSum / refN : 64
    const refH = Math.max(32, refBot - refTop + 1)

    // Measure generated cell bounds in sData
    let srcMinX = 127, srcMaxX = 0, srcMinY = 127, srcMaxY = 0, srcN = 0
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const a = sData[(y * 512 + (x0 + x)) * 4 + 3]
        if (a > 120) {
          if (x < srcMinX) srcMinX = x
          if (x > srcMaxX) srcMaxX = x
          if (y < srcMinY) srcMinY = y
          if (y > srcMaxY) srcMaxY = y
          srcN++
        }
      }
    }
    if (!srcN) continue
    const srcW = Math.max(1, srcMaxX - srcMinX + 1)
    const srcH = Math.max(1, srcMaxY - srcMinY + 1)
    const scale = refH / srcH
    const dstW = Math.max(1, Math.round(srcW * scale))
    const dstH = refH

    // Extract & scale this character cell cleanly
    const crop = await sharp(sData, { raw: { width: 512, height: 128, channels: 4 } })
      .extract({ left: x0 + srcMinX, top: srcMinY, width: srcW, height: srcH })
      .resize(dstW, dstH, { kernel: sharp.kernel.nearest })
      .raw()
      .toBuffer()

    const dstLeft = Math.round(refCx - dstW / 2)
    const dstTop = refBot - dstH + 1
    for (let y = 0; y < dstH; y++) {
      const ty = dstTop + y
      if (ty < 0 || ty >= 128) continue
      for (let x = 0; x < dstW; x++) {
        const tx = dstLeft + x
        if (tx < 0 || tx >= 128) continue
        const si = (y * dstW + x) * 4
        if (crop[si + 3] <= 120) continue
        const di = (ty * 512 + (x0 + tx)) * 4
        aligned[di] = crop[si]
        aligned[di + 1] = crop[si + 1]
        aligned[di + 2] = crop[si + 2]
        aligned[di + 3] = 255
      }
    }
  }
  return aligned
}

// Build a clean 256x256 (4x4 of 64x64 cells) RGBA buffer directly from a high-res 4x4 #FF00FF sheet
async function buildFromFullSheet(sheetPath) {
  const { data: raw, info } = await sharp(sheetPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const SW = info.width
  const SH = info.height

  // 1) Chroma-key #FF00FF magenta at full source resolution BEFORE downsampling so pink never bleeds
  for (let i = 0; i < raw.length; i += 4) {
    const r = raw[i], g = raw[i + 1], b = raw[i + 2]
    const magDist = Math.hypot(r - 255, g, b - 255)
    const rg = r - g
    const bg = b - g
    // Magenta / hot-pink JPEG ring detection (safe for brown hair, peach skin, white coat, teal scrubs)
    if (magDist < 135 || (r > 135 && b > 125 && rg > 44 && bg > 42 && Math.abs(r - b) < 85)) {
      raw[i + 3] = 0
    }
  }

  // 1b) Erode 1px of semi-pink JPEG halo on outer boundary & de-spill 2px inward
  const alphaCopy = new Uint8Array(SW * SH)
  for (let p = 0; p < SW * SH; p++) alphaCopy[p] = raw[p * 4 + 3]
  for (let y = 0; y < SH; y++) {
    for (let x = 0; x < SW; x++) {
      const p = y * SW + x
      if (alphaCopy[p] === 0) continue
      const i = p * 4
      const r = raw[i], g = raw[i + 1], b = raw[i + 2]
      let touchesClear = false
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy
          if (nx < 0 || ny < 0 || nx >= SW || ny >= SH || alphaCopy[ny * SW + nx] === 0) touchesClear = true
        }
      }
      // Faint pink JPEG edge fringe touching air -> remove or de-spill
      if (touchesClear && r - g > 26 && b - g > 24) {
        if (r > 165 && b > 155) {
          raw[i + 3] = 0
          continue
        }
      }
      if (r - g > 20 && b - g > 18) {
        raw[i] = Math.min(r, g + 16)
        raw[i + 2] = Math.min(b, g + 14)
      }
    }
  }

  // 2) Measure tight bounding boxes for all 16 cells
  const cellW = Math.floor(SW / 4)
  const cellH = Math.floor(SH / 4)
  const boxes = []
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x0 = col * cellW
      const y0 = row * cellH
      // Ignore 4% outer margin in case of edge specks
      const mx = Math.round(cellW * 0.04)
      const my = Math.round(cellH * 0.04)
      let minX = cellW, maxX = 0, minY = cellH, maxY = 0, count = 0
      for (let y = my; y < cellH - my; y++) {
        for (let x = mx; x < cellW - mx; x++) {
          if (raw[((y0 + y) * SW + (x0 + x)) * 4 + 3] > 128) {
            if (x < minX) minX = x
            if (x > maxX) maxX = x
            if (y < minY) minY = y
            if (y > maxY) maxY = y
            count++
          }
        }
      }
      boxes.push({ row, col, x0, y0, minX, maxX, minY, maxY, w: Math.max(1, maxX - minX + 1), h: Math.max(1, maxY - minY + 1), count })
    }
  }

  // Reference height = Row 1 Col 2 (front standing idle) -> 48px tall on the 64x64 grid (96px on 128x128)
  const refBox = boxes[1].count > 0 ? boxes[1] : boxes[0]
  const TARGET_IDLE_H = 48
  const TARGET_FEET_Y = 58 // 116 in 128x128 space -> lands squarely on Hub's ground shadow & feet collider
  const scale = TARGET_IDLE_H / refBox.h

  const out64 = Buffer.alloc(256 * 256 * 4, 0)
  for (let row = 0; row < 4; row++) {
    const rowIdle = boxes[row * 4 + 1]
    const rowIdleH = Math.max(1, Math.round(rowIdle.h * scale))
    const rowIdleTop = TARGET_FEET_Y - rowIdleH + 1

    for (let col = 0; col < 4; col++) {
      const b = boxes[row * 4 + col]
      if (!b.count) continue
      const dstW = Math.max(1, Math.round(b.w * scale))
      const dstH = Math.max(1, Math.round(b.h * scale))

      // Downsample with box/area blocks preserving crisp dark outlines
      const cropHi = await sharp(raw, { raw: { width: SW, height: SH, channels: 4 } })
        .extract({ left: b.x0 + b.minX, top: b.y0 + b.minY, width: b.w, height: b.h })
        .raw()
        .toBuffer()

      const cellBuf = Buffer.alloc(dstW * dstH * 4, 0)
      for (let dy = 0; dy < dstH; dy++) {
        const sy0 = Math.floor((dy * b.h) / dstH)
        const sy1 = Math.max(sy0 + 1, Math.floor(((dy + 1) * b.h) / dstH))
        for (let dx = 0; dx < dstW; dx++) {
          const sx0 = Math.floor((dx * b.w) / dstW)
          const sx1 = Math.max(sx0 + 1, Math.floor(((dx + 1) * b.w) / dstW))
          let tot = 0, opq = 0, rS = 0, gS = 0, bS = 0, darkLum = 999, darkR = 0, darkG = 0, darkB = 0
          for (let sy = sy0; sy < sy1; sy++) {
            for (let sx = sx0; sx < sx1; sx++) {
              tot++
              const si = (sy * b.w + sx) * 4
              if (cropHi[si + 3] > 128) {
                opq++
                const r = cropHi[si], g = cropHi[si + 1], bl = cropHi[si + 2]
                rS += r; gS += g; bS += bl
                const lum = r * 0.299 + g * 0.587 + bl * 0.114
                if (lum < darkLum) { darkLum = lum; darkR = r; darkG = g; darkB = bl }
              }
            }
          }
          const di = (dy * dstW + dx) * 4
          if (opq >= tot * 0.42) {
            if (darkLum < 64 && opq < tot * 0.85) {
              cellBuf[di] = darkR; cellBuf[di + 1] = darkG; cellBuf[di + 2] = darkB
            } else {
              cellBuf[di] = Math.round(rS / opq)
              cellBuf[di + 1] = Math.round(gS / opq)
              cellBuf[di + 2] = Math.round(bS / opq)
            }
            cellBuf[di + 3] = 255
          }
        }
      }

      // Idle/pass frames (col 1 & 3) plant feet at TARGET_FEET_Y; stride frames (col 0 & 2) dip head 1px
      const isStride = col === 0 || col === 2
      const dstLeft = Math.round(32 - dstW / 2)
      const dstTop = isStride ? rowIdleTop + 1 : TARGET_FEET_Y - dstH + 1

      for (let y = 0; y < dstH; y++) {
        const ty = dstTop + y
        if (ty < 0 || ty >= 64) continue
        for (let x = 0; x < dstW; x++) {
          const tx = dstLeft + x
          if (tx < 0 || tx >= 64) continue
          const si = (y * dstW + x) * 4
          if (cellBuf[si + 3] === 0) continue
          const oi = ((row * 64 + ty) * 256 + (col * 64 + tx)) * 4
          out64[oi] = cellBuf[si]
          out64[oi + 1] = cellBuf[si + 1]
          out64[oi + 2] = cellBuf[si + 2]
          out64[oi + 3] = 255
        }
      }
    }
  }
  return out64
}

// ---- 2. Character Sheet Pixel-Grid (64px -> 128px 2x), De-fringe & Warm Espresso Outlines ----
async function harmonizeCast(key) {
  const livePath = resolve(ROOT, `assets/sprites/${key}_dir.png`)
  if (!(await exists(livePath))) return null
  const srcPath = await ensureBackup(livePath, `${key}_dir.orig.png`)

  const W = 512
  const H = 512
  const HW = 256
  const HH = 256
  let half

  const fullSheetCandidate = sheetOverrides[key] ?? resolve(BACKUP_DIR, `${key}_full_sheet.png`)
  if (sheetOverrides[key] && (await exists(sheetOverrides[key]))) {
    await copyFile(sheetOverrides[key], resolve(BACKUP_DIR, `${key}_full_sheet.png`))
  }

  if (await exists(fullSheetCandidate)) {
    half = await buildFromFullSheet(fullSheetCandidate)
  } else {
    const { data: raw } = await sharp(srcPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const work = Buffer.from(raw)

    // Composite Row-4 back-view override if supplied (or previously saved in tools/_art_backup)
    const backCandidate = backOverrides[key] ?? resolve(BACKUP_DIR, `${key}_row4_back.png`)
    if (backOverrides[key] && (await exists(backOverrides[key]))) {
      await copyFile(backOverrides[key], resolve(BACKUP_DIR, `${key}_row4_back.png`))
    }
    if (await exists(backCandidate)) {
      const row4 = await prepareBackRow(backCandidate, work, W)
      for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 512; x++) {
          const si = (y * 512 + x) * 4
          const di = ((384 + y) * W + x) * 4
          work[di] = row4[si]
          work[di + 1] = row4[si + 1]
          work[di + 2] = row4[si + 2]
          work[di + 3] = row4[si + 3]
        }
      }
    }

    // Snap 512x512 -> 256x256 (64x64 per cell) using dominant opaque sampling so 1px outlines stay intact
    half = Buffer.alloc(HW * HH * 4, 0)
    for (let hy = 0; hy < HH; hy++) {
      for (let hx = 0; hx < HW; hx++) {
        let opaqueCount = 0
        let darkestLum = 999
        let darkIdx = -1
        let rSum = 0, gSum = 0, bSum = 0
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const idx = ((hy * 2 + dy) * W + (hx * 2 + dx)) * 4
            if (work[idx + 3] >= 110) {
              opaqueCount++
              const r = work[idx], g = work[idx + 1], b = work[idx + 2]
              const lum = r * 0.299 + g * 0.587 + b * 0.114
              if (lum < darkestLum) {
                darkestLum = lum
                darkIdx = idx
              }
              rSum += r
              gSum += g
              bSum += b
            }
          }
        }
        const oi = (hy * HW + hx) * 4
        if (opaqueCount >= 2) {
          // Preserve crisp dark outline strokes rather than averaging them into muddy grey
          if (darkestLum < 58 && darkIdx >= 0) {
            half[oi] = work[darkIdx]
            half[oi + 1] = work[darkIdx + 1]
            half[oi + 2] = work[darkIdx + 2]
          } else {
            half[oi] = Math.round(rSum / opaqueCount)
            half[oi + 1] = Math.round(gSum / opaqueCount)
            half[oi + 2] = Math.round(bSum / opaqueCount)
          }
          half[oi + 3] = 255
        }
      }
    }
  }

  // Strip stray light/white edge specks on the 256x256 grid + warm pure-black outlines to espresso (#30211a)
  const cleaned = Buffer.from(half)
  const isClear = (x, y) => x < 0 || y < 0 || x >= HW || y >= HH || half[(y * HW + x) * 4 + 3] === 0
  const isBright = (x, y) => {
    if (isClear(x, y)) return false
    const i = (y * HW + x) * 4
    return half[i] > 224 && half[i + 1] > 224 && half[i + 2] > 224
  }

  for (let y = 0; y < HH; y++) {
    for (let x = 0; x < HW; x++) {
      const i = (y * HW + x) * 4
      if (cleaned[i + 3] === 0) continue

      // Despeckle isolated white halo pixels bordering empty space
      if (isBright(x, y)) {
        let touchesAir = false
        let brightNbrs = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue
            if (isClear(x + dx, y + dy)) touchesAir = true
            else if (isBright(x + dx, y + dy)) brightNbrs++
          }
        }
        if (touchesAir && brightNbrs <= 2) {
          cleaned[i + 3] = 0
          continue
        }
      }

      // Warm harsh black/charcoal linework (#000000..#28282c) toward rich espresso-walnut (#32221a)
      const r = cleaned[i], g = cleaned[i + 1], b = cleaned[i + 2]
      const lum = r * 0.299 + g * 0.587 + b * 0.114
      if (lum < 52 && Math.max(r, g, b) - Math.min(r, g, b) < 24) {
        const t = lum / 52 // 0 = pure black -> #32221a, 1 -> blends into original shade
        cleaned[i] = Math.round(50 * (1 - t) + r * t)
        cleaned[i + 1] = Math.round(34 * (1 - t) + g * t)
        cleaned[i + 2] = Math.round(26 * (1 - t) + b * t)
      }
    }
  }

  // Upscale 2x with nearest-neighbor back to 512x512 so 128px frame coordinates stay untouched
  await sharp(cleaned, { raw: { width: HW, height: HH, channels: 4 } })
    .resize(W, H, { kernel: sharp.kernel.nearest })
    .png()
    .toFile(livePath)

  const sz = (await stat(livePath)).size
  return `${key}_dir.png (${(sz / 1024).toFixed(0)} KB)`
}

if (!onlyCast) {
  console.log('Harmonizing rooms onto 480x270 (2x) cozy pixel grid...')
  for (const key of ROOM_KEYS) {
    const res = await harmonizeRoom(key)
    if (res) console.log('  ✓', res)
  }
}

console.log('\nHarmonizing 4-dir cast sheets (64px->128px 2x grid + warm espresso outlines)...')
for (const key of CAST_KEYS) {
  const res = await harmonizeCast(key)
  if (res) console.log('  ✓', res)
}
console.log('\nDone.')
