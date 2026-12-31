//! In-app updates (ADR 0027, P3-10): check the signed manifest, install after the user approved
//! and the backend's preflight took a snapshot, keep the previous AppImage, and put it back when
//! the new version does not start.

use std::fs;
use std::path::{Path, PathBuf};

/// The updater's public key (minisign), committed with the key pair (releases.md). Empty until
/// the owner creates the key: updates are then off, and say so.
pub const PUBKEY: &str = include_str!("../updater.pub");

/// Where releases publish their manifest (GitHub Releases, outbound HTTPS only).
pub const ENDPOINT: &str =
    "https://github.com/eerenyilmazz/mell-assistant/releases/latest/download/latest.json";

pub fn configured() -> bool {
    !PUBKEY.trim().is_empty()
}

/// Left behind by an install so the next start can confirm or roll back.
#[derive(Debug, PartialEq, Eq)]
pub struct Marker {
    pub previous: PathBuf,
    pub version: String,
}

impl Marker {
    pub fn render(&self) -> String {
        format!(
            "previous={}\nversion={}\n",
            self.previous.display(),
            self.version
        )
    }

    pub fn parse(text: &str) -> Option<Marker> {
        let mut previous = None;
        let mut version = None;
        for line in text.lines() {
            match line.split_once('=') {
                Some(("previous", v)) if !v.is_empty() => previous = Some(PathBuf::from(v)),
                Some(("version", v)) if !v.is_empty() => version = Some(v.to_string()),
                _ => {}
            }
        }
        Some(Marker {
            previous: previous?,
            version: version?,
        })
    }
}

/// What the start after an update does.
#[derive(Debug, PartialEq, Eq)]
pub enum After {
    /// No update was pending.
    Nothing,
    /// The new version started its backend: drop the previous copy.
    Confirm,
    /// The backend did not come up: put the previous AppImage back and start it.
    RollBack(PathBuf),
}

pub fn decide(marker: Option<Marker>, backend_up: bool) -> After {
    match marker {
        None => After::Nothing,
        Some(_) if backend_up => After::Confirm,
        Some(m) => After::RollBack(m.previous),
    }
}

/// The previous AppImage sits next to the current one until the next successful update.
pub fn previous_path(appimage: &Path) -> PathBuf {
    let mut name = appimage
        .file_name()
        .map(|n| n.to_os_string())
        .unwrap_or_default();
    name.push(".previous");
    appimage.with_file_name(name)
}

pub fn marker_path() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))?;
    Some(base.join("mell").join("update.pending"))
}

pub fn read_marker() -> Option<Marker> {
    Marker::parse(&fs::read_to_string(marker_path()?).ok()?)
}

pub fn clear_marker() {
    if let Some(p) = marker_path() {
        let _ = fs::remove_file(p);
    }
}

/// Before installing: copy the running AppImage aside and leave the marker.
pub fn prepare(appimage: &Path, version: &str) -> std::io::Result<()> {
    let previous = previous_path(appimage);
    fs::copy(appimage, &previous)?;
    let marker = marker_path().ok_or_else(|| std::io::Error::other("no config directory"))?;
    if let Some(dir) = marker.parent() {
        fs::create_dir_all(dir)?;
    }
    fs::write(
        marker,
        Marker {
            previous,
            version: version.to_string(),
        }
        .render(),
    )
}

/// The rollback itself: the previous AppImage replaces the failed one. The caller clears the
/// marker afterwards.
pub fn roll_back(previous: &Path, appimage: &Path) -> std::io::Result<()> {
    fs::copy(previous, appimage).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn marker_round_trips_and_rejects_partial_text() {
        let m = Marker {
            previous: PathBuf::from("/opt/Mell.AppImage.previous"),
            version: "0.2.0".into(),
        };
        assert_eq!(Marker::parse(&m.render()), Some(m));
        assert_eq!(Marker::parse("version=0.2.0\n"), None);
        assert_eq!(Marker::parse("previous=\nversion=0.2.0\n"), None);
    }

    #[test]
    fn a_failed_start_rolls_back_and_a_good_one_confirms() {
        let m = || {
            Some(Marker {
                previous: PathBuf::from("/a.previous"),
                version: "0.2.0".into(),
            })
        };
        assert_eq!(decide(None, false), After::Nothing);
        assert_eq!(decide(m(), true), After::Confirm);
        assert_eq!(
            decide(m(), false),
            After::RollBack(PathBuf::from("/a.previous"))
        );
    }

    #[test]
    fn previous_copy_sits_next_to_the_appimage() {
        assert_eq!(
            previous_path(Path::new("/home/u/Apps/Mell.AppImage")),
            PathBuf::from("/home/u/Apps/Mell.AppImage.previous")
        );
    }

    #[test]
    fn rollback_puts_the_previous_file_back() {
        let dir = std::env::temp_dir().join(format!("mell-update-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let app = dir.join("Mell.AppImage");
        fs::write(&app, b"old").unwrap();
        let previous = previous_path(&app);
        fs::copy(&app, &previous).unwrap();
        fs::write(&app, b"new, broken").unwrap();
        roll_back(&previous, &app).unwrap();
        assert_eq!(fs::read(&app).unwrap(), b"old");
        let _ = fs::remove_dir_all(dir);
    }
}
