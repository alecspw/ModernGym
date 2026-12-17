//! The binary against a stub `server.js` (needs `node` on PATH).
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::process::{Child, Command, Stdio};

const STUB: &str = r#"
import http from 'node:http';
const s = http.createServer((req, res) => {
  let n = 0;
  req.on('data', d => { n += d.length; });
  req.on('end', () => res.end(JSON.stringify({ front: req.headers['x-mg-front'], peer: req.headers['x-mg-peer'], uid: req.headers['x-mg-uid'] || null, host: req.headers.host, n, env: process.env.MG_FRONT, lh: process.env.LISTEN_HOST, port0: process.env.PORT })));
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
    let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
    write!(s, "GET /x HTTP/1.0\r\nHost: example.test\r\n{extra_headers}\r\n").unwrap();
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
