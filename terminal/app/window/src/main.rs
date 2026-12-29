// The window: one webview on the window server's page.
// - Started by hearth (`hearth` in a terminal, "Open another folder…"): the page's address comes in HEARTH_CODE_WINDOW_URL
//   (or --url), and closing the window ends the program, which ends that hearth (server.mjs runWindow).
// - Clicked in Finder, the Dock, Spotlight or Applications, or a folder dropped on its icon (29 Dec 2026, the owner: "the
//   terminal shows when I click it and I don't want that"): host mode. It starts `~/.local/bin/coding window` itself with
//   HEARTH_CODE_WINDOW_HOST=1, shows what that says while it updates and builds (stub/index.html), and moves to the page when
//   the address line comes (hearth-window-url). Closing the window closes that hearth's stdin: it saves, then ends. If hearth
//   is not installed or ends before it is open, the window says why, with Try again. No Terminal opens.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::{AppHandle, DragDropEvent, Manager, RunEvent, TitleBarStyle, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

// A path as a JavaScript string, in double quotes (a name can hold any letter, a quote or a backslash).
fn js_string(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 || c == '\u{2028}' || c == '\u{2029}' => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

// What a terminal colour code leaves out of a line the launcher prints (\x1b[2m…\x1b[0m).
fn plain(line: &str) -> String {
    let mut out = String::new();
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            if chars.peek() == Some(&'[') {
                chars.next();
                while let Some(&n) = chars.peek() {
                    chars.next();
                    if n.is_ascii_alphabetic() { break; }
                }
            }
        } else if c != '\r' {
            out.push(c);
        }
    }
    out.trim().to_string()
}

// One hearth this program started for one of its windows: its stdin is held until the window goes (dropping it ends hearth).
struct Hosted {
    _stdin: Option<ChildStdin>,
    run: usize,
}

#[derive(Default)]
struct Hosts {
    by_window: Mutex<HashMap<String, Hosted>>,
    folders: Mutex<HashMap<String, Option<String>>>,
    every: Mutex<Vec<Arc<Mutex<Child>>>>,
    runs: AtomicUsize,
    windows: AtomicUsize,
    first_started: AtomicBool,
    quitting: AtomicBool,
}

fn home() -> PathBuf { PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| "/".into())) }
// The hearth command; HEARTH_CODE_COMMAND names another (a check of a build not on GitHub yet: `open --env`).
fn coding() -> PathBuf {
    std::env::var("HEARTH_CODE_COMMAND").ok().filter(|c| !c.is_empty()).map(PathBuf::from).unwrap_or_else(|| home().join(".local/bin/coding"))
}
fn runnable(p: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(p).map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0).unwrap_or(false)
}

fn new_window(app: &AppHandle, label: &str, target: WebviewUrl, title: &str) -> tauri::Result<WebviewWindow> {
    // The page draws its own title bar (design 2); the Mac's lights sit over its left end.
    WebviewWindowBuilder::new(app, label, target)
        .title(title)
        .inner_size(1340.0, 860.0)
        .min_inner_size(900.0, 560.0)
        .title_bar_style(TitleBarStyle::Overlay)
        .hidden_title(true)
        .build()
}

fn say(app: &AppHandle, label: &str, js: String) {
    if let Some(w) = app.get_webview_window(label) { let _ = w.eval(js); }
}
fn step(app: &AppHandle, label: &str, text: &str) {
    say(app, label, format!("window.hearthStep && window.hearthStep({})", js_string(text)));
}
// The page may still be loading when hearth fails at once: said again a moment later.
fn failed(app: &AppHandle, label: &str, title: &str, detail: &str) {
    let js = format!("window.hearthFailed && window.hearthFailed({}, {})", js_string(title), js_string(detail));
    say(app, label, js.clone());
    let (app, label) = (app.clone(), label.to_string());
    std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(900)); say(&app, &label, js); });
}

