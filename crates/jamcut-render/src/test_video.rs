//! A synthetic video that stands in for decoded frames until the decoders land (R0.4): colour
//! bars over a box that moves, as 8-bit YUV 4:2:0 in BT.709 limited range, the layout most
//! hardware and software decoders hand over. The preview uploads and converts it exactly as it will
//! a decoded frame, so its costs are the real path's costs minus the decoder.

/// The bars, left to right, as full-range RGB: white, yellow, cyan, green, magenta, red, blue, black.
pub const BARS: [[u8; 3]; 8] = [
    [255, 255, 255],
    [255, 255, 0],
    [0, 255, 255],
    [0, 255, 0],
    [255, 0, 255],
    [255, 0, 0],
    [0, 0, 255],
    [0, 0, 0],
];

/// The grey under the moving box, as full-range RGB (Y = 32 in limited range).
pub const FLOOR: [u8; 3] = [19, 19, 19];

/// Where the bars end, as a fraction of the frame's height.
pub const BARS_HEIGHT: f32 = 2.0 / 3.0;

/// One frame as three planes: Y at full size, then U and V at half the width and height.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct YuvFrame {
    /// Width of the Y plane in pixels (even).
    pub width: u32,
    /// Height of the Y plane in pixels (even).
    pub height: u32,
    /// Luma, `width * height` bytes, rows packed.
    pub y: Vec<u8>,
    /// Blue-difference chroma, `width / 2 * height / 2` bytes.
    pub u: Vec<u8>,
    /// Red-difference chroma, `width / 2 * height / 2` bytes.
    pub v: Vec<u8>,
}

/// Converts full-range RGB to BT.709 limited-range Y, Cb, Cr (what H.264 and HEVC carry).
pub fn rgb_to_yuv709([r, g, b]: [u8; 3]) -> [u8; 3] {
    let (r, g, b) = (f32::from(r) / 255.0, f32::from(g) / 255.0, f32::from(b) / 255.0);
    let y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let cb = (b - y) / 1.8556;
    let cr = (r - y) / 1.5748;
    let q = |v: f32| v.round().clamp(0.0, 255.0) as u8;
    [q(16.0 + 219.0 * y), q(128.0 + 224.0 * cb), q(128.0 + 224.0 * cr)]
}

/// The test clip: its size and frame rate.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TestVideo {
    /// Frame width in pixels; rounded down to a multiple of 16 (eight bars of even width).
    pub width: u32,
    /// Frame height in pixels; rounded down to a multiple of 6 (even, and even where the bars end).
    pub height: u32,
    /// Frames per second.
    pub fps: f64,
}

impl TestVideo {
    /// A clip of the given size (rounded so 4:2:0 chroma lines up with the bars) and rate.
    pub fn new(width: u32, height: u32, fps: f64) -> Self {
        Self {
            width: (width / 16 * 16).max(16),
            height: (height / 6 * 6).max(6),
            fps,
        }
    }

    /// 1080p at 30 frames a second, the common case for phone footage.
    pub fn full_hd() -> Self {
        Self::new(1920, 1080, 30.0)
    }

    /// The frame shown at `seconds` (the clip loops forever).
    pub fn index_at(&self, seconds: f64) -> u64 {
        (seconds.max(0.0) * self.fps) as u64
    }

    /// Where the moving box is in frame `index`: left, top and side, in luma pixels (all even).
    pub fn box_at(&self, index: u64) -> (u32, u32, u32) {
        let side = (self.height / 6) & !1;
        let bars = self.bars_height();
        // Crosses the frame in four seconds at 30 frames a second.
        let steps = 120u64;
        let x = ((u64::from(self.width - side) * (index % steps) / steps) as u32) & !1;
        let y = (bars + (self.height - bars - side) / 2) & !1;
        (x, y, side)
    }

    /// The luma row where the bars end (even).
    pub fn bars_height(&self) -> u32 {
        ((self.height as f32 * BARS_HEIGHT) as u32) & !1
    }

