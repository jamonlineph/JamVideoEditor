//! Argument handling, kept apart from `main` so it can be tested on every platform (phones and
//! simulators included, where a test cannot start another process).

use jamcut_core::units;

const HELP: &str = "\
jamcut: the JamCut Studio engine (Rust, in development)

Usage:
  jamcut --version                 Version and platform
  jamcut timecode <seconds> <fps>  Timecode for a time, as the editor shows it
  jamcut help                      This text";

/// The output for a command line, or the reason it is wrong.
pub fn run(args: &[String]) -> Result<String, String> {
    let words: Vec<&str> = args.iter().map(String::as_str).collect();
    match words.as_slice() {
        [] | ["help"] | ["--help"] | ["-h"] => Ok(HELP.to_string()),
        ["--version"] | ["-V"] | ["version"] => Ok(version()),
        ["timecode", seconds, fps] => {
            let seconds = number(seconds, "seconds")?;
            let fps = number(fps, "fps")?;
            if fps <= 0.0 {
                return Err("fps must be more than 0".into());
            }
            Ok(units::format_timecode(seconds, fps))
        }
        [command, ..] => Err(format!("unknown command or arguments: {command} (try: jamcut help)")),
    }
}

fn version() -> String {
    format!(
        "jamcut {} ({}-{})",
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
        std::env::consts::ARCH
    )
}

fn number(text: &str, name: &str) -> Result<f64, String> {
    text.parse::<f64>()
        .ok()
        .filter(|n| n.is_finite())
        .ok_or_else(|| format!("{name} must be a number, not {text:?}"))
}

#[cfg(test)]
mod tests {
    use super::run;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn prints_version_and_platform() {
        let out = run(&args(&["--version"])).unwrap();
        assert!(out.starts_with(concat!("jamcut ", env!("CARGO_PKG_VERSION"))));
        assert!(out.contains(std::env::consts::OS));
    }

    #[test]
    fn formats_timecode() {
        assert_eq!(run(&args(&["timecode", "600", "29.97"])).unwrap(), "10:00;00");
        assert_eq!(run(&args(&["timecode", "61.5", "30"])).unwrap(), "01:01:15");
    }

    #[test]
    fn explains_bad_input() {
        assert!(
            run(&args(&["timecode", "ten", "30"]))
                .unwrap_err()
                .contains("seconds must be a number")
        );
        assert!(run(&args(&["timecode", "1", "0"])).unwrap_err().contains("fps"));
        assert!(run(&args(&["render"])).unwrap_err().contains("unknown command"));
        assert!(run(&args(&[])).unwrap().contains("Usage"));
    }
}
