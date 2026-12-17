//! U1 parity (HANDOFF-rust-plan.md R4): 1,000 seeded fixtures, each run through the real `stampPut`
//! of api/sync-stamps.js with a pinned clock (gen/gen.mjs), and through the Rust port here. The
//! document stored, the report and "it throws" must match byte for byte (through jsjson, Node's
//! JSON.stringify). The fixtures are generated, not committed (9 MB): the test runs the generator
//! when the file is missing, so it needs `node` (CI has it).
use serde_json::Value;
use std::path::Path;

fn text(v: &Value, k: &str) -> Option<String> {
    v.get(k).and_then(Value::as_str).map(str::to_owned)
}
fn parse(s: &str) -> Value {
    jsjson::parse(s.as_bytes(), 4096).expect("fixture JSON")
}

#[test]
fn stamp_put_matches_node_on_every_fixture() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let file = root.join("fixtures/fixtures.jsonl");
    if !file.exists() {
        let ok = std::process::Command::new("node").arg("gen/gen.mjs").current_dir(root).status().expect("node gen/gen.mjs").success();
        assert!(ok, "gen/gen.mjs failed");
    }
    let lines = std::fs::read_to_string(&file).unwrap();
    let (mut n, mut diffs, mut threw) = (0usize, Vec::new(), 0usize);
    for (i, line) in lines.lines().enumerate() {
        let f = parse(line);
        let cur = parse(&text(&f, "cur").unwrap());
        let mut next = parse(&text(&f, "next").unwrap());
        let mut opts = parse(&text(&f, "opts").unwrap());
        let got = sync_stamps_rs::port::stamp_put(cur, &mut next, &mut opts);
        n += 1;
        if text(&f, "error").is_some() {
            threw += 1;
            if got.is_ok() {
                diffs.push(format!("fixture {i}: Node threw, Rust returned"));
            }
            continue;
        }
        if let Err(e) = got {
            diffs.push(format!("fixture {i}: Rust failed: {e}"));
            continue;
        }
        let want = text(&f, "expect").unwrap();
        let have = String::from_utf8(jsjson::to_compact(&next)).unwrap();
        if have != want {
            let at = have.bytes().zip(want.bytes()).position(|(a, b)| a != b).unwrap_or(have.len().min(want.len()));
            let lo = at.saturating_sub(60);
            diffs.push(format!("fixture {i}: document differs at byte {at}\n  node: ...{}\n  rust: ...{}", &want[lo..(at + 80).min(want.len())], &have[lo..(at + 80).min(have.len())]));
            continue;
        }
        if let Some(r) = text(&f, "report") {
            let have = opts.get("report").map(|r| String::from_utf8(jsjson::to_compact(r)).unwrap());
            if have.as_deref() != Some(r.as_str()) {
                diffs.push(format!("fixture {i}: report differs: node {r} rust {have:?}"));
            }
        }
    }
    assert_eq!(n, 1000, "fixture count");
    assert!(threw >= 1, "the throwing path is exercised");
    println!("parity: {n} fixtures, {threw} where Node throws, {} diffs", diffs.len());
    assert!(diffs.is_empty(), "{} diffs, first:\n{}", diffs.len(), diffs.iter().take(5).cloned().collect::<Vec<_>>().join("\n"));
}
