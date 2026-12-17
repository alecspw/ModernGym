fn main() { let k = wp03::authcrypto::scrypt_raw("pw", b"saltsalt", 10, 8, 1, 128); let h: String = k.iter().map(|b| format!("{b:02x}")).collect(); println!("{} {}", &h[..32], &h[h.len()-16..]); }
