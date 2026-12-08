//! Electron's `dialog`: the platform's own panels (on macOS NSOpenPanel, NSSavePanel and NSAlert, run app-modal), or,
//! in a test build (project-gen's `testHooks`; a shipped build ignores the variables), answers given ahead for a run
//! with no one at the screen (either variable set answers every dialog without a panel):
//!
//! - `<PREFIX>DIALOG_PATHS`: an open dialog's paths, separated as `PATH` separates them (`:` on macOS and Linux), and a
//!   save dialog's path (the first); empty or unset cancels;
//! - `<PREFIX>DIALOG_BUTTON`: a message box's button (its index), optionally followed by `,checked` or `,unchecked`
//!   for its checkbox; unset answers the cancel button.
//!
//! Without a panel for the platform (and without answers) a dialog is canceled, with a note.

/// An open dialog's options (Electron's `OpenDialogOptions`).
#[derive(Default)]
pub struct OpenOptions {
    pub title: String,
    pub default_path: String,
    pub button_label: String,
    pub message: String,
    /// The extensions each filter allows; `*` allows any.
    pub extensions: Vec<String>,
    pub files: bool,
    pub dirs: bool,
    pub multi: bool,
    pub create_dirs: bool,
    pub hidden: bool,
    pub packages_as_dirs: bool,
}

/// A save dialog's options (`SaveDialogOptions`).
#[derive(Default)]
pub struct SaveOptions {
    pub title: String,
    pub default_path: String,
    pub button_label: String,
    pub message: String,
    pub name_label: String,
    pub extensions: Vec<String>,
    pub hidden: bool,
}

/// A message box's options (`MessageBoxOptions`).
#[derive(Default)]
pub struct MessageOptions {
    pub kind: String,
    pub title: String,
    pub message: String,
    pub detail: String,
    pub buttons: Vec<String>,
    pub default_id: Option<usize>,
    pub cancel_id: Option<usize>,
    pub checkbox: Option<(String, bool)>,
}

/// A test variable, in a test build only (crate::TEST_HOOKS).
fn var(name: &str) -> Option<String> {
    if !crate::test_hooks() {
        return None;
    }
    scriptc_host::core::config::var(name).ok()
}

/// Whether the dialogs answer from the variables (above) rather than with panels. A scripted run never opens one:
/// nobody is there to answer it, and it would stand in front of whatever the machine's user is doing.
fn ahead() -> bool {
    var("DIALOG_PATHS").is_some() || var("DIALOG_BUTTON").is_some() || (crate::test_hooks() && scriptc_host::core::config::scripted())
}

fn paths(answer: &str) -> Vec<String> {
    std::env::split_paths(answer).map(|p| p.to_string_lossy().into_owned()).filter(|p| !p.is_empty()).collect()
}

/// The paths chosen (None: canceled).
pub fn open(o: &OpenOptions) -> Option<Vec<String>> {
    if ahead() {
        let chosen = paths(&var("DIALOG_PATHS").unwrap_or_default());
        return (!chosen.is_empty()).then_some(chosen);
    }
    platform::open(o)
}

/// The path chosen (None: canceled).
pub fn save(o: &SaveOptions) -> Option<String> {
    if ahead() {
        return paths(&var("DIALOG_PATHS").unwrap_or_default()).into_iter().next();
    }
    platform::save(o)
}

/// The button pressed (its index) and whether the checkbox was checked.
pub fn message(o: &MessageOptions) -> (usize, bool) {
    if ahead() {
        let a = var("DIALOG_BUTTON").unwrap_or_default();
        let (index, rest) = a.split_once(',').unwrap_or((a.as_str(), ""));
        let checked = match rest.trim() {
            "checked" => true,
            "unchecked" => false,
            _ => o.checkbox.as_ref().is_some_and(|(_, c)| *c),
        };
        let cancel = o.cancel_id.or_else(|| default_cancel(&o.buttons)).unwrap_or(0);
        return (index.trim().parse().unwrap_or(cancel), checked);
    }
    platform::message(o)
}

/// `showErrorBox`: a modal alert with the title and content.
pub fn error_box(title: &str, content: &str) {
    if ahead() {
        eprintln!("{title}\n{content}");
        return;
    }
    platform::message(&MessageOptions { kind: "error".into(), message: title.into(), detail: content.into(), ..Default::default() });
}

