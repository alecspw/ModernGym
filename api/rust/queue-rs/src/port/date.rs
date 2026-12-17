//! The `Date` and `Intl` calls of queue.js and nudge.js, as calendar arithmetic.
//!
//! Every call in the JS adds a fixed noon (or midnight) to a date text, so only the date part of V8's
//! ISO parser matters: `YYYY`, `YYYY-MM`, `YYYY-MM-DD` or a signed six-digit year, month 1 to 12, day 1 to
//! 31 whatever the month (`2026-02-30` is 2 March, as in V8). Anything else is an Invalid Date (NaN):
//! with `T12:00:00` after it V8's older fallback parser takes none of the shapes this module can meet.
//! shortcut: legacy `Date` formats are Invalid; upgrade only if a caller ever passes one on purpose.
use super::jsv::{P, jstr};
use jiff::tz::TimeZone;

const MS_DAY: i64 = 86_400_000;
/// The span of a JS time value, in ms either side of the epoch.
const MAX_MS: i64 = 8_640_000_000_000_000;

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}
fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}
fn two(b: &[u8]) -> Option<i64> {
    (b.len() == 2 && b.iter().all(u8::is_ascii_digit)).then(|| i64::from(b[0] - b'0') * 10 + i64::from(b[1] - b'0'))
}
/// The days since the epoch of the date `s` names, as V8's ISO parser reads it.
fn parse_days(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    let (y, rest) = match b.first()? {
        b'+' | b'-' => {
            let digits = b.get(1..7)?;
            if !digits.iter().all(u8::is_ascii_digit) {
                return None;
            }
            let y: i64 = s[1..7].parse().ok()?;
            if b[0] == b'-' && y == 0 {
                return None;
            }
            (if b[0] == b'-' { -y } else { y }, &b[7..])
        }
        _ => {
            if b.len() < 4 || !b[..4].iter().all(u8::is_ascii_digit) {
                return None;
            }
            (s[..4].parse().ok()?, &b[4..])
        }
    };
    let (m, d) = match rest {
        [] => (1, 1),
        [b'-', m1, m2] => (two(&[*m1, *m2])?, 1),
        [b'-', m1, m2, b'-', d1, d2] => (two(&[*m1, *m2])?, two(&[*d1, *d2])?),
        _ => return None,
    };
    ((1..=12).contains(&m) && (1..=31).contains(&d)).then(|| days_from_civil(y, m, 1) + d - 1)
}
/// `Date.parse(iso + 'T<hour>:00:00Z')` as ms, `None` for NaN.
pub fn parse_at(iso: &str, hour: i64) -> Option<i64> {
    let ms = parse_days(iso)? * MS_DAY + hour * 3_600_000;
    (-MAX_MS..=MAX_MS).contains(&ms).then_some(ms)
}
/// `new Date(ms).toISOString().slice(0, 10)`: the first ten characters, which for a year outside 0 to
/// 9999 are a sign, six digits, a dash and the month.
fn iso10(ms: i64) -> String {
    let (y, m, d) = civil_from_days(ms.div_euclid(MS_DAY));
    if (0..=9999).contains(&y) { format!("{y:04}-{m:02}-{d:02}") } else { format!("{}{:06}-{m:02}", if y < 0 { '-' } else { '+' }, y.abs()) }
}
/// `dayBefore` of nudge.js: the day before, at UTC noon. Invalid Date throws on `toISOString`.
pub fn day_before(iso: &str) -> Result<String, String> {
    let ms = parse_at(iso, 12).ok_or("RangeError: Invalid time value")? - MS_DAY;
    if ms < -MAX_MS {
        return Err("RangeError: Invalid time value".into());
    }
    Ok(iso10(ms))
}
/// `d.getDay()` of `new Date(iso + 'T12:00:00')`, `None` for NaN.
pub fn weekday(iso: &str) -> Option<i64> {
    parse_days(iso).filter(|_| parse_at(iso, 12).is_some()).map(|d| (d + 4).rem_euclid(7))
}
/// `weekStartOn(iso, ws)` of queue.js: the first day of the week, written the way `getFullYear()`,
/// `getMonth()` and `getDate()` are strung together (no padding of the year, `NaN` for an invalid date).
pub fn week_start_on(iso: &str, ws: i64) -> String {
    let Some(days) = parse_days(iso).filter(|_| parse_at(iso, 12).is_some()) else { return "NaN-NaN-NaN".into() };
    let wd = (days + 4).rem_euclid(7);
    let from = days - (wd - ws + 7).rem_euclid(7);
    // setDate leaves the time value out of range as NaN, which only the extremes of the year range can reach.
    if from * MS_DAY + 12 * 3_600_000 < -MAX_MS {
        return "NaN-NaN-NaN".into();
    }
    let (y, m, d) = civil_from_days(from);
    format!("{y}-{m:02}-{d:02}")
}
/// `Math.floor(Date.parse(iso + 'T00:00:00Z') / 86400000)`, NaN when invalid.
pub fn epoch_day(iso: &str) -> f64 {
    parse_at(iso, 0).map_or(f64::NAN, |ms| ms.div_euclid(MS_DAY) as f64)
}

/// An `Intl` time zone: an IANA name (any case), `UTC`/`GMT`, or a fixed offset (`+01:00`, `-0530`, `+01`).
fn zone(name: &str) -> Option<TimeZone> {
    if let Ok(z) = TimeZone::get(name) {
        return Some(z);
    }
    // An offset zone: +HH, +HHMM or +HH:MM (hours to 23, minutes to 59).
    let b = name.as_bytes();
    let sign = match b.first()? {
        b'+' => 1,
        b'-' => -1,
        _ => return None,
    };
    let (h, m) = match &b[1..] {
        [h1, h2] => (two(&[*h1, *h2])?, 0),
        [h1, h2, m1, m2] | [h1, h2, b':', m1, m2] => (two(&[*h1, *h2])?, two(&[*m1, *m2])?),
        _ => return None,
    };
    if h > 23 || m > 59 {
        return None;
    }
    jiff::tz::Offset::from_seconds(sign * (h * 3600 + m * 60) as i32).ok().map(TimeZone::fixed)
}

/// `dayIn(ms, tz)` of queue.js: the calendar date of an instant where the user is, UTC when the zone
/// is unset or Intl does not know it. An instant outside the `Date` range throws, in the fallback too.
pub fn day_in(ms: f64, tz: P) -> Result<String, String> {
    if ms.is_nan() || ms.abs() > MAX_MS as f64 {
        return Err("RangeError: Invalid time value".into());
    }
    let ms = ms.trunc() as i64;
    let name = if super::jsv::truthy(tz) { jstr(tz) } else { "UTC".into() };
    let Some(zone) = zone(&name) else { return Ok(iso10(ms)) };
    // jiff stops at year 9999: past it the zone's offset at its last day is used (exact for a fixed
    // offset, which is all a far-future time zone is here; Intl would apply the zone's future rules).
    // shortcut: a named zone with DST, in the years after 9999, can be an hour off; upgrade never (no caller).
    let at = jiff::Timestamp::from_millisecond(ms.clamp(-250_000_000_000_000, 250_000_000_000_000)).map_err(|e| e.to_string())?;
    let (y, m, d) = civil_from_days((ms + i64::from(zone.to_offset(at).seconds()) * 1000).div_euclid(MS_DAY));
    Ok(format!("{y}-{m:02}-{d:02}"))
}
