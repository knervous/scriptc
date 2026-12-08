//! A reload's handover (Windows). A reload starts the program again (window_windows.rs `reload`), and the desktop would
//! show through until the new process's first frame. Instead the page's last picture stays up, as a browser holds the
//! old page's paint while the next one loads:
//!
//! 1. The old process keeps its window and its swap chain, writes what the window shows to a file ([`leave`]), starts
//!    the new process and waits until that file is gone ([`Leaving::wait`]).
//! 2. The new process, before anything else ([`arrive`]), shows the picture in a window of its own at the same place,
//!    deletes the file, and waits for the old process to end: the two never share a file of the page's.
//! 3. The picture goes when the new window's first frame is on screen ([`shown`]).
//!
//! Every step has a limit, and without the picture a reload is what it was: one window closing, another opening.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicIsize, Ordering};
use std::sync::{Mutex, mpsc};
use std::time::{Duration, Instant};

use windows_sys::Win32::Foundation::{CloseHandle, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows_sys::Win32::Graphics::Gdi::{
    BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BeginPaint, CreateCompatibleDC, CreateDIBSection, DIB_RGB_COLORS, DeleteDC, DeleteObject, EndPaint, HDC, PAINTSTRUCT, SelectObject, SetDIBitsToDevice,
};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Threading::{GetCurrentProcessId, OpenProcess, PROCESS_SYNCHRONIZE, WaitForSingleObject};
use windows_sys::Win32::UI::HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, GetDpiForWindow, SetProcessDpiAwarenessContext};
use windows_sys::Win32::UI::WindowsAndMessaging as wm;

use super::{dress, set_icons, wide};

/// The variables a reload hands the next start (`<PREFIX>...`, config.rs): the picture's file, and the window's place
/// (`place_text`).
const PICTURE: &str = "RELOAD_PICTURE";
const PLACE: &str = "RELOAD_PLACE";
/// How long the old process waits for the picture to be up again, and the new one for the old to end.
const WAIT: Duration = Duration::from_secs(3);
/// The picture's window told to go.
const WM_GONE: u32 = wm::WM_APP;

#[link(name = "user32")]
unsafe extern "system" {
    // windows-sys keeps it behind its printing features.
    fn PrintWindow(hwnd: HWND, dc: HDC, flags: u32) -> i32;
}
const PW_CLIENTONLY: u32 = 1;
/// What DWM shows of the window, a swap chain's frames too.
const PW_RENDERFULLCONTENT: u32 = 2;

/// What a reloading window leaves for the next start.
struct Left {
    picture: Option<PathBuf>,
    place: Option<String>,
}

static LEFT: Mutex<Option<Left>> = Mutex::new(None);
/// The picture's window in the new process, while it is up.
static CURTAIN: AtomicIsize = AtomicIsize::new(0);

fn header(width: i32, height: i32) -> BITMAPINFO {
    // SAFETY: a plain C struct, all zeros being a valid value.
    let mut info: BITMAPINFO = unsafe { std::mem::zeroed() };
    info.bmiHeader = BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: width, biHeight: -height, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB, ..info.bmiHeader };
    info
}

/// The window's client area as it is on screen: width, height and BGRX rows from the top.
fn picture(hwnd: HWND) -> Option<(i32, i32, Vec<u8>)> {
    // SAFETY: this thread's own window, and GDI objects made, used and freed here; the section's bits are read while
    // it lives, within its width * height * 4 bytes.
    unsafe {
        let mut client = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        if wm::GetClientRect(hwnd, &mut client) == 0 || client.right <= 0 || client.bottom <= 0 {
            return None;
        }
        let (w, h) = (client.right, client.bottom);
        let dc = CreateCompatibleDC(std::ptr::null_mut());
        let mut bits = std::ptr::null_mut();
        let bitmap = CreateDIBSection(dc, &header(w, h), DIB_RGB_COLORS, &mut bits, std::ptr::null_mut(), 0);
        let mut out = None;
        if !bitmap.is_null() && !bits.is_null() {
            let before = SelectObject(dc, bitmap);
            if PrintWindow(hwnd, dc, PW_CLIENTONLY | PW_RENDERFULLCONTENT) != 0 {
                out = Some((w, h, std::slice::from_raw_parts(bits.cast::<u8>(), w as usize * h as usize * 4).to_vec()));
            }
            SelectObject(dc, before);
            DeleteObject(bitmap);
        }
        DeleteDC(dc);
        out
    }
}

