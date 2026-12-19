//! `jamcut`: the Rust engine's command line. `serve` and `mcp` arrive in R5 (`docs/RUST-PLAN.md`);
//! until then it reports its version and platform, and formats timecode as a smoke test.

mod cli;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match cli::run(&args) {
        Ok(out) => println!("{out}"),
        Err(err) => {
            eprintln!("jamcut: {err}");
            std::process::exit(2);
        }
    }
}