// Starts hearth for the window `label` (on `folder`, else the one last worked in) and follows it.
fn start_host(app: &AppHandle, label: &str, folder: Option<String>) {
    let hosts = app.state::<Hosts>();
    hosts.folders.lock().unwrap().insert(label.to_string(), folder.clone());
    let bin = coding();
    if !runnable(&bin) {
        failed(app, label, "hearth isn't installed on this Mac yet",
            "Install it once from its GitHub page (the installer in README.md), then open hearth code again.");
        return;
    }
    let run = hosts.runs.fetch_add(1, Ordering::SeqCst) + 1;
    // A login shell: an app opened in Finder has a short PATH, and the launcher's git and bun live on the user's own.
    let mut cmd = Command::new("/bin/zsh");
    cmd.arg("-lc").arg("exec \"$0\" window \"$@\"").arg(&bin);
    if let Some(f) = &folder { cmd.arg("--folder").arg(f); }
    let desktop = home().join("Desktop");
    cmd.current_dir(folder.as_ref().map(PathBuf::from).filter(|p| p.is_dir()).unwrap_or(if desktop.is_dir() { desktop } else { home() }))
        .env("HEARTH_CODE_WINDOW_HOST", "1")
        .env_remove("HEARTH_CODE_WINDOW_URL")
        .env_remove("AGENTIC_WINDOW_URL")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => { failed(app, label, "hearth could not start", &e.to_string()); return; }
    };
    let stdin = child.stdin.take();
    let out = child.stdout.take();
    let err = child.stderr.take();
    let child = Arc::new(Mutex::new(child));
    hosts.every.lock().unwrap().push(child.clone());
    hosts.by_window.lock().unwrap().insert(label.to_string(), Hosted { _stdin: stdin, run });
    let opened = Arc::new(AtomicBool::new(false));
    let tail = Arc::new(Mutex::new(Vec::<String>::new()));
    // Every line is read to the end, shown or not: a pipe left unread would stop the program writing to it.
    let follow = |pipe: Box<dyn Read + Send>| {
        let (app, label, opened, tail) = (app.clone(), label.to_string(), opened.clone(), tail.clone());
        std::thread::spawn(move || {
            for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                let line = plain(&line);
                if let Some(url) = line.strip_prefix("hearth-window-url ") {
                    if let (Ok(u), Some(w)) = (url.trim().parse::<tauri::Url>(), app.get_webview_window(&label)) {
                        if w.navigate(u).is_ok() { opened.store(true, Ordering::SeqCst); }
                    }
                } else if let Some(title) = line.strip_prefix("hearth-window-title ") {
                    if let Some(w) = app.get_webview_window(&label) { let _ = w.set_title(title); }
                } else if !line.is_empty() && !opened.load(Ordering::SeqCst) {
                    step(&app, &label, &line);
                    let mut t = tail.lock().unwrap();
                    t.push(line);
                    if t.len() > 8 { t.remove(0); }
                }
            }
        });
    };
    if let Some(o) = out { follow(Box::new(o)); }
    if let Some(e) = err { follow(Box::new(e)); }
    // Its end: the app ending closes its window (as before); ending before it was open says why.
    let (app, label) = (app.clone(), label.to_string());
    std::thread::spawn(move || {
        let code = loop {
            if let Ok(Some(s)) = child.lock().unwrap().try_wait() { break s.code(); }
            std::thread::sleep(Duration::from_millis(250));
        };
        let hosts = app.state::<Hosts>();
        let mine = hosts.by_window.lock().unwrap().get(&label).map(|h| h.run == run).unwrap_or(false);
        if !mine || hosts.quitting.load(Ordering::SeqCst) { return; }
        hosts.by_window.lock().unwrap().remove(&label);
        if opened.load(Ordering::SeqCst) {
            if let Some(w) = app.get_webview_window(&label) { let _ = w.close(); }
        } else {
            std::thread::sleep(Duration::from_millis(150)); // the last lines it printed
            let said = tail.lock().unwrap().join("\n");
            let why = if said.is_empty() { format!("It ended (code {}) before its window opened.", code.map(|c| c.to_string()).unwrap_or_else(|| "none".into())) } else { said };
            failed(&app, &label, "hearth code did not open", &why);
        }
    });
}

// The window's Try again (stub/index.html): its hearth started once more, on the same folder.
#[tauri::command]
fn retry(window: WebviewWindow) {
    let app = window.app_handle().clone();
    let label = window.label().to_string();
    if app.state::<Hosts>().by_window.lock().unwrap().contains_key(&label) { return; }
    let folder = app.state::<Hosts>().folders.lock().unwrap().get(&label).cloned().flatten();
    step(&app, &label, "Starting hearth code");
    start_host(&app, &label, folder);
}

