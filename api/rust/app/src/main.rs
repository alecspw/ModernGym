mod child;
mod env;
mod proxy;
mod units;

use std::net::SocketAddr;
use std::process::ExitCode;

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

async fn run() -> Result<u8, String> {
    let cfg = env::Config::from_env()?;
    let secret = env::secret();
    let mut booted = child::spawn(&cfg, &secret).await?;
    let listener = bind(cfg.port).map_err(|e| format!("cannot listen on port {}: {e}", cfg.port))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let line = child::rewrite_boot(&booted.line, port).map(|(_, l)| l).unwrap_or(booted.line.clone());
    let app = units::router().with_state(proxy::Front::new(booted.port, &secret));
    tokio::spawn(async move {
        let _ = axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>()).await;
    });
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
