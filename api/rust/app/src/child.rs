//! The Node child: spawned on loopback with a random port, its boot line read, signals forwarded.
use std::process::{ExitStatus, Stdio};
use std::time::Duration;

use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, ChildStdout, Command};

use crate::env::Config;

const BOOT: &str = "gym-api on :";

/// `gym-api on :<port> (rest)` -> the child's port and the line with `port` put in its place.
pub fn rewrite_boot(line: &str, port: u16) -> Option<(u16, String)> {
    let rest = line.strip_prefix(BOOT)?;
    let n = rest.find(|c: char| !c.is_ascii_digit()).unwrap_or(rest.len());
    let child_port = rest[..n].parse().ok()?;
    Some((child_port, format!("{BOOT}{port}{}", &rest[n..])))
}

pub struct Booted {
    pub child: Child,
    pub port: u16,
    /// The child's boot line, still naming the child's port.
    pub line: String,
    pub rest: BufReader<ChildStdout>,
}

/// Starts `node server.js` and waits for its boot line (printed once the socket is bound).
/// Anything it prints before that goes straight to our stdout. Err: it exited first.
pub async fn spawn(cfg: &Config, secret: &str) -> Result<Booted, String> {
    let mut cmd = Command::new(&cfg.node);
    // Linux: if we are SIGKILLed (the api tests do), the kernel kills node too, so no orphan
    // keeps the port and the output pipe open.
    #[cfg(target_os = "linux")]
    // SAFETY: prctl is async-signal-safe and takes no pointers.
    unsafe {
        cmd.pre_exec(|| {
            libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL);
            Ok(())
        });
    }
    let mut child = cmd
        .arg(cfg.dir.join("server.js"))
        .env("PORT", "0")
        .env("LISTEN_HOST", "127.0.0.1")
        .env("MG_FRONT", secret)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("cannot start `{} server.js` in {}: {e}", cfg.node, cfg.dir.display()))?;
    #[cfg(windows)]
    bind_to_us(&child);
    let mut rest = BufReader::new(child.stdout.take().expect("piped stdout"));
    let mut buf = String::new();
    loop {
        buf.clear();
        if rest.read_line(&mut buf).await.map_err(|e| e.to_string())? == 0 {
            let status = child.wait().await.map_err(|e| e.to_string())?;
            return Err(format!("the node server exited before it was up ({status})"));
        }
        let line = buf.trim_end().to_string();
        if let Some((port, _)) = rewrite_boot(&line, 0) {
            return Ok(Booted { child, port, line, rest });
        }
        println!("{line}");
    }
}

/// Copies the child's remaining output to ours.
pub async fn pump(mut rest: BufReader<ChildStdout>) {
    let mut buf = String::new();
    loop {
        buf.clear();
        match rest.read_line(&mut buf).await {
            Ok(0) | Err(_) => return,
            Ok(_) => println!("{}", buf.trim_end()),
        }
    }
}

/// Windows: put the child in a job that dies with us, so killing mg-api (as the api tests do)
/// cannot leave an orphaned Node holding the port and the output pipe. Unix gets SIGTERM instead.
#[cfg(windows)]
pub fn bind_to_us(child: &Child) {
    use windows_sys::Win32::System::JobObjects::*;
    let Some(h) = child.raw_handle() else { return };
    // SAFETY: plain Win32 calls; the job handle is deliberately leaked so it closes when we exit.
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return;
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const _,
            std::mem::size_of_val(&info) as u32,
        );
        AssignProcessToJobObject(job, h as _);
    }
}

pub fn terminate(child: &mut Child) {
    #[cfg(unix)]
    if let Some(pid) = child.id() {
        // SAFETY: plain kill(2) on our own child's pid.
        unsafe { libc::kill(pid as i32, libc::SIGTERM) };
    }
    // Windows has no SIGTERM: the nearest thing is to end it.
    #[cfg(not(unix))]
    let _ = child.start_kill();
}

/// What we exit with when the child ended like this (128+n when a signal killed it).
pub fn exit_code(status: ExitStatus) -> u8 {
    #[cfg(unix)]
    {
        use std::os::unix::process::ExitStatusExt;
        if let Some(sig) = status.signal() {
            return (128 + sig) as u8;
        }
    }
    status.code().map_or(1, |c| c as u8)
}

/// Node's own shutdown grace is 5 s (shutdown.js); a stuck child is killed after this.
pub const GRACE: Duration = Duration::from_secs(10);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn boot_line_port_is_swapped() {
        let (p, l) = rewrite_boot("gym-api on :41234 (rpID=localhost, origin=http://localhost:3000)", 3000).unwrap();
        assert_eq!(p, 41234);
        assert_eq!(l, "gym-api on :3000 (rpID=localhost, origin=http://localhost:3000)");
        assert!(rewrite_boot("gym-api stopped", 1).is_none());
        assert!(rewrite_boot("gym-api on :x", 1).is_none());
    }
}
