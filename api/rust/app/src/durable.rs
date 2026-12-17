//! Writes that survive a power cut, not only a killed process: api/durable.js, ported.
//! Temporary file, fsync, rename, fsync of the directory (R3 in HANDOFF-rust-plan.md 12.2).
//! Every durable write in mg-api goes through here (clippy `disallowed-methods` enforces it).
use std::fs::OpenOptions;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

fn tmp_name(file: &Path) -> PathBuf {
    let mut s = file.as_os_str().to_owned();
    s.push(".tmp");
    PathBuf::from(s)
}

/// durable.js `atomicWrite`: `bytes` at `file`, durably. The temporary name is fixed (`<file>.tmp`)
/// like Node's; on an error it is left behind and the next write truncates it.
pub fn write(file: &Path, bytes: &[u8], mode: Option<u32>) -> io::Result<()> {
    let tmp = tmp_name(file);
    let mut o = OpenOptions::new();
    o.write(true).create(true).truncate(true);
    #[cfg(unix)]
    if let Some(m) = mode {
        std::os::unix::fs::OpenOptionsExt::mode(&mut o, m);
    }
    #[allow(clippy::disallowed_methods)] // durable.rs is the one place that opens files for writing
    let mut f = o.open(&tmp)?;
    // on the open handle, before any byte goes in (a leftover .tmp keeps its old mode otherwise); a host
    // filesystem that refuses chmod is not an error (durable.js)
    #[cfg(unix)]
    if let Some(m) = mode {
        let _ = f.set_permissions(std::os::unix::fs::PermissionsExt::from_mode(m));
    }
    #[cfg(not(unix))]
    let _ = mode;
    f.write_all(bytes)?;
    f.sync_all()?;
    drop(f);
    #[allow(clippy::disallowed_methods)] // the rename half of the durable write
    std::fs::rename(&tmp, file)?;
    if let Some(dir) = file.parent() {
        sync_dir(dir);
    }
    Ok(())
}

/// fsync of a directory, so a rename inside it is on disk. Best effort: errors are ignored.
/// Windows: nothing (Node's attempt fails there too, and is ignored).
pub fn sync_dir(dir: &Path) {
    #[cfg(unix)]
    {
        let dir = if dir.as_os_str().is_empty() { Path::new(".") } else { dir };
        if let Ok(d) = std::fs::File::open(dir) {
            let _ = d.sync_all();
        }
    }
    #[cfg(not(unix))]
    let _ = dir;
}

/// fsync of a file that is already written (an upload streamed to disk).
pub fn sync_file(file: &Path) -> io::Result<()> {
    #[allow(clippy::disallowed_methods)] // opens an existing file only to fsync it
    OpenOptions::new().write(true).open(file)?.sync_all()
}

/// `appendFileSync` for audit.log: one write, no fsync (parity with Node). `mode` applies when the file is made.
pub fn append_line(file: &Path, line: &[u8], mode: u32) -> io::Result<()> {
    let mut o = OpenOptions::new();
    o.append(true).create(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut o, mode);
    #[cfg(not(unix))]
    let _ = mode;
    #[allow(clippy::disallowed_methods)] // the log is append-only; there is nothing to rename
    let mut f = o.open(file)?;
    f.write_all(line)
}

#[cfg(test)]
pub mod test_util {
    use std::path::PathBuf;

    /// A fresh empty directory under the system temp dir (the caller removes it).
    #[allow(clippy::disallowed_methods)] // test setup
    pub fn scratch(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("mg-api-{name}-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // tests set up and inspect files directly
mod tests {
    use super::*;
    use super::test_util::scratch;

    #[test]
    fn writes_content_and_leaves_no_tmp() {
        let d = scratch("durable");
        let f = d.join("db.json");
        write(&f, b"one", Some(0o600)).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"one");
        assert!(!tmp_name(&f).exists());
        write(&f, b"two", None).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"two");
        std::fs::remove_dir_all(d).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn mode_is_0600_even_for_a_loose_umask() {
        use std::os::unix::fs::PermissionsExt;
        let d = scratch("durable-mode");
        let f = d.join("secret");
        write(&f, b"x", Some(0o600)).unwrap();
        assert_eq!(std::fs::metadata(&f).unwrap().permissions().mode() & 0o777, 0o600);
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn a_leftover_tmp_is_replaced() {
        let d = scratch("durable-tmp");
        let f = d.join("state.json");
        std::fs::write(tmp_name(&f), b"half a write from a crash, longer than the new content").unwrap();
        write(&f, b"new", None).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"new");
        assert!(!tmp_name(&f).exists());
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn the_target_is_replaced_while_a_reader_holds_it_open() {
        let d = scratch("durable-open");
        let f = d.join("db.json");
        write(&f, b"old", None).unwrap();
        let mut held = std::fs::File::open(&f).unwrap();
        write(&f, b"new", None).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"new");
        let mut s = String::new();
        std::io::Read::read_to_string(&mut held, &mut s).unwrap();
        assert!(s == "old" || s == "new");
        drop(held);
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn append_and_sync_file() {
        let d = scratch("durable-append");
        let f = d.join("audit.log");
        append_line(&f, b"a\n", 0o600).unwrap();
        append_line(&f, b"b\n", 0o600).unwrap();
        assert_eq!(std::fs::read(&f).unwrap(), b"a\nb\n");
        sync_file(&f).unwrap();
        assert!(sync_file(&d.join("missing")).is_err());
        std::fs::remove_dir_all(d).unwrap();
    }
}
