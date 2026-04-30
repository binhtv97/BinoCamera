import { ImageAdjustments } from '../types';

// ─── ColorMatrix ──────────────────────────────────────────────────────────────
// Đây là cách CapCut, Instagram, Lightroom xử lý màu ảnh thật sự.
//
// ColorMatrix là ma trận 4x5 (20 số) áp lên từng pixel:
//   [R']   [a  b  c  d  e ]   [R]
//   [G'] = [f  g  h  i  j ] × [G]
//   [B']   [k  l  m  n  o ]   [B]
//   [A']   [0  0  0  1  0 ]   [A]
//                              [1]
//
// Skia nhận mảng 20 số theo thứ tự:
// [R→R, G→R, B→R, A→R, +R,  R→G, G→G, B→G, A→G, +G,  R→B, G→B, B→B, A→B, +B,  R→A, G→A, B→A, A→A, +A]

export type ColorMatrix = number[]; // 20 phần tử

// Ma trận identity — không thay đổi gì cả
const IDENTITY: ColorMatrix = [
  1, 0, 0, 0, 0,
  0, 1, 0, 0, 0,
  0, 0, 1, 0, 0,
  0, 0, 0, 1, 0,
];

/** Nhân 2 ma trận 4x5 với nhau */
function multiply(a: ColorMatrix, b: ColorMatrix): ColorMatrix {
  const out: number[] = new Array(20).fill(0);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      out[r * 5 + c] =
        a[r * 5 + 0] * b[0 * 5 + c] +
        a[r * 5 + 1] * b[1 * 5 + c] +
        a[r * 5 + 2] * b[2 * 5 + c] +
        a[r * 5 + 3] * b[3 * 5 + c] +
        (c === 4 ? a[r * 5 + 4] : 0);
    }
  }
  return out;
}

/** Brightness: -1..1 → offset trực tiếp trên RGB */
function brightnessMatrix(value: number): ColorMatrix {
  const v = value; // -1 đến 1, scale 0-255 → 0-1 space
  return [
    1, 0, 0, 0, v,
    0, 1, 0, 0, v,
    0, 0, 1, 0, v,
    0, 0, 0, 1, 0,
  ];
}

/** Contrast: 0..2 — xoay quanh điểm giữa 0.5 */
function contrastMatrix(value: number): ColorMatrix {
  const t = (1 - value) * 0.5;
  return [
    value, 0,     0,     0, t,
    0,     value, 0,     0, t,
    0,     0,     value, 0, t,
    0,     0,     0,     1, 0,
  ];
}

/** Saturation: 0..2 — dùng công thức luminance chuẩn */
function saturationMatrix(value: number): ColorMatrix {
  // Trọng số luminance (BT.601)
  const lr = 0.213;
  const lg = 0.715;
  const lb = 0.072;
  const s = value;
  return [
    lr + (1 - lr) * s, lg - lg * s,       lb - lb * s,       0, 0,
    lr - lr * s,       lg + (1 - lg) * s, lb - lb * s,       0, 0,
    lr - lr * s,       lg - lg * s,       lb + (1 - lb) * s, 0, 0,
    0,                 0,                 0,                  1, 0,
  ];
}

/** Temperature: -1 (lạnh/xanh) .. 1 (ấm/vàng) */
function temperatureMatrix(value: number): ColorMatrix {
  // Ấm: tăng R, giảm B — Lạnh: tăng B, giảm R
  const r = 1 + value * 0.2;
  const b = 1 - value * 0.2;
  return [
    r, 0, 0, 0, 0,
    0, 1, 0, 0, 0,
    0, 0, b, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

/** Tint: -1 (xanh lá) .. 1 (tím/magenta) */
function tintMatrix(value: number): ColorMatrix {
  // Magenta: tăng R+B, giảm G — Green: tăng G, giảm R+B
  const g = 1 - Math.abs(value) * 0.15;
  const rb = 1 + (value > 0 ? value * 0.1 : 0);
  return [
    rb, 0, 0, 0, 0,
    0,  g, 0, 0, 0,
    0,  0, rb, 0, 0,
    0,  0, 0,  1, 0,
  ];
}

/** Fade/Matte: nâng black point lên (như film faded) */
function fadeMatrix(value: number): ColorMatrix {
  // Nâng shadow lên và giảm contrast tổng thể
  const scale = 1 - value * 0.3;
  const lift  = value * 0.1;
  return [
    scale, 0,     0,     0, lift,
    0,     scale, 0,     0, lift,
    0,     0,     scale, 0, lift,
    0,     0,     0,     1, 0,
  ];
}

/** Highlights: -1..1 — tăng/giảm vùng sáng */
function highlightsMatrix(value: number): ColorMatrix {
  // Chỉ ảnh hưởng vùng sáng bằng cách thêm offset nhỏ
  const v = value * 0.15;
  return [
    1, 0, 0, 0, v,
    0, 1, 0, 0, v,
    0, 0, 1, 0, v,
    0, 0, 0, 1, 0,
  ];
}

/** Shadows: -1..1 — tăng/giảm vùng tối */
function shadowsMatrix(value: number): ColorMatrix {
  const v = value * 0.1;
  const s = 1 + value * 0.15;
  return [
    s, 0, 0, 0, v,
    0, s, 0, 0, v,
    0, 0, s, 0, v,
    0, 0, 0, 1, 0,
  ];
}

/**
 * Tạo ColorMatrix cuối cùng từ tất cả adjustments.
 * Nhân tất cả các ma trận lại với nhau theo thứ tự đúng.
 */
export function buildColorMatrix(adj: ImageAdjustments): ColorMatrix {
  let m = [...IDENTITY];

  m = multiply(m, brightnessMatrix(adj.brightness));
  m = multiply(m, contrastMatrix(adj.contrast));
  m = multiply(m, saturationMatrix(adj.saturation));
  m = multiply(m, temperatureMatrix(adj.temperature));
  m = multiply(m, tintMatrix(adj.tint));
  m = multiply(m, highlightsMatrix(adj.highlights));
  m = multiply(m, shadowsMatrix(adj.shadows));
  m = multiply(m, fadeMatrix(adj.fade));

  return m;
}

export function getGrainOpacity(adj: ImageAdjustments): number {
  return adj.grain;
}

export function getVignetteOpacity(adj: ImageAdjustments): number {
  return adj.vignette * 0.9;
}
