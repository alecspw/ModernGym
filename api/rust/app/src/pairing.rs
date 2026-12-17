//! Stub (C1): D1 fills this module.

/// The in-memory state this module keeps in `Core`; its work package fills it.
#[derive(Default)]
pub struct Mem {}

/// server.js `for (const [k, v] of pairings) if (v.uid === user.id) pairings.delete(k)`: a new password, a
/// reset and an account's end all drop the profile's pending pairing codes.
/// TODO(D1): fill this when `Mem` holds the codes; A2's `set_password` already calls it.
pub fn drop_for_user(_mem: &mut Mem, _uid: &str) {}
