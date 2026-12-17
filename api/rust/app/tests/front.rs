#![allow(clippy::disallowed_methods)] // test setup writes its fixtures directly
//! The binary against a stub `server.js` (needs `node` on PATH).
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::process::{Child, Command, Stdio};

const STUB: &str = r#"
import http from 'node:http';
const s = http.createServer((req, res) => {
  if (req.url === '/stall') { req.socket.destroy(); return; }
  let n = 0;  req.on('data', d => { n += d.length; });
  req.on('end', () => res.end(JSON.stringify({ front: req.headers['x-mg-front'], peer: req.headers['x-mg-peer'], uid: req.headers['x-mg-uid'] || null, host: req.headers.host, n, rport: req.socket.remotePort, env: process.env.MG_FRONT, lh: process.env.LISTEN_HOST, port0: process.env.PORT })));
});
s.listen(0, () => {
  console.log('gym-api on :' + s.address().port + ' (rpID=x, origin=y)');
  if (process.env.STUB_EXIT) setTimeout(() => process.exit(+process.env.STUB_EXIT), 200);
});
setTimeout(() => process.exit(9), 30000);
process.on('SIGTERM', () => s.close(() => process.exit(7)));
"#;

struct Run {
    child: Child,
    port: u16,
}
impl Drop for Run {
    fn drop(&mut self) {
        // take the stub down too, or it outlives the test and holds cargo's output pipe
        #[cfg(unix)]
        unsafe {
            libc::kill(self.child.id() as i32, libc::SIGTERM)
        };
        #[cfg(not(unix))]
        let _ = Command::new("taskkill").args(["/T", "/F", "/PID", &self.child.id().to_string()]).output();
        let _ = self.child.wait();
    }
}

fn start(name: &str, extra: &[(&str, &str)]) -> (Run, String) {
    let dir = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join(name);
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("server.js"), STUB).unwrap();
    let mut c = Command::new(env!("CARGO_BIN_EXE_mg-api"));
    c.env("MG_API_DIR", &dir).env("PORT", "0").stdout(Stdio::piped());
    for (k, v) in extra {
        c.env(k, v);
    }
    let mut child = c.spawn().unwrap();
    let mut out = BufReader::new(child.stdout.take().unwrap());
    let mut line = String::new();
    out.read_line(&mut line).unwrap();
    let port: u16 = line.trim().strip_prefix("gym-api on :").unwrap().split(' ').next().unwrap().parse().unwrap();
    (Run { child, port }, line)
}

fn get(port: u16, extra_headers: &str) -> String {
    get_path(port, "/x", extra_headers)
}

fn get_path(port: u16, path: &str, extra_headers: &str) -> String {
    let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
    write!(s, "GET {path} HTTP/1.0\r\nHost: example.test\r\n{extra_headers}\r\n").unwrap();
    let mut r = String::new();
    s.read_to_string(&mut r).unwrap();
    r
}

