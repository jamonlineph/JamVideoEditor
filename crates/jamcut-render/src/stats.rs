//! Frame timing for the preview: how evenly frames reach the screen, and what each one cost.

use std::collections::VecDeque;

/// The last few hundred frame intervals and per-frame costs, in milliseconds.
#[derive(Clone, Debug, Default)]
pub struct FrameStats {
    intervals: VecDeque<f64>,
    costs: VecDeque<f64>,
    last_present_ms: Option<f64>,
    /// Frames shown since the preview started.
    pub frames: u64,
    /// Video frames uploaded since the preview started.
    pub uploads: u64,
}

/// A summary of [`FrameStats`].
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct FrameSummary {
    /// Frames shown since the preview started.
    pub frames: u64,
    /// Video frames uploaded since the preview started.
    pub uploads: u64,
    /// Frames per second over the window.
    pub fps: f64,
    /// Mean time between frames, in milliseconds.
    pub interval_ms: f64,
    /// 95th percentile of the time between frames.
    pub interval_p95_ms: f64,
    /// Longest time between frames.
    pub interval_max_ms: f64,
    /// Mean time the CPU spent on a frame (new video frame, upload, encode, submit).
    pub cost_ms: f64,
    /// 95th percentile of that time.
    pub cost_p95_ms: f64,
}

const WINDOW: usize = 240;

impl FrameStats {
    /// Records a frame reaching the screen at `at_ms` (any monotonic clock) after `cost_ms` of work.
    pub fn presented(&mut self, at_ms: f64, cost_ms: f64) {
        if let Some(last) = self.last_present_ms {
            push(&mut self.intervals, at_ms - last);
        }
        self.last_present_ms = Some(at_ms);
        push(&mut self.costs, cost_ms);
        self.frames += 1;
    }

    /// Starts the window again, for example after a pause, keeping the counts.
    pub fn restart_window(&mut self) {
        self.intervals.clear();
        self.costs.clear();
        self.last_present_ms = None;
    }

    /// Means and percentiles over the last frames.
    pub fn summary(&self) -> FrameSummary {
        let mean = |v: &VecDeque<f64>| {
            if v.is_empty() {
                0.0
            } else {
                v.iter().sum::<f64>() / v.len() as f64
            }
        };
        let interval_ms = mean(&self.intervals);
        FrameSummary {
            frames: self.frames,
            uploads: self.uploads,
            fps: if interval_ms > 0.0 { 1000.0 / interval_ms } else { 0.0 },
            interval_ms,
            interval_p95_ms: percentile(&self.intervals, 0.95),
            interval_max_ms: self.intervals.iter().copied().fold(0.0, f64::max),
            cost_ms: mean(&self.costs),
            cost_p95_ms: percentile(&self.costs, 0.95),
        }
    }
}

fn push(v: &mut VecDeque<f64>, x: f64) {
    if v.len() == WINDOW {
        v.pop_front();
    }
    v.push_back(x);
}

fn percentile(v: &VecDeque<f64>, p: f64) -> f64 {
    if v.is_empty() {
        return 0.0;
    }
    let mut sorted: Vec<f64> = v.iter().copied().collect();
    sorted.sort_by(f64::total_cmp);
    sorted[((sorted.len() - 1) as f64 * p).round() as usize]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steady_sixty() {
        let mut s = FrameStats::default();
        for i in 0..100 {
            s.presented(f64::from(i) * 16.0, 2.0);
        }
        let m = s.summary();
        assert_eq!(m.frames, 100);
        assert!((m.fps - 62.5).abs() < 1e-9);
        assert_eq!(m.interval_p95_ms, 16.0);
        assert_eq!(m.cost_ms, 2.0);
    }

    #[test]
    fn a_hitch_shows_in_the_max_and_window_is_bounded() {
        let mut s = FrameStats::default();
        let mut t = 0.0;
        for i in 0..1000 {
            t += if i == 990 { 100.0 } else { 16.0 };
            s.presented(t, 1.0);
        }
        let m = s.summary();
        assert_eq!(m.interval_max_ms, 100.0);
        assert_eq!(s.intervals.len(), WINDOW);
        s.restart_window();
        assert_eq!(s.summary().fps, 0.0);
        assert_eq!(s.summary().frames, 1000);
    }
}