    /// Draws frame `index`. Rows are copied from templates, so this stays cheap in debug builds.
    pub fn frame(&self, index: u64) -> YuvFrame {
        let (w, h) = (self.width as usize, self.height as usize);
        let (cw, ch) = (w / 2, h / 2);
        let bars = self.bars_height() as usize;
        let bar_w = w / BARS.len();
        let yuv: Vec<[u8; 3]> = BARS.iter().map(|&c| rgb_to_yuv709(c)).collect();
        let floor = rgb_to_yuv709(FLOOR);
        let white = rgb_to_yuv709([255, 255, 255]);

        let mut y = vec![0u8; w * h];
        let mut u = vec![0u8; cw * ch];
        let mut v = vec![0u8; cw * ch];
        // Bars: one template row per plane, copied down.
        let row_y: Vec<u8> = (0..w).map(|x| yuv[x / bar_w][0]).collect();
        let row_u: Vec<u8> = (0..cw).map(|x| yuv[x * 2 / bar_w][1]).collect();
        let row_v: Vec<u8> = (0..cw).map(|x| yuv[x * 2 / bar_w][2]).collect();
        for r in 0..bars {
            y[r * w..(r + 1) * w].copy_from_slice(&row_y);
        }
        for r in 0..bars / 2 {
            u[r * cw..(r + 1) * cw].copy_from_slice(&row_u);
            v[r * cw..(r + 1) * cw].copy_from_slice(&row_v);
        }
        // The floor, then the box.
        y[bars * w..].fill(floor[0]);
        u[bars / 2 * cw..].fill(floor[1]);
        v[bars / 2 * cw..].fill(floor[2]);
        let (bx, by, side) = self.box_at(index);
        let (bx, by, side) = (bx as usize, by as usize, side as usize);
        for r in by..by + side {
            y[r * w + bx..r * w + bx + side].fill(white[0]);
        }
        for r in by / 2..(by + side) / 2 {
            u[r * cw + bx / 2..r * cw + (bx + side) / 2].fill(white[1]);
            v[r * cw + bx / 2..r * cw + (bx + side) / 2].fill(white[2]);
        }
        YuvFrame {
            width: self.width,
            height: self.height,
            y,
            u,
            v,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bt709_limited_range_endpoints() {
        assert_eq!(rgb_to_yuv709([0, 0, 0]), [16, 128, 128]);
        assert_eq!(rgb_to_yuv709([255, 255, 255]), [235, 128, 128]);
        // Pure red: Cr at the top of its range.
        assert_eq!(rgb_to_yuv709([255, 0, 0]), [63, 102, 240]);
    }

    #[test]
    fn frame_layout() {
        let clip = TestVideo::new(320, 180, 30.0);
        let f = clip.frame(0);
        assert_eq!((f.width, f.height), (320, 180));
        assert_eq!(f.y.len(), 320 * 180);
        assert_eq!(f.u.len(), 160 * 90);
        // The middle of each bar, a few rows down, holds that bar's colour.
        for (i, &c) in BARS.iter().enumerate() {
            let x = i * 40 + 20;
            let [y, u, v] = rgb_to_yuv709(c);
            assert_eq!(f.y[10 * 320 + x], y, "bar {i} luma");
            assert_eq!(f.u[5 * 160 + x / 2], u, "bar {i} Cb");
            assert_eq!(f.v[5 * 160 + x / 2], v, "bar {i} Cr");
        }
    }

    #[test]
    fn the_box_moves_and_stays_inside() {
        let clip = TestVideo::full_hd();
        let (x0, y0, side) = clip.box_at(0);
        let (x1, _, _) = clip.box_at(30);
        assert!(x1 > x0);
        assert!(y0 >= clip.bars_height() && y0 + side <= clip.height);
        for i in 0..240 {
            let (x, _, s) = clip.box_at(i);
            assert!(x + s <= clip.width && x % 2 == 0);
        }
        assert_eq!(clip.index_at(1.0), 30);
        let f = clip.frame(45);
        let (x, y, s) = clip.box_at(45);
        let white = rgb_to_yuv709([255, 255, 255])[0];
        assert_eq!(f.y[((y + s / 2) * clip.width + x + s / 2) as usize], white);
    }
}
