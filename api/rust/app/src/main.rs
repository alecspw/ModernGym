#![deny(clippy::await_holding_lock)]

// Core mode (`--core`, HANDOFF-rust-plan.md 12): the skeleton. Its modules are stubs or unused until
// the work packages that own them land, so dead code is expected until then.
#[allow(dead_code)]
mod admin_socket;
#[allow(dead_code)]
mod audit;
#[allow(dead_code)]
mod body;
#[allow(dead_code)]
mod boot_files;
#[allow(dead_code)]
mod cbor;
#[allow(dead_code)]
mod challenges;
mod child;
#[allow(dead_code)]
mod coach_link;
#[allow(dead_code)]
mod commit;
#[allow(dead_code)]
mod core;
#[allow(dead_code)]
mod core_session;
mod cors;
mod csrf;
#[allow(dead_code)]
mod db;
mod db_mirror;
#[allow(dead_code)]
mod device_link;
#[allow(dead_code)]
mod durable;
mod env;
#[allow(dead_code)]
mod ics;
#[allow(dead_code)]
mod media;
#[allow(dead_code)]
mod media_marks;
#[allow(dead_code)]
mod net_guard;
#[allow(dead_code)]
mod oauth;
#[allow(dead_code)]
mod pairing;
#[allow(dead_code)]
mod password;
#[allow(dead_code)]
mod password_letters;
#[allow(dead_code)]
mod permissions;
mod proxy;
#[allow(dead_code)]
mod push;
mod rate_limit;
mod routes;
mod session;
#[allow(dead_code)]
mod session_mint;
#[allow(dead_code)]
mod state;
mod state_read;
#[allow(dead_code)]
mod ticks;
#[allow(dead_code)]
mod tokens;
#[allow(dead_code)]
mod watch_relay;
#[allow(dead_code)]
mod webauthn;

use std::net::SocketAddr;
use std::process::ExitCode;
use std::time::Duration;

use axum::Router;
use axum::extract::ConnectInfo;
use axum::Extension;
use hyper::server::conn::http1;
use hyper_util::rt::{TokioIo, TokioTimer};
use hyper_util::service::TowerToHyperService;

use socket2::{Domain, Socket, Type};
use tokio::net::TcpListener;

/// Listens like Node's `server.listen(PORT)`: dual-stack `::`, else IPv4 only.
fn bind(port: u16) -> std::io::Result<TcpListener> {
    let try_bind = |addr: SocketAddr, v6: bool| -> std::io::Result<std::net::TcpListener> {
        let s = Socket::new(if v6 { Domain::IPV6 } else { Domain::IPV4 }, Type::STREAM, None)?;
        if v6 {
            s.set_only_v6(false)?;
        }
        #[cfg(unix)]
        s.set_reuse_address(true)?;
        s.set_nonblocking(true)?;
        s.bind(&addr.into())?;
        s.listen(1024)?;
        Ok(s.into())
    };
    let l = try_bind(([0u16; 8], port).into(), true).or_else(|_| try_bind(([0, 0, 0, 0], port).into(), false))?;
    TcpListener::from_std(l)
}


async fn signal() {
    #[cfg(unix)]
    {
        let mut term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).expect("SIGTERM handler");
        tokio::select! { _ = tokio::signal::ctrl_c() => {}, _ = term.recv() => {} }
    }
    #[cfg(not(unix))]
    let _ = tokio::signal::ctrl_c().await;
}

/// Core mode: no Node child; the server answers by itself. A route not ported yet is a 501, never proxied.
async fn run_core(cfg: env::Config) -> Result<u8, String> {
    // Install the SIGTERM handler before anything else: tokio keeps it for the life of the process, so
    // a stop that arrives right after the "gym-api on" line is a graceful stop and not the default kill.
    #[cfg(unix)]
    let _term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).map_err(|e| format!("SIGTERM handler: {e}"))?;
    let rp_id = std::env::var("RP_ID").ok().filter(|v| !v.is_empty()).unwrap_or_else(|| "localhost".into());
    let origin = std::env::var("ORIGIN").ok().filter(|v| !v.is_empty()).unwrap_or_else(|| "http://localhost:8080".into());
    let listener = match std::env::var("LISTEN_HOST").ok().filter(|v| !v.is_empty()) {
        // as `server.listen(PORT, LISTEN_HOST)`
        Some(host) => {
            let addr = tokio::net::lookup_host((host.as_str(), cfg.port))
                .await
                .map_err(|e| format!("cannot resolve LISTEN_HOST {host}: {e}"))?
                .next()
                .ok_or_else(|| format!("cannot resolve LISTEN_HOST {host}"))?;
            TcpListener::bind(addr).await
        }
        None => bind(cfg.port),
    }
    .map_err(|e| format!("cannot listen on port {}: {e}", cfg.port))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    if !cfg.test_commit_delay.is_zero() {
        eprintln!("mg-api: MG_TEST_COMMIT_DELAY_MS={}: every state write waits that long (a test setting)", cfg.test_commit_delay.as_millis());
    }
    // boot files first (secret, vapid.json), then the db (load, migration, boot save), then the audit log
    let files = boot_files::init(&cfg.data)?;
    let sh = core::Shared::booted(cfg, files);
    db::boot(&sh).await?;
    audit::boot(&sh);
    if sh.cfg.password_login {
        // server.js `if (PASSWORD_LOGIN) warmUp()`: the first sign-in with an unknown name must not pay for the dummy hash
        tokio::spawn(password::warm_up());
    }
    let (stop_tx, stop_rx) = tokio::sync::watch::channel(false);
    let (done_tx, mut done_rx) = tokio::sync::mpsc::channel::<()>(1);
    tokio::spawn(serve_core(listener, sh, stop_rx, done_tx));
    println!("gym-api on :{port} (rpID={rp_id}, origin={origin})");
    signal().await;
    // shutdown.js: stop taking connections, let the requests in flight finish, close idle keep-alive
    // sockets at once; what is still open after the grace period, or at a second signal, is cut.
    println!("gym-api: stopping, finishing the requests in flight");
    let _ = stop_tx.send(true);
    tokio::select! {
        _ = done_rx.recv() => {}
        () = tokio::time::sleep(CORE_GRACE) => {}
        () = signal() => {}
    }
    println!("gym-api stopped");
    Ok(0)
}

