//! `GET /api/health`: 200 `{ok, users, writable}`, or 503 `{ok:false, writable:false}` when the data
//! directory cannot be written. The probe is cached for five seconds, so the route is no disk write on demand.
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use axum::response::Response;
use serde_json::{Map, Value};

use super::{Ctx, Route};
use crate::body::{self, HttpError};
use crate::core::lock;

const DATA_PROBE: Duration = Duration::from_millis(5000);

/// server.js `dataProbe`: when it was taken and what it found.
static PROBE: Mutex<Option<(Instant, bool)>> = Mutex::new(None);

/// server.js `dataWritable()`: writes and removes `.health-<pid>`.
fn writable(data: &Path) -> bool {
    let mut p = lock(&PROBE);
    if let Some((at, ok)) = *p
        && at.elapsed() < DATA_PROBE
    {
        return ok;
    }
    let probe = data.join(format!(".health-{}", std::process::id()));
    #[allow(clippy::disallowed_methods)] // an empty probe file that is removed at once: nothing to make durable
    let made = std::fs::write(&probe, b"");
    let ok = match made {
        Ok(()) => true,
        Err(e) => {
            eprintln!("health: cannot write to {}: {e}", data.display());
            false
        }
    };
    let _ = std::fs::remove_file(&probe);
    *p = Some((Instant::now(), ok));
    ok
}

fn obj(pairs: Vec<(&str, Value)>) -> Value {
    Value::Object(Map::from_iter(pairs.into_iter().map(|(k, v)| (k.to_owned(), v))))
}

async fn health(ctx: Ctx) -> Result<Response, HttpError> {
    let data = ctx.sh.cfg.data.clone();
    let ok = tokio::task::spawn_blocking(move || writable(&data)).await.expect("the health probe panicked");
    if !ok {
        return Ok(body::json(503, &obj(vec![("ok", false.into()), ("writable", false.into())])));
    }
    let users = ctx.sh.with_core(|c| crate::db::users(&c.db).len());
    Ok(body::json(200, &obj(vec![("ok", true.into()), ("users", users.into()), ("writable", true.into())])))
}

pub fn routes() -> &'static [Route] {
    &[Route { key: "GET /api/health", handler: |ctx| Box::pin(health(ctx)) }]
}
