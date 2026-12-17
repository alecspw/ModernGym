//! U2 parity (HANDOFF-rust-plan.md R4): seeded states, each asked the questions of api/nudge.js through the
//! real functions (gen/gen.mjs, clock pinned), and the same questions asked of the Rust port here. The
//! answer, or "it throws", must match byte for byte (through jsjson, Node's JSON.stringify). The
//! fixtures are generated, not committed: the test runs the generator when the file is missing, so it
//! needs `node` (CI has it).
use serde_json::Value;
use std::path::Path;

fn text(v: &Value, k: &str) -> Option<String> {
    v.get(k).and_then(Value::as_str).map(str::to_owned)
}
fn parse(s: &str) -> Value {
    jsjson::parse(s.as_bytes(), 4096).expect("fixture JSON")
}

fn run(f: &str, s: Value, a: &[Value]) -> Result<Value, String> {
    let at = |i: usize| a.get(i).cloned().unwrap_or_else(nudge_rs::js::undefined);
    use nudge_rs::port;
    match f {
        "nudgeFor" => port::nudge_for(s, at(0)),
        "excusedOn" => port::excused_on(s, at(0)),
        "toneOf" => port::tone_of(at(0)),
        "nudgeMinute" => port::nudge_minute(at(0)),
        "nudgeWindowOpen" => port::nudge_window_open(at(0), at(1)),
        "lineIndex" => port::line_index(at(0), at(1)),
        _ => panic!("unknown function {f}"),
    }
}

#[test]
fn nudge_functions_match_node_on_every_fixture() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let file = root.join("fixtures/fixtures.jsonl");
    if !file.exists() {
        let ok = std::process::Command::new("node").arg("gen/gen.mjs").current_dir(root).status().expect("node gen/gen.mjs").success();
        assert!(ok, "gen/gen.mjs failed");
    }
    // The clock the fixtures ran on (Date.now() there): the port reads it where `today` is left out.
    // SAFETY: this is the only test of the binary, so no other thread reads or writes the environment.
    unsafe { std::env::set_var("RUST_ANYTHING_NOW_MS", "1800000000000") };
    let lines = std::fs::read_to_string(&file).unwrap();
    let (mut states, mut calls, mut threw, mut diffs) = (0usize, 0usize, 0usize, Vec::new());
    for (i, line) in lines.lines().enumerate() {
        let f = parse(line);
        states += 1;
        let state = if f.get("undef") == Some(&Value::Bool(true)) { nudge_rs::js::undefined() } else { parse(&text(&f, "s").unwrap()) };
        for c in f["calls"].as_array().unwrap() {
            let name = text(c, "fn").unwrap();
            let args = parse(&text(c, "args").unwrap());
            let got = run(&name, state.clone(), args.as_array().unwrap());
            calls += 1;
            let what = format!("fixture {i}: {name}{}", text(c, "args").unwrap());
            if c.get("throws").is_some() {
                threw += 1;
                if got.is_ok() {
                    diffs.push(format!("{what}: Node threw {}, Rust returned", c["throws"]));
                }
                continue;
            }
            match got {
                Err(e) => diffs.push(format!("{what}: Rust failed: {e}")),
                Ok(v) => {
                    let (have, want) = (String::from_utf8(jsjson::to_compact(&v)).unwrap(), text(c, "expect").unwrap());
                    if have != want {
                        diffs.push(format!("{what}: node {want} rust {have}"));
                    }
                }
            }
        }
    }
    println!("parity: {states} states, {calls} calls, {threw} where Node throws, {} diffs", diffs.len());
    assert!(states >= 1000 && threw >= 10, "the fixtures are all there and the throwing paths are in");
    assert!(diffs.is_empty(), "{} diffs, first:\n{}", diffs.len(), diffs.iter().take(8).cloned().collect::<Vec<_>>().join("\n"));
}