/// shutdown.js `graceMs`.
const CORE_GRACE: Duration = Duration::from_secs(5);

async fn run() -> Result<u8, String> {
    let cfg = env::Config::from_env()?;
    if cfg.core {
        return run_core(cfg).await;
    }
    // As in run_core: the handler goes in before the "gym-api on" line, or a stop right after it is the default kill.
    #[cfg(unix)]
    let _term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).map_err(|e| format!("SIGTERM handler: {e}"))?;
    let secret = env::secret();
    let mut booted = child::spawn(&cfg, &secret).await?;
    let listener = bind(cfg.port).map_err(|e| format!("cannot listen on port {}: {e}", cfg.port))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let line = child::rewrite_boot(&booted.line, port).map(|(_, l)| l).unwrap_or(booted.line.clone());
    let local = routes::Local::new(&cfg.data, cfg.secure, &cfg.origin);
    let app = routes::router().with_state(proxy::Front::new(booted.port, &secret, local));
    tokio::spawn(serve(listener, app));
    println!("{line}");
    tokio::spawn(child::pump(booted.rest));
    let status = tokio::select! {
        s = booted.child.wait() => s.map_err(|e| e.to_string())?,
        () = signal() => {
            child::terminate(&mut booted.child);
            loop {
                tokio::select! {
                    s = booted.child.wait() => break s.map_err(|e| e.to_string())?,
                    // a second signal is passed on too: Node cuts the grace short on it
                    () = signal() => child::terminate(&mut booted.child),
                    () = tokio::time::sleep(child::GRACE) => {
                        let _ = booted.child.kill().await;
                    }
                }
            }
        }
    };
    Ok(child::exit_code(status))
}

fn main() -> ExitCode {
    // 32 MiB: deep JSON (plan 9a) recurses; the default 2 MiB worker stack is too small.
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .thread_stack_size(32 << 20)
        .build()
        .expect("tokio runtime");
    match rt.block_on(run()) {
        Ok(code) => ExitCode::from(code),
        Err(e) => {
            eprintln!("mg-api: {e}");
            ExitCode::from(1)
        }
    }
}

/// Node's `server.headersTimeout`: a client that has not finished its request head in this long is cut.
const HEADER_TIMEOUT: Duration = Duration::from_secs(60);

fn header_timeout() -> Duration {
    // MG_HEADER_TIMEOUT_MS: the tests shorten it, as they do BODY_TIMEOUT_MS on the Node side
    std::env::var("MG_HEADER_TIMEOUT_MS").ok().and_then(|v| v.parse().ok()).map_or(HEADER_TIMEOUT, Duration::from_millis)
}

/// An accept loop of our own (not `axum::serve`) for the one knob it lacks: hyper's header read timeout.
async fn serve(listener: TcpListener, app: Router) {
    let timeout = header_timeout();
    loop {
        let Ok((stream, peer)) = listener.accept().await else {
            // EMFILE and friends: back off instead of spinning
            tokio::time::sleep(Duration::from_millis(50)).await;
            continue;
        };
        let _ = stream.set_nodelay(true); // as Node's http server does
        let app = app.clone().layer(Extension(ConnectInfo(peer)));
        tokio::spawn(async move {
            let _ = http1::Builder::new()
                .timer(TokioTimer::new())
                .header_read_timeout(timeout)
                .serve_connection(TokioIo::new(stream), TowerToHyperService::new(app))
                .with_upgrades()
                .await;
        });
    }
}

/// The same accept loop for core mode: one hyper service of our own, so a `Cut` drops the connection
/// the way Node's `socket.destroy()` does.
/// Every connection holds a clone of `done`; it closes once the accept loop and all of them are gone.
async fn serve_core(listener: TcpListener, sh: std::sync::Arc<core::Shared>, mut stop: tokio::sync::watch::Receiver<bool>, done: tokio::sync::mpsc::Sender<()>) {
    let timeout = header_timeout();
    loop {
        let accepted = tokio::select! {
            a = listener.accept() => a,
            _ = stop.changed() => return, // the listener is dropped: no new connections
        };
        let Ok((stream, peer)) = accepted else {
            tokio::time::sleep(Duration::from_millis(50)).await;
            continue;
        };
        let _ = stream.set_nodelay(true);
        let (sh, mut stop, done) = (sh.clone(), stop.clone(), done.clone());
        tokio::spawn(async move {
            let svc = hyper::service::service_fn(move |req| routes::core_dispatch(sh.clone(), peer, req));
            let conn = http1::Builder::new().timer(TokioTimer::new()).header_read_timeout(timeout).serve_connection(TokioIo::new(stream), svc);
            tokio::pin!(conn);
            tokio::select! {
                _ = conn.as_mut() => {}
                _ = stop.changed() => {
                    // idle keep-alive closes now, a request in flight finishes first
                    conn.as_mut().graceful_shutdown();
                    let _ = conn.await;
                }
            }
            drop(done);
        });
    }
}
