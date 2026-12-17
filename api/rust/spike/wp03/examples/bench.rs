fn main() {
    let p = std::env::args().nth(1).unwrap();
    let b = std::fs::read(&p).unwrap(); let clean = String::from_utf8_lossy(&b).replace("\\ud83d\"", "x\"").into_bytes();
    let t = std::time::Instant::now();
    for _ in 0..20 { let v = wp03::jsjson::parse(&b, 8192).unwrap(); std::hint::black_box(wp03::jsjson::to_compact(&v)); }
    let js = t.elapsed() / 20;
    let t = std::time::Instant::now();
    for _ in 0..20 { let v: serde_json::Value = serde_json::from_slice(&clean).unwrap(); std::hint::black_box(serde_json::to_vec(&v).unwrap()); }
    println!("{} bytes: jsjson parse+write {:?}, plain serde_json {:?}", b.len(), js, t.elapsed() / 20);
}