#[test]
fn spoofed_x_mg_headers_never_reach_the_child() {
    let (run, line) = start("spoof", &[]);
    assert!(line.contains(&format!(":{} (rpID=x, origin=y)", run.port)), "{line}");
    let r = get(run.port, "X-MG-Peer: 6.6.6.6\r\nx-mg-uid: admin\r\nX-MG-Front: guess\r\n");
    assert!(r.contains(r#""uid":null"#), "{r}");
    assert!(r.contains(r#""peer":"::ffff:127.0.0.1""#), "{r}");
    assert!(r.contains(r#""host":"example.test""#), "{r}");
    assert!(r.contains(r#""lh":"127.0.0.1""#) && r.contains(r#""port0":"0""#), "{r}");
    // the secret the child got in its env is the one on the request, not the client's guess
    let env = r.split(r#""env":""#).nth(1).unwrap().split('"').next().unwrap();
    assert_eq!(env.len(), 64);
    assert!(r.contains(&format!(r#""front":"{env}""#)), "{r}");
}

#[test]
fn request_body_streams_through() {
    let (run, _) = start("body", &[]);
    let mut s = TcpStream::connect(("127.0.0.1", run.port)).unwrap();
    write!(s, "POST /up HTTP/1.1\r\nHost: h\r\nConnection: close\r\nTransfer-Encoding: chunked\r\n\r\n").unwrap();
    for _ in 0..8 {
        write!(s, "10000\r\n").unwrap();
        s.write_all(&[b'a'; 0x10000]).unwrap();
        write!(s, "\r\n").unwrap();
    }
    write!(s, "0\r\n\r\n").unwrap();
    let mut r = String::new();
    s.read_to_string(&mut r).unwrap();
    assert!(r.contains(r#""n":524288"#), "{r}");
}

#[test]
fn exits_with_the_childs_code() {
    let (mut run, _) = start("exit", &[("STUB_EXIT", "3")]);
    assert_eq!(run.child.wait().unwrap().code(), Some(3));
}

#[cfg(unix)]
#[test]
fn sigterm_is_forwarded_and_its_exit_code_returned() {
    let (mut run, _) = start("term", &[]);
    unsafe { libc::kill(run.child.id() as i32, libc::SIGTERM) };
    assert_eq!(run.child.wait().unwrap().code(), Some(7));
}

#[test]
fn child_exiting_zero_gives_zero() {
    let (mut run, _) = start("exit0", &[("STUB_EXIT", "0")]);
    assert_eq!(run.child.wait().unwrap().code(), Some(0));
}

/// One response off a keep-alive connection: status line, then a Content-Length body.
fn read_response(r: &mut BufReader<TcpStream>) -> (String, String) {
    let mut status = String::new();
    r.read_line(&mut status).unwrap();
    let mut len = 0;
    loop {
        let mut l = String::new();
        r.read_line(&mut l).unwrap();
        if l == "\r\n" {
            break;
        }
        if let Some(v) = l.to_ascii_lowercase().strip_prefix("content-length:") {
            len = v.trim().parse().unwrap();
        }
    }
    let mut body = vec![0; len];
    r.read_exact(&mut body).unwrap();
    (status, String::from_utf8(body).unwrap())
}

#[test]
fn a_client_that_never_finishes_its_headers_is_dropped() {
    let (run, _) = start("slowloris", &[("MG_HEADER_TIMEOUT_MS", "400")]);
    let mut s = TcpStream::connect(("127.0.0.1", run.port)).unwrap();
    s.set_read_timeout(Some(std::time::Duration::from_secs(10))).unwrap();
    s.write_all(b"GET /x HTTP/1.1\r\nHost: h\r\nX-Slow: ").unwrap();
    let t = std::time::Instant::now();
    let mut buf = [0u8; 64];
    // closed by the server: EOF or a reset; a read timeout (WouldBlock/TimedOut) would mean it was kept
    match s.read(&mut buf) {
        Ok(0) => {}
        Err(e) if matches!(e.kind(), std::io::ErrorKind::ConnectionReset | std::io::ErrorKind::ConnectionAborted) => {}
        other => panic!("expected the connection to be dropped, got {other:?}"),
    }
    assert!(t.elapsed() < std::time::Duration::from_secs(5), "{:?}", t.elapsed());
    // a whole request is still answered
    assert!(get(run.port, "").contains(r#""n":0"#));
}

#[test]
fn a_socket_node_destroys_is_a_502_and_is_not_reused() {
    let (run, _) = start("stalled", &[]);
    let s = TcpStream::connect(("127.0.0.1", run.port)).unwrap();
    s.set_read_timeout(Some(std::time::Duration::from_secs(10))).unwrap();
    let mut w = s.try_clone().unwrap();
    let mut r = BufReader::new(s);
    let mut ask = |path: &str| {
        write!(w, "GET {path} HTTP/1.1\r\nHost: h\r\n\r\n").unwrap();
        read_response(&mut r)
    };
    let rport = |b: &str| b.split(r#""rport":"#).nth(1).unwrap().split(',').next().unwrap().to_owned();
    let (st, b) = ask("/x");
    assert!(st.contains("200"), "{st}");
    let first = rport(&b);
    // control: a healthy upstream connection is reused
    assert_eq!(rport(&ask("/x").1), first);
    let (st, b) = ask("/stall");
    assert!(st.contains("502"), "{st}");
    assert!(b.contains(r#""code":"bad_gateway""#), "{b}");
    // the next request goes out on a new upstream connection, not the destroyed one
    let (st, b) = ask("/x");
    assert!(st.contains("200"), "{st} {b}");
    assert_ne!(rport(&b), first);
}

#[test]
fn data_rev_answers_only_a_valid_session_and_proxies_every_refusal() {
    use base64::Engine;
    use hmac::{Hmac, Mac};
    let data = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("rev-data");
    std::fs::create_dir_all(&data).unwrap();
    let secret = "s".repeat(64);
    std::fs::write(data.join("secret"), format!("\u{feff}{secret}\n")).unwrap();
    std::fs::write(data.join("db.json"), r#"{"users":[{"id":"u1"},{"id":"u2","disabled":true},{"id":"u3","sv":1}]}"#).unwrap();
    let _ = std::fs::remove_file(data.join("state-u1.json"));
    let tok = |p: &str| {
        let mut m = <Hmac<sha2::Sha256> as Mac>::new_from_slice(secret.as_bytes()).unwrap();
        m.update(p.as_bytes());
        format!("{p}.{}", base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(m.finalize().into_bytes()))
    };
    let (run, _) = start("rev", &[("DATA_DIR", data.to_str().unwrap())]);
    let far = "99999999999999";
    let rev = |h: &str| get_path(run.port, "/api/data/rev", h);
    // valid: Rust answers ({rev:0}, no state file yet), the stub never sees it
    let ok = rev(&format!("Cookie: gymsid={}\r\n", tok(&format!("u1:{far}:0"))));
    assert!(ok.contains(r#"{"rev":0}"#) && !ok.contains(r#""front""#), "{ok}");
    // anonymous, forged, expired, revoked, disabled, unknown: all reach Node
    for h in [
        String::new(),
        format!("Cookie: gymsid={}x\r\n", tok(&format!("u1:{far}:0"))),
        format!("Cookie: gymsid={}\r\n", tok("u1:1:0")),
        format!("Cookie: gymsid={}\r\n", tok(&format!("u3:{far}:0"))),
        format!("Authorization: Bearer {}\r\n", tok(&format!("u2:{far}:0"))),
        format!("Cookie: gymsid={}\r\n", tok(&format!("nobody:{far}:0"))),
    ] {
        let r = rev(&h);
        assert!(r.contains(r#""front""#), "{h}: {r}");
    }
}

#[test]
fn oauth_discovery_is_answered_only_with_mcp_on() {
    let (run, _) = start("oauth-on", &[("MCP", "on"), ("ORIGIN", "https://g.test/"), ("BASE_PATH", "gym")]);
    let r = get_path(run.port, "/.well-known/oauth-protected-resource/gym/mcp", "Origin: https://g.test\r\n");
    assert!(r.contains(r#"{"resource":"https://g.test/gym/mcp","authorization_servers":["https://g.test/gym"]"#) && !r.contains(r#""front""#), "{r}");
    assert!(r.to_ascii_lowercase().contains("access-control-allow-origin: https://g.test"), "{r}");
    let r = get_path(run.port, "/.well-known/openid-configuration", "");
    assert!(r.contains(r#""issuer":"https://g.test/gym""#), "{r}");
    // a path Node has no route for still goes to Node
    assert!(get_path(run.port, "/.well-known/oauth-authorization-server/gym/mcp", "").contains(r#""front""#));
    drop(run);
    let (run, _) = start("oauth-off", &[("ORIGIN", "https://g.test")]);
    assert!(get_path(run.port, "/.well-known/oauth-authorization-server", "").contains(r#""front""#));
}
