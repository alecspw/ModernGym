// depth <nesting> <stack KiB>: parse, write and drop on a thread of that stack size.
fn main() {
    let a: Vec<usize> = std::env::args().skip(1).map(|s| s.parse().unwrap()).collect();
    let (depth, kib) = (a[0], a[1]);
    let text = format!("{{\"x\":{}0{}}}", "[{\"a\":".repeat(depth / 2), "}]".repeat(depth / 2));
    let h = std::thread::Builder::new().stack_size(kib << 10).spawn(move || {
        let v = wp03::jsjson::parse(text.as_bytes(), usize::MAX).unwrap();
        let n = wp03::jsjson::to_pretty(&v).len();
        drop(v);
        n
    }).unwrap();
    println!("ok {}", h.join().unwrap());
}
