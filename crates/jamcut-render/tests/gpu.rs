//! The video layer on whatever GPU this machine has: draws test frames off screen and reads the
//! pixels back. Skips (and says so) where there is no adapter at all, unless the build had
//! `JAMCUT_REQUIRE_GPU` set: CI sets it, because every runner has a software adapter (WARP on
//! Windows, Metal's paravirtual device on macOS and in the iOS simulator, llvmpipe on Linux,
//! SwiftShader on the Android emulator), and a skip there hides a broken backend. It is read when
//! the test is built, so it reaches tests that run in a simulator or an emulator.
#![cfg(not(target_os = "wasi"))]

use jamcut_render::test_video::{BARS, FLOOR, TestVideo};
use jamcut_render::{Gpu, Offscreen, PixelOrder, Rect, VideoLayer};

fn gpu() -> Option<Gpu> {
    match Gpu::headless() {
        Ok(gpu) => {
            println!("GPU: {:?}", gpu.info());
            Some(gpu)
        }
        Err(e) if option_env!("JAMCUT_REQUIRE_GPU").is_some() => {
            panic!("no GPU, and this build requires one (JAMCUT_REQUIRE_GPU): {e}")
        }
        Err(e) => {
            println!("skipped: {e}");
            None
        }
    }
}

/// RGBA at (x, y) as RGB.
fn rgb(pixels: &[u8], width: u32, x: u32, y: u32) -> [u8; 3] {
    let i = ((y * width + x) * 4) as usize;
    [pixels[i], pixels[i + 1], pixels[i + 2]]
}

fn close(a: [u8; 3], b: [u8; 3], tolerance: u8) -> bool {
    a.iter().zip(b).all(|(&x, y)| x.abs_diff(y) <= tolerance)
}

#[test]
fn bars_and_letterbox_come_out_right() {
    let Some(gpu) = gpu() else { return };
    let clip = TestVideo::new(320, 180, 30.0);
    let mut layer = VideoLayer::new(&gpu.device, Offscreen::FORMAT);
    layer.upload(&gpu.device, &gpu.queue, &clip.frame(0));
    // A wider target: the 16:9 frame sits in the middle with background bars at the sides.
    let target = Offscreen::new(&gpu.device, 400, 180, PixelOrder::Rgba);
    let background = [18, 18, 20];
    let area = Rect {
        x: 0.0,
        y: 0.0,
        width: 400.0,
        height: 180.0,
    };
    let px = target
        .render(&gpu.device, &gpu.queue, &layer, Some(area), background)
        .expect("read back");
    assert_eq!(px.len(), 400 * 180 * 4);

    assert!(
        close(rgb(&px, 400, 10, 90), background, 1),
        "left pillarbox: {:?}",
        rgb(&px, 400, 10, 90)
    );
    assert!(close(rgb(&px, 400, 390, 90), background, 1), "right pillarbox");
    for (i, &bar) in BARS.iter().enumerate() {
        // Bars are 40 px wide from x = 40; sample their middles, well inside the edges.
        let got = rgb(&px, 400, 40 + i as u32 * 40 + 20, 30);
        assert!(close(got, bar, 4), "bar {i}: got {got:?}, want {bar:?}");
    }
    let floor = rgb(&px, 400, 360, 170);
    assert!(close(floor, FLOOR, 4), "floor: {floor:?}");

    // The same frame for a toolkit that takes BGRA: red and blue swapped, background included.
    let bgra = Offscreen::new(&gpu.device, 400, 180, PixelOrder::Bgra)
        .render(&gpu.device, &gpu.queue, &layer, Some(area), background)
        .expect("read back");
    let swapped = px.chunks(4).flat_map(|p| [p[2], p[1], p[0], p[3]]);
    assert!(
        bgra.iter().zip(swapped).all(|(&a, b)| a.abs_diff(b) <= 1),
        "BGRA is RGBA with red and blue swapped"
    );
}

#[test]
fn nothing_but_background_without_an_area_and_off_target_areas_are_clipped() {
    let Some(gpu) = gpu() else { return };
    let clip = TestVideo::new(320, 180, 30.0);
    let mut layer = VideoLayer::new(&gpu.device, Offscreen::FORMAT);
    layer.upload(&gpu.device, &gpu.queue, &clip.frame(10));
    let target = Offscreen::new(&gpu.device, 64, 64, PixelOrder::Rgba);
    let bg = [200, 10, 10];
    let px = target
        .render(&gpu.device, &gpu.queue, &layer, None, bg)
        .expect("read back");
    assert!(px.chunks(4).all(|p| close([p[0], p[1], p[2]], bg, 1)));
    // Mostly outside the target: only the visible part is drawn, and nothing fails.
    let area = Rect {
        x: -300.0,
        y: -100.0,
        width: 320.0,
        height: 180.0,
    };
    let px = target
        .render(&gpu.device, &gpu.queue, &layer, Some(area), bg)
        .expect("read back");
    assert!(!close(rgb(&px, 64, 5, 5), bg, 1), "the frame's corner shows");
    assert!(close(rgb(&px, 64, 40, 40), bg, 1), "outside the frame is background");
}

#[test]
fn a_new_frame_moves_the_box() {
    let Some(gpu) = gpu() else { return };
    let clip = TestVideo::new(320, 180, 30.0);
    let mut layer = VideoLayer::new(&gpu.device, Offscreen::FORMAT);
    let target = Offscreen::new(&gpu.device, 320, 180, PixelOrder::Rgba);
    let area = Some(Rect {
        x: 0.0,
        y: 0.0,
        width: 320.0,
        height: 180.0,
    });
    let mut white_at = vec![];
    for index in [0, 60] {
        layer.upload(&gpu.device, &gpu.queue, &clip.frame(index));
        let px = target
            .render(&gpu.device, &gpu.queue, &layer, area, [0, 0, 0])
            .expect("read back");
        let (x, y, side) = clip.box_at(index);
        let centre = rgb(&px, 320, x + side / 2, y + side / 2);
        assert!(close(centre, [255, 255, 255], 4), "box at frame {index}: {centre:?}");
        white_at.push(x);
    }
    assert!(white_at[1] > white_at[0]);
}
