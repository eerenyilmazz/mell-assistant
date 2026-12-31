//! The backend as a child process (ADR 0030): the shell starts it, reads its launch token from
//! stdout and stops it on exit. The token is kept in memory and never written anywhere.

use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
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

/// `KEY=value` lines of `~/.config/mell/mell.env`; comments, blanks and other keys are skipped.
/// Only `MELL_*` keys are taken, so the file cannot change PATH or library loading.
pub fn parse_env(text: &str) -> Vec<(String, String)> {
    text.lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .filter_map(|l| l.split_once('='))
        .map(|(k, v)| (k.trim().to_string(), v.trim().trim_matches('"').to_string()))
        .filter(|(k, _)| {
            k.starts_with("MELL_")
                && k.chars()
                    .all(|c| c.is_ascii_uppercase() || c == '_' || c.is_ascii_digit())
        })
        .collect()
}

/// What to start: explicit `MELL_BACKEND_ENTRY` and `MELL_NODE` (development), else the backend,
/// device server, UI and Node runtime shipped inside the package (P3-10).
pub struct Plan {
    pub node: PathBuf,
    pub entry: PathBuf,
    pub env: Vec<(String, String)>,
}

pub fn plan(resources: Option<&Path>, exe_dir: Option<&Path>) -> Option<Plan> {
    let set = |k: &str| std::env::var_os(k).is_some();
    let mut env = Vec::new();
    if let Some(home) = std::env::var_os("HOME") {
        let file = Path::new(&home).join(".config/mell/mell.env");
        if let Ok(text) = std::fs::read_to_string(file) {
            env.extend(parse_env(&text).into_iter().filter(|(k, _)| !set(k)));
        }
    }
    if let Ok(entry) = std::env::var("MELL_BACKEND_ENTRY") {
        let node = std::env::var("MELL_NODE").unwrap_or_else(|_| "node".into());
        return Some(Plan {
            node: node.into(),
            entry: entry.into(),
            env,
        });
    }
    let res = resources?;
    let entry = res.join("backend/dist/main.js");
    let node = exe_dir?.join("node");
    if !entry.is_file() || !node.is_file() {
        return None;
    }
    let ui = res.join("ui");
    if !set("MELL_UI_DIR") && ui.join("index.html").is_file() {
        env.push(("MELL_UI_DIR".into(), ui.display().to_string()));
    }
    let device = res.join("device-mcp/dist/main.js");
    if !set("MELL_DEVICE_MCP") && device.is_file() {
        env.push(("MELL_DEVICE_MCP".into(), device.display().to_string()));
    }
    Some(Plan { node, entry, env })
}

/// Starts the planned backend; without a plan a backend started elsewhere is used and the UI asks
/// for the token as in the browser.
pub fn start(plan: Option<Plan>) -> Option<(Child, mpsc::Receiver<String>)> {
    let plan = plan?;
    let mut child = match Command::new(&plan.node)
        .arg(&plan.entry)
        .envs(plan.env)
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

    #[test]
    fn env_file_gives_only_mell_keys() {
        let text = "# comment\nMELL_DATABASE_URL=postgres://x@127.0.0.1/x\n\nPATH=/evil\nLD_PRELOAD=/evil.so\nMELL_FS_ROOTS=\"/home/u/Projects\"\nmell_lower=x\n";
        assert_eq!(
            parse_env(text),
            vec![
                (
                    "MELL_DATABASE_URL".into(),
                    "postgres://x@127.0.0.1/x".into()
                ),
                ("MELL_FS_ROOTS".into(), "/home/u/Projects".into()),
            ]
        );
    }

    #[test]
    fn packaged_layout_is_found_and_partial_ones_are_not() {
        let dir = std::env::temp_dir().join(format!("mell-plan-{}", std::process::id()));
        let res = dir.join("res");
        std::fs::create_dir_all(res.join("backend/dist")).unwrap();
        std::fs::create_dir_all(res.join("ui")).unwrap();
        std::fs::write(res.join("backend/dist/main.js"), "").unwrap();
        std::fs::write(res.join("ui/index.html"), "").unwrap();
        assert!(
            plan(Some(&res), Some(&dir)).is_none(),
            "no Node runtime: nothing to start"
        );
        std::fs::write(dir.join("node"), "").unwrap();
        let p = plan(Some(&res), Some(&dir)).expect("packaged plan");
        assert_eq!(p.entry, res.join("backend/dist/main.js"));
        assert!(p.env.iter().any(|(k, _)| k == "MELL_UI_DIR"));
        std::fs::remove_dir_all(dir).unwrap();
    }
}
