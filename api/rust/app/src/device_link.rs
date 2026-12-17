//! Stub (C1): D1 fills this module.

/// The in-memory state this module keeps in `Core`; its work package fills it.
#[derive(Default)]
pub struct Mem {}

/// device-link.js `dropDeviceLinks(db, userId)`: every unused link of a profile, for the moments its
/// sessions end. True when anything went. D1 keeps the rest of the module's functions here.
pub fn drop_device_links(db: &mut serde_json::Value, user_id: &str) -> bool {
    let Some(links) = db.get_mut("deviceLinks").and_then(serde_json::Value::as_array_mut) else { return false };
    let before = links.len();
    links.retain(|l| l.get("userId").and_then(serde_json::Value::as_str) != Some(user_id));
    links.len() != before
}
