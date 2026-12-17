//! `GET /api/push/public-key`: `{key}` from vapid.json, which Node reads once at boot.
use std::sync::Arc;

use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use serde_json::{Map, Value};

use super::{Local, json_response};
use crate::db_mirror::FILE_DEPTH;
use crate::jsjson;

fn load(l: &Local) -> Result<Arc<[u8]>, String> {
    let bytes = std::fs::read(l.data().join("vapid.json")).map_err(|e| format!("vapid.json: {e}"))?;
    let v = jsjson::parse(&bytes, FILE_DEPTH).map_err(|e| format!("vapid.json: {e:?}"))?;
    let key = v.get("publicKey").filter(|k| k.is_string()).ok_or("vapid.json: no publicKey string")?;
    Ok(jsjson::to_compact(&Value::Object(Map::from_iter([("key".to_owned(), key.clone())]))).into())
}

pub fn answer(l: &Local, headers: &HeaderMap) -> Option<Response> {
    let mut slot = l.push_key.lock().unwrap();
    if slot.is_none() {
        *slot = Some(load(l).inspect_err(|e| eprintln!("mg-api: {e}; proxying")).ok()?);
    }
    let body = slot.clone()?;
    drop(slot);
    json_response(StatusCode::OK, axum::body::Bytes::copy_from_slice(&body), headers)
}
