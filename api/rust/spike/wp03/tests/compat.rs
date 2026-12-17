use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use wp03::{authcrypto as ac, jsjson, push, webauthn as wa};

fn fx(p: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../fixtures").join(p)
}
fn out(name: &str, v: &Value) {
    let d = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../out");
    fs::create_dir_all(&d).unwrap();
    fs::write(d.join(name), serde_json::to_string_pretty(v).unwrap()).unwrap();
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
    assert!(bad.is_empty(), "{n} compared, mismatches:\n{}", bad.join("\n"));
    eprintln!("json: {n} outputs byte-identical");
}

#[test]
fn json_lone_surrogates_and_lengths() {
    let v = jsjson::parse("{\"n\":\"a\\ud83d\",\"m\":\"\\ufdd0\"}".as_bytes(), 64).unwrap();
    assert_eq!(jsjson::js_len(v["n"].as_str().unwrap()), 2);
    assert_eq!(jsjson::js_len(v["m"].as_str().unwrap()), 1);
    assert_eq!(jsjson::to_wire(v["n"].as_str().unwrap()), "a\u{FFFD}");
    // passkeyName / nameOf cut at 40 UTF-16 units: an emoji on the boundary leaves half of it.
    let cut = jsjson::js_slice("Ana 😀", 0, 5);
    assert_eq!(jsjson::to_compact(&json!(cut)), br#""Ana \ud83d""#.to_vec());
    assert_eq!(jsjson::js_slice("😀😀", 1, 4), jsjson::parse("\"\\ude00\\ud83d\\ude00\"".as_bytes(), 4).unwrap().as_str().unwrap());
    // Equality survives the marker: same text, same string.
    assert_eq!(jsjson::parse(br#""\ud83d""#, 1).unwrap(), jsjson::parse(br#""\uD83D""#, 1).unwrap());
    assert_ne!(jsjson::parse(br#""\ud83d""#, 1).unwrap(), jsjson::parse(br#""\ud83e""#, 1).unwrap());
}

#[test]
fn json_depth() {
    let node_max: usize = serde_json::from_str::<Value>(&fs::read_to_string(fx("depth.json")).unwrap()).unwrap()["stringifyMaxArrayDepth"].as_u64().unwrap() as usize;
    for (depth, stack) in [(node_max, 32usize << 20), (8192, 32 << 20)] {
        let text = format!("{{\"x\":{}{}}}", "[".repeat(depth - 1), "]".repeat(depth - 1)); // the object is level 1
        let h = std::thread::Builder::new().stack_size(stack).spawn(move || {
            let v = jsjson::parse(text.as_bytes(), 8192).unwrap();
            let o = jsjson::to_compact(&v);
            drop(v); // Value's Drop is recursive too
            o.len()
        }).unwrap();
        assert!(h.join().is_ok(), "depth {depth} on a {stack} byte stack");
    }
    assert_eq!(jsjson::parse(format!("{}{}", "[".repeat(8193), "]".repeat(8193)).as_bytes(), 8192), Err(jsjson::ParseError::TooDeep));
    // depth counting ignores brackets inside strings
    assert!(jsjson::parse(format!("[\"{}\"]", "[".repeat(10000)).as_bytes(), 2).is_ok());
}

#[test]
fn webauthn_same_outcomes_as_simplewebauthn() {
    let cases: Vec<Value> = serde_json::from_slice(&fs::read(fx("webauthn.json")).unwrap()).unwrap();
    let mut bad = vec![];
    for c in &cases {
        let name = c["name"].as_str().unwrap();
        let i = &c["input"];
        let node = &c["node"];
        let e = wa::Expect { challenge: i["expectedChallenge"].as_str().unwrap_or(""), origin: i["expectedOrigin"].as_str().unwrap_or(""), rp_id: i["expectedRPID"].as_str().unwrap_or("") };
        let got = match c["kind"].as_str().unwrap() {
            "reg" => match wa::verify_registration(&i["response"], &e) {
                Ok(wa::Reg::Verified { id, public_key, counter }) => json!({"ok": true, "verified": true, "id": id, "publicKey": wa::b64u(&public_key), "counter": counter}),
                Ok(wa::Reg::NotVerified) => json!({"ok": true, "verified": false}),
                Err(m) => json!({"ok": false, "error": m}),
            },
            "auth" => {
                let pk = wa::b64u_dec(i["credential"]["publicKey"].as_str().unwrap());
                match wa::verify_authentication(&i["response"], &e, &pk, i["credential"]["counter"].as_u64().unwrap() as u32) {
                    Ok(a) => json!({"ok": true, "verified": a.verified, "newCounter": a.new_counter}),
                    Err(m) => json!({"ok": false, "error": m}),
                }
            }
            _ => json!({"publicKey": i["row"]["publicKey"]}), // softPasskey's stored row = what registration stores
        };
        if &got != node {
            bad.push(format!("{name}:\n  rust {got}\n  node {node}"));
        }
    }
    assert!(bad.is_empty(), "{} of {} differ:\n{}", bad.len(), cases.len(), bad.join("\n"));
    eprintln!("webauthn: {} cases identical", cases.len());
}

#[test]
fn crypto_both_ways() {
    let f: Value = serde_json::from_slice(&fs::read(fx("crypto.json")).unwrap()).unwrap();
    let secret = f["secretHex"].as_str().unwrap();
    for s in f["secretFiles"].as_array().unwrap() {
        assert_eq!(ac::js_trim(s["raw"].as_str().unwrap()), s["trimmed"].as_str().unwrap());
    }
    // sessions made by Node verify here, and parse the way sessionUser reads them
    for c in f["cookies"].as_array().unwrap() {
        let t = c["token"].as_str().unwrap();
        assert_eq!(ac::verify_sig(secret, t), Some(c["payload"].as_str().unwrap()));
        let mut tampered = t.to_string();
        tampered.insert(1, 'x');
        assert_eq!(ac::verify_sig(secret, &tampered), None);
        let s = ac::parse_session(c["payload"].as_str().unwrap());
        assert_eq!(s.uid, "u1");
        assert!(s.exp > 1.7e12);
    }
    assert_eq!(ac::parse_session("u1:5:3:b:lzx").at, Some(i64::from_str_radix("lzx", 36).unwrap()));
    // password hashes made by Node verify here (ln=15 and other params / key length)
    for h in f["hashes"].as_array().unwrap() {
        let (pw, stored) = (h["pw"].as_str().unwrap(), h["h"].as_str().unwrap());
        assert!(ac::verify_password(pw, stored), "{pw}");
        assert!(!ac::verify_password(&format!("{pw}x"), stored));
    }
    // NFKC: composed and decomposed Å are one password
    assert!(ac::verify_password("A\u{030a}ngstrom pass", f["hashes"][3]["h"].as_str().unwrap()));
    let key = ac::derive_key(secret).unwrap();
    assert_eq!(key.iter().map(|b| format!("{b:02x}")).collect::<String>(), f["hkdfKeyHex"].as_str().unwrap());
    for s in f["sealed"].as_array().unwrap() {
        let (aad, plain, sealed) = (s["aad"].as_str().unwrap(), s["plain"].as_str().unwrap(), s["sealed"].as_str().unwrap());
        assert_eq!(ac::open(&key, sealed, aad).as_deref(), Some(plain));
        assert_eq!(ac::open(&key, sealed, &format!("{aad}x")), None);
    }
    for t in f["tags"].as_array().unwrap() {
        assert_eq!(ac::tag_hash(t["tag"].as_str().unwrap(), t["v"].as_str().unwrap()), t["hex"].as_str().unwrap());
    }
    let wh = &f["webhook"];
    assert_eq!(ac::webhook_signature(wh["secret"].as_str().unwrap(), wh["body"].as_str().unwrap(), wh["ts"].as_u64().unwrap()), wh["header"].as_str().unwrap());

    // ---- the other direction: values made here, checked by node/check.mjs
    let rnd = |n: usize| { let mut b = vec![0u8; n]; rand_core::RngCore::fill_bytes(&mut rand_core::OsRng, &mut b); b };
    let exp = 4102444800000u64;
    let cookies: Vec<Value> = [format!("u1:{exp}:3:c"), format!("u1:{exp}:3:b:{}", 1700000000000u64.to_string())].iter().map(|p| json!({"payload": p, "token": ac::sign(secret, p)})).collect();
    let hashes: Vec<Value> = ["correct horse battery", "ﬁnancial ﬁtness", "😀😀😀😀😀😀😀😀😀😀"].iter().map(|pw| json!({"pw": pw, "h": ac::hash_password(pw, &rnd(16).try_into().unwrap())})).collect();
    let sealed: Vec<Value> = [("calendar:t_1", "ogt_abc"), ("", ""), ("u1:webhook.url", "https://ha.local/ü 😀")].iter()
        .map(|(aad, p)| json!({"aad": aad, "plain": p, "sealed": ac::seal(&key, p, aad, rnd(12).try_into().unwrap())})).collect();
    // push: encrypt to Node's subscription with Node's VAPID keys; Node decrypts and checks the JWT
    let sub = &f["sub"];
    let ua = wa::b64u_dec(sub["keys"]["p256dh"].as_str().unwrap());
    let auth = wa::b64u_dec(sub["keys"]["auth"].as_str().unwrap());
    let eph = p256::SecretKey::random(&mut rand_core::OsRng);
    let plain = "{\"title\":\"Rest over\",\"body\":\"Next set \\ud83d\\udcaa\"}".as_bytes();
    let body = push::encrypt(&ua, &auth, plain, &eph, rnd(16).try_into().unwrap()).unwrap();
    let vapid = &f["vapid"];
    let hdr = push::vapid_header(sub["endpoint"].as_str().unwrap(), "mailto:admin@localhost", vapid["privateKey"].as_str().unwrap(), vapid["publicKey"].as_str().unwrap(), 1_900_000_000).unwrap();
    // Node's body opens here too (same RFC 8291 derivation in both directions)
    let ua_secret = p256::SecretKey::from_slice(&wa::b64u_dec(sub["priv"].as_str().unwrap())).unwrap();
    let node_body = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, f["nodePush"]["body"].as_str().unwrap()).unwrap();
    assert_eq!(push::decrypt(&ua_secret, &auth, &node_body).unwrap(), "{\"title\":\"Rest over\",\"body\":\"Next set 💪\"}".as_bytes().to_vec());
    let rust_vapid = push::generate_vapid(&p256::SecretKey::random(&mut rand_core::OsRng));
    out("rust.json", &json!({
        "secretHex": secret, "cookies": cookies, "hashes": hashes, "sealed": sealed,
        "push": {"body": base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &body), "authorization": hdr, "plain": String::from_utf8_lossy(plain)},
        "vapid": {"publicKey": rust_vapid.0, "privateKey": rust_vapid.1}
    }));
}
