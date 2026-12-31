//! The backend as a child process (ADR 0030): the shell starts it, reads its launch token from
//! stdout and stops it on exit. The token is kept in memory and never written anywhere.

use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

pub const URL: &str = "http://127.0.0.1:3000/";

/// The backend prints `Launch token (valid 5 minutes, single use): <base64url>`.
pub fn parse_token(line: &str) -> Option<String> {
    let rest = line.strip_prefix("Launch token (")?;
    let token = rest.split_once("): ")?.1.trim();
    let ok = token.len() >= 32
        && token.len() <= 128
        && token
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    ok.then(|| token.to_string())
}

/// Starts `node <entry>` when `MELL_BACKEND_ENTRY` is set; otherwise a backend started elsewhere
/// is used and the UI asks for the token as in the browser.
pub fn start() -> Option<(Child, mpsc::Receiver<String>)> {
    let entry = std::env::var("MELL_BACKEND_ENTRY").ok()?;
    let node = std::env::var("MELL_NODE").unwrap_or_else(|_| "node".into());
    let mut child = match Command::new(node)
        .arg(entry)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
    {
        Ok(c) => c,
        Err(e) => {
            eprintln!("mell: the backend did not start: {e}");
            return None;
        }
    };
    let stdout = child.stdout.take()?;
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            match parse_token(&line) {
                Some(token) => {
                    let _ = tx.send(token);
                    eprintln!("mell: backend ready");
                }
                None => println!("{line}"),
            }
        }
    });
    Some((child, rx))
}

/// Waits for the token; gives up after `limit`, or as soon as the backend exits, so the window
/// still opens with the sign-in form.
pub fn wait(rx: &mpsc::Receiver<String>, child: &mut Child, limit: Duration) -> Option<String> {
    let deadline = std::time::Instant::now() + limit;
    while std::time::Instant::now() < deadline {
        match rx.recv_timeout(Duration::from_millis(250)) {
            Ok(token) => return Some(token),
            Err(mpsc::RecvTimeoutError::Disconnected) => return None,
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
        if let Ok(Some(status)) = child.try_wait() {
            eprintln!("mell: the backend stopped ({status}); see the messages above");
            return None;
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_only_a_well_formed_token_line() {
        let t = "A".repeat(43);
        let line = format!("Launch token (valid 5 minutes, single use): {t}");
        assert_eq!(parse_token(&line), Some(t.clone()));
        assert_eq!(parse_token(&format!("{line}\r")), Some(t.clone()));
        assert_eq!(parse_token("backend listening"), None);
        assert_eq!(parse_token("Launch token (x): short"), None);
        assert_eq!(
            parse_token(&format!("Launch token (x): {t};rm -rf /")),
            None
        );
        assert_eq!(parse_token(&format!("log: Launch token (x): {t}")), None);
    }
}
