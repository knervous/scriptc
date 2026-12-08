//! `app.requestSingleInstanceLock`: an exclusive lock on a file in `userData` (`std::fs::File::try_lock`: `flock` on
//! Unix, `LockFileEx` on Windows), held until `releaseSingleInstanceLock` or the process ends; the operating system
//! drops it with the process, so a crashed instance leaves no stale lock. A second instance finds it held and is
//! answered `false`.
//!
//! On Unix the holder also listens on a local socket, and a second instance sends it its `argv`, working directory and
//! `additionalData` (JSON) before answering `false`; the holder's app hears `second-instance` with them. The socket is
//! `<userData>/scriptw-singleton.sock`, or `<temp>/scriptw-<hash of userData>.sock` when that path is too long for a
//! socket's address. Windows has the lock alone: no `second-instance` is delivered there.

use std::cell::RefCell;
use std::fs::File;
use std::path::Path;
#[cfg(unix)]
use std::path::PathBuf;

thread_local! {
    static HELD: RefCell<Option<Held>> = const { RefCell::new(None) };
}

struct Held {
    _lock: File,
    #[cfg(unix)]
    socket: Option<PathBuf>,
}

/// What a second instance sent: its JSON message.
pub type Message = String;

const LOCK: &str = "scriptw-singleton.lock";

/// Takes the lock for `user_data`: Ok(true) when this process holds it (now or already), Ok(false) when another does.
/// `deliver` runs on the loop thread for each second instance's message (Unix). `message` is this process's own, sent
/// to the holder when the lock is taken.
pub fn request(user_data: &Path, message: impl FnOnce() -> Message, deliver: fn(Message)) -> std::io::Result<bool> {
    if held() {
        return Ok(true);
    }
    std::fs::create_dir_all(user_data)?;
    let file = File::options().create(true).truncate(false).write(true).open(user_data.join(LOCK))?;
    match file.try_lock() {
        Ok(()) => {
            #[cfg(unix)]
            let socket = unix::listen(user_data, deliver);
            #[cfg(not(unix))]
            let _ = deliver;
            HELD.with(|h| {
                *h.borrow_mut() = Some(Held {
                    _lock: file,
                    #[cfg(unix)]
                    socket,
                })
            });
            Ok(true)
        }
        Err(std::fs::TryLockError::WouldBlock) => {
            #[cfg(unix)]
            unix::send(user_data, &message());
            #[cfg(not(unix))]
            let _ = message;
            Ok(false)
        }
        Err(std::fs::TryLockError::Error(e)) => Err(e),
    }
}

pub fn held() -> bool {
    HELD.with(|h| h.borrow().is_some())
}

/// Gives the lock back (and stops listening): another instance may take it.
pub fn release() {
    let Some(held) = HELD.with(|h| h.borrow_mut().take()) else { return };
    #[cfg(unix)]
    if let Some(path) = &held.socket {
        unix::stop(path);
    }
    drop(held);
}

#[cfg(unix)]
mod unix {
    use std::io::{Read, Write};
    use std::os::unix::net::{UnixListener, UnixStream};
    use std::path::{Path, PathBuf};
    use std::sync::Arc;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::Duration;

    use scriptc_host::core::modules;

    use super::Message;

    /// The listener's generation: a released (or replaced) listener's accept finds it changed and stops.
    static GENERATION: AtomicU64 = AtomicU64::new(0);
    /// A message's most bytes.
    const MOST: u64 = 1 << 20;

    /// The socket's path: in userData when it fits a socket address (104 bytes on macOS, 108 on Linux, with its NUL),
    /// else in the temp directory, named by a hash of userData so both instances find the same one.
    fn path(user_data: &Path) -> PathBuf {
        let near = user_data.join("scriptw-singleton.sock");
        if near.as_os_str().len() < 100 {
            return near;
        }
        // FNV-1a: stable across builds and runs (std's hasher is seeded per process).
        let mut h: u64 = 0xcbf2_9ce4_8422_2325;
        for b in user_data.as_os_str().as_encoded_bytes() {
            h = (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3);
        }
        std::env::temp_dir().join(format!("scriptw-{h:016x}.sock"))
    }

    /// Binds the holder's socket (a stale one, left by a holder that died, is replaced: only the lock's holder binds)
    /// and accepts second instances on a waiter thread. None when it cannot bind: the lock still holds.
    pub fn listen(user_data: &Path, deliver: fn(Message)) -> Option<PathBuf> {
        let path = path(user_data);
        let _ = std::fs::remove_file(&path);
        match UnixListener::bind(&path) {
            Ok(listener) => {
                let generation = GENERATION.fetch_add(1, Ordering::AcqRel) + 1;
                accept(Arc::new(listener), generation, deliver);
                Some(path)
            }
            Err(e) => {
                eprintln!("scriptw-electron: app.requestSingleInstanceLock(): no second-instance socket at {}: {e}", path.display());
                None
            }
        }
    }

    /// One connection on a thread of its own (the waiter keeps the loop in flight, as the app's own keep-alive does);
    /// its message is delivered on the loop thread, which then accepts the next.
    fn accept(listener: Arc<UnixListener>, generation: u64, deliver: fn(Message)) {
        modules::spawn_waiter_then(
            "scriptw-electron-singleton",
            Box::new(move || {
                let mut text = String::new();
                if let Ok((stream, _)) = listener.accept() {
                    // A sender that never finishes is dropped after a while.
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let _ = stream.take(MOST).read_to_string(&mut text);
                }
                Box::new(move || {
                    if GENERATION.load(Ordering::Acquire) != generation {
                        return;
                    }
                    if !text.is_empty() {
                        deliver(text);
                    }
                    accept(listener, generation, deliver);
                })
            }),
        );
    }

    /// A second instance's message to the holder. Nothing when the holder does not listen.
    pub fn send(user_data: &Path, message: &str) {
        if let Ok(mut s) = UnixStream::connect(path(user_data)) {
            let _ = s.set_write_timeout(Some(Duration::from_secs(5)));
            let _ = s.write_all(message.as_bytes());
        }
    }

    /// Stops listening: the waiter's accept is woken by a connection of our own and finds the generation changed.
    pub fn stop(path: &Path) {
        GENERATION.fetch_add(1, Ordering::AcqRel);
        drop(UnixStream::connect(path));
        let _ = std::fs::remove_file(path);
    }
}
