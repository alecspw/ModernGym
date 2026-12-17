fn main() {
    for len in [16usize, 64, 65, 128] {
        let r = std::panic::catch_unwind(|| wp03::authcrypto::scrypt_raw("pw", b"saltsalt", 10, 8, 1, len).len());
        println!("len {len}: {:?}", r.is_ok());
    }
}
// hex of the 128-byte key, head and tail, to compare with Node
#[allow(dead_code)]
fn _x() {}