/// The reloading window's picture and place kept for [`hand`]. Whether its picture was taken: the window (and its swap
/// chain) must then stay until the process ends.
pub fn leave(hwnd: HWND, place: Option<String>) -> bool {
    // SAFETY: queries of this thread's own window.
    let seen = unsafe { wm::IsWindowVisible(hwnd) != 0 && wm::IsIconic(hwnd) == 0 };
    let file = seen.then(|| write_picture(hwnd)).flatten();
    let taken = file.is_some();
    *LEFT.lock().unwrap_or_else(|e| e.into_inner()) = Some(Left { picture: file, place });
    taken
}

/// The picture's file: a line of text (the process, the window's rectangle, style, extended style and whether it is
/// maximized, the picture's size), the title on the next, then the pixels.
fn write_picture(hwnd: HWND) -> Option<PathBuf> {
    let (w, h, pixels) = picture(hwnd)?;
    // SAFETY: queries of this thread's own window into buffers of the sizes given.
    let (pid, r, style, ex, zoomed, title) = unsafe {
        let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        wm::GetWindowRect(hwnd, &mut r);
        let mut title = [0u16; 256];
        let n = wm::GetWindowTextW(hwnd, title.as_mut_ptr(), title.len() as i32).max(0) as usize;
        (GetCurrentProcessId(), r, wm::GetWindowLongW(hwnd, wm::GWL_STYLE), wm::GetWindowLongW(hwnd, wm::GWL_EXSTYLE), wm::IsZoomed(hwnd) != 0, String::from_utf16_lossy(&title[..n]))
    };
    let mut data = format!("{pid} {} {} {} {} {style} {ex} {} {w} {h}\n{}\n", r.left, r.top, r.right, r.bottom, zoomed as i32, title.replace('\n', " ")).into_bytes();
    data.extend_from_slice(&pixels);
    let path = std::env::temp_dir().join(format!("scriptc-host-{pid}.picture"));
    match std::fs::write(&path, data) {
        Ok(()) => Some(path),
        Err(e) => {
            eprintln!("scriptc-host window: the reload's picture: {e}");
            let _ = std::fs::remove_file(&path);
            None
        }
    }
}

/// What the old process waits for once the new one has started.
pub struct Leaving(Option<PathBuf>);

/// What [`leave`] kept, put in the new process's environment.
pub fn hand(command: &mut std::process::Command) -> Leaving {
    let left = LEFT.lock().unwrap_or_else(|e| e.into_inner()).take();
    let (picture, place) = left.map_or((None, None), |l| (l.picture, l.place));
    for (key, value) in [(PICTURE, picture.as_ref().map(|p| p.as_os_str().to_owned())), (PLACE, place.map(Into::into))] {
        match value {
            Some(value) => command.env(crate::config::var_name(key), value),
            None => command.env_remove(crate::config::var_name(key)),
        };
    }
    Leaving(picture)
}

impl Leaving {
    /// Returns once the new process shows the picture (it deletes the file), ends, or takes too long.
    pub fn wait(self, child: &mut std::process::Child) {
        let Some(path) = self.0 else { return };
        // SAFETY: the new process may bring its windows to the front, as this one could.
        unsafe { wm::AllowSetForegroundWindow(child.id()) };
        let from = Instant::now();
        while path.exists() && from.elapsed() < WAIT && matches!(child.try_wait(), Ok(None)) {
            std::thread::sleep(Duration::from_millis(4));
        }
        let _ = std::fs::remove_file(&path);
    }
}

/// The place a reload left this start's window (`place_text`).
pub fn place() -> Option<String> {
    crate::config::var(PLACE).ok()
}

/// Whether the picture is up.
pub fn up() -> bool {
    CURTAIN.load(Ordering::Acquire) != 0
}

/// The new window's first frame is on screen: the picture goes.
pub fn shown() {
    let hwnd = CURTAIN.swap(0, Ordering::AcqRel);
    if hwnd != 0 {
        // SAFETY: a message to this process's own window; one already gone is refused.
        unsafe { wm::PostMessageW(hwnd as HWND, WM_GONE, 0, 0) };
    }
}

struct Picture {
    pid: u32,
    rect: RECT,
    style: u32,
    ex: u32,
    zoomed: bool,
    title: String,
    size: (i32, i32),
    pixels: Vec<u8>,
}

fn read_picture(path: &Path) -> Option<Picture> {
    let data = std::fs::read(path).ok()?;
    let first = data.iter().position(|b| *b == b'\n')?;
    let second = first + 1 + data[first + 1..].iter().position(|b| *b == b'\n')?;
    let n: Vec<i64> = std::str::from_utf8(&data[..first]).ok()?.split(' ').filter_map(|t| t.parse().ok()).collect();
    let [pid, left, top, right, bottom, style, ex, zoomed, w, h] = n[..] else { return None };
    let pixels = data[second + 1..].to_vec();
    (w > 0 && h > 0 && pixels.len() as i64 == w * h * 4).then(|| Picture {
        pid: pid as u32,
        rect: RECT { left: left as i32, top: top as i32, right: right as i32, bottom: bottom as i32 },
        style: style as u32,
        ex: ex as u32,
        zoomed: zoomed != 0,
        title: String::from_utf8_lossy(&data[first + 1..second]).into_owned(),
        size: (w as i32, h as i32),
        pixels,
    })
}

