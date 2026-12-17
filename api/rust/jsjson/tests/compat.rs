//! The spike's fixtures: Node wrote them, every output here must match byte for byte.
use std::fs;
use std::path::PathBuf;

fn fx(p: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../spike/fixtures").join(p)
}
fn first_diff(a: &[u8], b: &[u8]) -> String {
    let i = a.iter().zip(b).position(|(x, y)| x != y).unwrap_or(a.len().min(b.len()));
    format!("at byte {i}: rust {:?} node {:?}", String::from_utf8_lossy(&a[i.saturating_sub(20)..(i + 40).min(a.len())]), String::from_utf8_lossy(&b[i.saturating_sub(20)..(i + 40).min(b.len())]))
}

#[test]
fn json_byte_identical_to_node() {
    let mut n = 0;
    let mut bad = vec![];
    for e in fs::read_dir(fx("json")).unwrap() {
        let p = e.unwrap().path();
        if p.extension().unwrap() != "in" {
            continue;
        }
        let stem = p.with_extension("");
        let input = fs::read(&p).unwrap();
        let parsed = jsjson::parse(&input, 8192);
        if stem.ends_with("numbers-huge-exp") {
            // Known, accepted divergence: Node reads 1e400 as Infinity (stored as null); serde_json refuses.
            assert!(parsed.is_err());
            continue;
        }
        if stem.with_extension("err").exists() {
            if parsed.is_ok() {
                bad.push(format!("{}: node refused, rust parsed", p.display()));
            }
            continue;
        }
        let v = match parsed {
            Ok(v) => v,
            Err(e) => {
                bad.push(format!("{}: rust refused {e:?}", p.display()));
                continue;
            }
        };
        for (kind, got) in [("pretty", jsjson::to_pretty(&v)), ("compact", jsjson::to_compact(&v))] {
            let want = fs::read(stem.with_extension(kind)).unwrap();
            if got != want {
                bad.push(format!("{} {kind}: {}", stem.display(), first_diff(&got, &want)));
            }
            // A file Node wrote reads back and writes out unchanged.
            let again = jsjson::parse(&want, 8192).unwrap();
            let re = if kind == "pretty" { jsjson::to_pretty(&again) } else { jsjson::to_compact(&again) };
            if re != want {
                bad.push(format!("{} {kind} re-read: {}", stem.display(), first_diff(&re, &want)));
            }
            n += 1;
        }
    }
    assert!(n > 0, "no fixtures found");
    assert!(bad.is_empty(), "{n} compared, mismatches:\n{}", bad.join("\n"));
}

#[test]
fn lone_surrogates_round_trip() {
    use serde_json::json;
    let v = jsjson::parse("{\"n\":\"a\\ud83d\",\"m\":\"\\ufdd0\"}".as_bytes(), 64).unwrap();
    assert_eq!(jsjson::js_len(v["n"].as_str().unwrap()), 2);
    assert_eq!(jsjson::js_len(v["m"].as_str().unwrap()), 1);
    assert_eq!(jsjson::to_wire(v["n"].as_str().unwrap()), "a\u{FFFD}");
    let cut = jsjson::js_slice("Ana 😀", 0, 5);
    assert_eq!(jsjson::to_compact(&json!(cut)), br#""Ana \ud83d""#.to_vec());
}

#[test]
fn an_unpaired_marker_is_a_literal_char_for_len_and_slice() {
    // never produced by the parser (it writes MARK MARK), but a caller may hold any string
    for s in ["\u{FDD0}", "a\u{FDD0}", "\u{FDD0}a", "\u{FDD0}x\u{FDD0}"] {
        let n = jsjson::js_len(s);
        assert_eq!(n, s.chars().count(), "{s:?}");
        let _ = jsjson::js_slice(s, 0, 40);
        let _ = jsjson::js_slice(s, 1, 2);
    }
}