// A dropped folder, or the folder a dropped file is in.
fn folder_of(p: PathBuf) -> Option<String> {
    let f = if p.is_dir() { p } else { p.parent()?.to_path_buf() };
    Some(f.to_string_lossy().into_owned())
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    // The page's address (with its key) from HEARTH_CODE_WINDOW_URL, which no other account can see, else --url
    // (18 Nov 2026, the audit: on the command line the key showed in ps).
    let url = std::env::var("HEARTH_CODE_WINDOW_URL").ok().filter(|u| !u.is_empty())
        .or_else(|| args.iter().position(|a| a == "--url").and_then(|i| args.get(i + 1)).cloned());
    let title = args.iter().position(|a| a == "--title").and_then(|i| args.get(i + 1)).cloned().unwrap_or_else(|| "hearth code".into());
    let hosting = url.is_none();
    let app = tauri::Builder::default()
        .manage(Hosts::default())
        .invoke_handler(tauri::generate_handler![retry])
        .setup(move |app| {
            let target = match &url {
                Some(u) => WebviewUrl::External(u.parse().expect("--url is not an address")),
                None => WebviewUrl::App("index.html".into()),
            };
            new_window(app.handle(), "main", target, &title)?;
            if hosting {
                // A folder dropped on the icon comes a moment after the start (RunEvent::Opened): wait for it briefly, else
                // the folder last worked in.
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(500));
                    if !handle.state::<Hosts>().first_started.swap(true, Ordering::SeqCst) { start_host(&handle, "main", None); }
                });
            }
            Ok(())
        })
        // A file dragged onto the window (a screenshot, say): the webview keeps a drop's paths from the page,
        // so they are handed to it here, and it passes them on as Terminal would type them (ui.html agenticDropped).
        // A window that is one webview gets the drop as a window event, not a webview one (tauri-runtime-wry).
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                let list: Vec<String> = paths.iter().map(|p| js_string(&p.to_string_lossy())).collect();
                if let (false, Some(webview)) = (list.is_empty(), window.get_webview_window(window.label())) {
                    let _ = webview.eval(format!("window.agenticDropped && window.agenticDropped([{}])", list.join(",")));
                }
            }
            // A window gone: its hearth's stdin closes, and it saves and ends (server.mjs runWindow host).
            if let WindowEvent::Destroyed = event {
                window.app_handle().state::<Hosts>().by_window.lock().unwrap().remove(window.label());
            }
        })
        .build(tauri::generate_context!())
        .expect("hearth code's window could not start");
    app.run(move |handle, event| match event {
        // Folders dropped on the icon: the first opens in the window this start made, each other in a window of its own.
        // A window hearth started (with its address) hands them to hearth, which opens each in its own program.
        #[cfg(target_os = "macos")]
        RunEvent::Opened { urls } => {
            for f in urls.into_iter().filter_map(|u| u.to_file_path().ok()).filter_map(folder_of) {
                if !hosting {
                    let _ = Command::new("/bin/zsh").arg("-lc").arg("exec \"$0\" window --folder \"$1\"").arg(coding()).arg(&f)
                        .env_remove("HEARTH_CODE_WINDOW_URL").env_remove("AGENTIC_WINDOW_URL").env_remove("HEARTH_CODE_WINDOW_HOST")
                        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn();
                } else if !handle.state::<Hosts>().first_started.swap(true, Ordering::SeqCst) {
                    start_host(handle, "main", Some(f));
                } else {
                    let label = format!("main-{}", handle.state::<Hosts>().windows.fetch_add(1, Ordering::SeqCst) + 2);
                    if new_window(handle, &label, WebviewUrl::App("index.html".into()), "hearth code").is_ok() { start_host(handle, &label, Some(f)); }
                }
            }
        }
        // Quitting (⌘Q, or the last window closed): every hearth this started gets its stdin closed and up to 10 s to save.
        RunEvent::ExitRequested { api, .. } => {
            let hosts = handle.state::<Hosts>();
            let alive: Vec<_> = hosts.every.lock().unwrap().iter().filter(|c| matches!(c.lock().unwrap().try_wait(), Ok(None))).cloned().collect();
            if alive.is_empty() || hosts.quitting.swap(true, Ordering::SeqCst) { return; }
            api.prevent_exit();
            hosts.by_window.lock().unwrap().clear();
            let handle = handle.clone();
            std::thread::spawn(move || {
                let until = Instant::now() + Duration::from_secs(10);
                while Instant::now() < until && alive.iter().any(|c| matches!(c.lock().unwrap().try_wait(), Ok(None))) {
                    std::thread::sleep(Duration::from_millis(150));
                }
                handle.exit(0);
            });
        }
        _ => {}
    });
}