/// A reload's start: the old window's picture up in its place, then the old process gone. Called before the page opens
/// any file. Does nothing in any other start.
pub fn arrive() {
    let Some(path) = crate::config::var_os(PICTURE).map(PathBuf::from) else { return };
    let Some(picture) = read_picture(&path) else {
        let _ = std::fs::remove_file(&path);
        return;
    };
    // SAFETY: a handle to wait on, closed below; null when that process is gone already.
    let old = unsafe { OpenProcess(PROCESS_SYNCHRONIZE, 0, picture.pid) };
    let (up, is_up) = mpsc::channel();
    let spawned = std::thread::Builder::new().name("scriptc-host handover".into()).spawn(move || curtain(picture, up));
    if spawned.is_ok() {
        let _ = is_up.recv_timeout(WAIT);
    }
    let _ = std::fs::remove_file(&path);
    if !old.is_null() {
        // SAFETY: the handle opened above.
        unsafe {
            WaitForSingleObject(old, WAIT.as_millis() as u32);
            CloseHandle(old);
        }
    }
}

thread_local! {
    static SHOWN: std::cell::RefCell<Option<((i32, i32), Vec<u8>)>> = const { std::cell::RefCell::new(None) };
}

/// The picture's window, on a thread of its own: up until [`shown`].
fn curtain(p: Picture, up: mpsc::Sender<()>) {
    // SAFETY: a window this thread makes, pumps and destroys.
    unsafe {
        // As the page's window does; whichever comes second is refused, harmlessly.
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let instance = GetModuleHandleW(std::ptr::null());
        let class = wide("scriptc-host-handover");
        let wc = wm::WNDCLASSW { lpfnWndProc: Some(curtain_proc), hInstance: instance, hCursor: wm::LoadCursorW(std::ptr::null_mut(), wm::IDC_ARROW), lpszClassName: class.as_ptr(), ..std::mem::zeroed() };
        wm::RegisterClassW(&wc);
        let title = wide(&p.title);
        let style = p.style & !(wm::WS_VISIBLE | wm::WS_DISABLED | wm::WS_MAXIMIZE | wm::WS_MINIMIZE);
        let r = p.rect;
        SHOWN.with(|s| *s.borrow_mut() = Some((p.size, p.pixels)));
        let hwnd = wm::CreateWindowExW(p.ex, class.as_ptr(), title.as_ptr(), style, r.left, r.top, r.right - r.left, r.bottom - r.top, std::ptr::null_mut(), std::ptr::null_mut(), instance, std::ptr::null());
        if hwnd.is_null() {
            return;
        }
        dress(hwnd);
        set_icons(hwnd, GetDpiForWindow(hwnd).max(96));
        CURTAIN.store(hwnd as isize, Ordering::Release);
        wm::ShowWindow(hwnd, if p.zoomed { wm::SW_SHOWMAXIMIZED } else { wm::SW_SHOW });
        windows_sys::Win32::Graphics::Gdi::UpdateWindow(hwnd);
        // On screen with the compositor's next frame: the old window may go after it.
        windows_sys::Win32::Graphics::Dwm::DwmFlush();
        let _ = up.send(());
        let mut msg: wm::MSG = std::mem::zeroed();
        while wm::GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
            wm::DispatchMessageW(&msg);
        }
    }
}

unsafe extern "system" fn curtain_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    // SAFETY: the calls below are on the window this procedure was called for, from its thread.
    unsafe {
        match msg {
            wm::WM_ERASEBKGND => 1,
            wm::WM_PAINT => {
                let mut ps: PAINTSTRUCT = std::mem::zeroed();
                let dc = BeginPaint(hwnd, &mut ps);
                SHOWN.with(|s| {
                    if let Some(((w, h), pixels)) = s.borrow().as_ref() {
                        SetDIBitsToDevice(dc, 0, 0, *w as u32, *h as u32, 0, 0, 0, *h as u32, pixels.as_ptr().cast(), &header(*w, *h), DIB_RGB_COLORS);
                    }
                });
                EndPaint(hwnd, &ps);
                0
            }
            // Closed by the user while the program starts: they want it closed.
            wm::WM_CLOSE => std::process::exit(0),
            WM_GONE => {
                wm::DestroyWindow(hwnd);
                0
            }
            wm::WM_DESTROY => {
                wm::PostQuitMessage(0);
                0
            }
            _ => wm::DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }
}