/// The button Escape answers when the app names none: the first labeled "Cancel" or "No", as Electron picks it.
pub fn default_cancel(buttons: &[String]) -> Option<usize> {
    buttons.iter().position(|b| b.eq_ignore_ascii_case("cancel") || b.eq_ignore_ascii_case("no"))
}

#[cfg(target_os = "macos")]
mod platform {
    use std::ffi::{CStr, CString, c_char};

    use objc2::rc::autoreleasepool;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};

    use super::{MessageOptions, OpenOptions, SaveOptions};

    type Id = *mut AnyObject;

    #[link(name = "AppKit", kind = "framework")]
    unsafe extern "C" {}

    /// NSModalResponseOK.
    const OK: isize = 1;
    /// NSAlertFirstButtonReturn.
    const FIRST_BUTTON: isize = 1000;

    unsafe fn ns(s: &str) -> Id {
        let c = CString::new(s.replace('\0', "")).unwrap_or_default();
        unsafe { msg_send![class!(NSString), stringWithUTF8String: c.as_ptr()] }
    }

    unsafe fn rust(s: Id) -> String {
        if s.is_null() {
            return String::new();
        }
        let p: *const c_char = unsafe { msg_send![s, UTF8String] };
        if p.is_null() { String::new() } else { unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned() }
    }

    /// The application, in front: a panel is the app's own modal window (the host's window, when open, makes the app
    /// a regular one the same way).
    unsafe fn front() {
        unsafe {
            let app: Id = msg_send![class!(NSApplication), sharedApplication];
            let _: bool = msg_send![app, setActivationPolicy: 0isize];
            let _: () = msg_send![app, activateIgnoringOtherApps: true];
        }
    }

    unsafe fn dir_url(path: &str) -> Id {
        unsafe { msg_send![class!(NSURL), fileURLWithPath: ns(path), isDirectory: true] }
    }

    /// A panel's title, message, button label, start directory (a file's own directory, its name preselected on a
    /// save panel) and allowed extensions.
    unsafe fn common(panel: Id, title: &str, message: &str, button: &str, default_path: &str, extensions: &[String], name_field: bool) {
        unsafe {
            if !title.is_empty() {
                let _: () = msg_send![panel, setTitle: ns(title)];
            }
            if !message.is_empty() {
                let _: () = msg_send![panel, setMessage: ns(message)];
            }
            if !button.is_empty() {
                let _: () = msg_send![panel, setPrompt: ns(button)];
            }
            if !default_path.is_empty() {
                let p = std::path::Path::new(default_path);
                if p.is_dir() {
                    let _: () = msg_send![panel, setDirectoryURL: dir_url(default_path)];
                } else {
                    if let Some(parent) = p.parent().filter(|d| !d.as_os_str().is_empty()) {
                        let _: () = msg_send![panel, setDirectoryURL: dir_url(&parent.to_string_lossy())];
                    }
                    if name_field && let Some(name) = p.file_name() {
                        let _: () = msg_send![panel, setNameFieldStringValue: ns(&name.to_string_lossy())];
                    }
                }
            }
            if !extensions.is_empty() && !extensions.iter().any(|e| e == "*") {
                let list: Id = msg_send![class!(NSMutableArray), array];
                for e in extensions {
                    let _: () = msg_send![list, addObject: ns(e)];
                }
                let _: () = msg_send![panel, setAllowedFileTypes: list];
            }
        }
    }

    pub fn open(o: &OpenOptions) -> Option<Vec<String>> {
        autoreleasepool(|_| unsafe {
            front();
            let panel: Id = msg_send![class!(NSOpenPanel), openPanel];
            let _: () = msg_send![panel, setCanChooseFiles: o.files];
            let _: () = msg_send![panel, setCanChooseDirectories: o.dirs];
            let _: () = msg_send![panel, setAllowsMultipleSelection: o.multi];
            let _: () = msg_send![panel, setCanCreateDirectories: o.create_dirs];
            let _: () = msg_send![panel, setShowsHiddenFiles: o.hidden];
            let _: () = msg_send![panel, setTreatsFilePackagesAsDirectories: o.packages_as_dirs];
            common(panel, &o.title, &o.message, &o.button_label, &o.default_path, &o.extensions, false);
            let r: isize = msg_send![panel, runModal];
            if r != OK {
                return None;
            }
            let urls: Id = msg_send![panel, URLs];
            let n: usize = msg_send![urls, count];
            Some((0..n).map(|i| {
                let u: Id = msg_send![urls, objectAtIndex: i];
                let p: Id = msg_send![u, path];
                rust(p)
            }).collect())
        })
    }

    pub fn save(o: &SaveOptions) -> Option<String> {
        autoreleasepool(|_| unsafe {
            front();
            let panel: Id = msg_send![class!(NSSavePanel), savePanel];
            let _: () = msg_send![panel, setCanCreateDirectories: true];
            let _: () = msg_send![panel, setShowsHiddenFiles: o.hidden];
            if !o.name_label.is_empty() {
                let _: () = msg_send![panel, setNameFieldLabel: ns(&o.name_label)];
            }
            common(panel, &o.title, &o.message, &o.button_label, &o.default_path, &o.extensions, true);
            let r: isize = msg_send![panel, runModal];
            if r != OK {
                return None;
            }
            let u: Id = msg_send![panel, URL];
            let p: Id = msg_send![u, path];
            Some(rust(p))
        })
    }

    pub fn message(o: &MessageOptions) -> (usize, bool) {
        autoreleasepool(|_| unsafe {
            front();
            let alert: Id = msg_send![class!(NSAlert), new];
            // NSAlertStyleWarning (0) for warnings and errors, as Electron has it; else informational (1).
            let style: usize = if matches!(o.kind.as_str(), "warning" | "error") { 0 } else { 1 };
            let _: () = msg_send![alert, setAlertStyle: style];
            let _: () = msg_send![alert, setMessageText: ns(&o.message)];
            if !o.detail.is_empty() {
                let _: () = msg_send![alert, setInformativeText: ns(&o.detail)];
            }
            if !o.title.is_empty() {
                let window: Id = msg_send![alert, window];
                let _: () = msg_send![window, setTitle: ns(&o.title)];
            }
            let labels = if o.buttons.is_empty() { vec!["OK".to_string()] } else { o.buttons.clone() };
            let default = o.default_id.unwrap_or(0);
            let cancel = o.cancel_id.or_else(|| super::default_cancel(&labels));
            for (i, label) in labels.iter().enumerate() {
                let button: Id = msg_send![alert, addButtonWithTitle: ns(label)];
                // Return answers the default button, Escape the cancel button; no other key does.
                let key = if i == default { "\r" } else if Some(i) == cancel { "\u{1b}" } else { "" };
                let _: () = msg_send![button, setKeyEquivalent: ns(key)];
            }
            if let Some((label, checked)) = &o.checkbox {
                let _: () = msg_send![alert, setShowsSuppressionButton: true];
                let check: Id = msg_send![alert, suppressionButton];
                let _: () = msg_send![check, setTitle: ns(label)];
                let _: () = msg_send![check, setState: if *checked { 1isize } else { 0isize }];
            }
            let r: isize = msg_send![alert, runModal];
            let checked = if o.checkbox.is_some() {
                let check: Id = msg_send![alert, suppressionButton];
                let state: isize = msg_send![check, state];
                state == 1
            } else {
                false
            };
            let _: () = msg_send![alert, release];
            let index = usize::try_from(r - FIRST_BUTTON).ok().filter(|i| *i < labels.len()).or(cancel).unwrap_or(0);
            (index, checked)
        })
    }
}

#[cfg(not(target_os = "macos"))]
mod platform {
    use super::{MessageOptions, OpenOptions, SaveOptions};

    fn none(what: &str) {
        eprintln!("scriptw-electron: {what} has no native panel on this platform yet; it is canceled");
    }

    pub fn open(_: &OpenOptions) -> Option<Vec<String>> {
        none("dialog.showOpenDialog()");
        None
    }

    pub fn save(_: &SaveOptions) -> Option<String> {
        none("dialog.showSaveDialog()");
        None
    }

    pub fn message(o: &MessageOptions) -> (usize, bool) {
        none("dialog.showMessageBox()");
        (o.cancel_id.or_else(|| super::default_cancel(&o.buttons)).unwrap_or(0), false)
    }
}
