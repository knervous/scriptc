//! The application's menu bar (Electron's `Menu.setApplicationMenu`): a description an embedding layer builds, shown
//! as the platform's own. On macOS that is the main menu (NSApp's): choosing an item, or pressing its shortcut while
//! the window has the keys, runs its action on the main thread:
//!
//! - [`Action::Handler`]: the layer's handler ([`set_handler`]) gets the item's id, and whether a shortcut chose it;
//! - [`Action::Keys`]: the page gets the shortcut as a key press (the edit items: the page's own undo, copy, paste); a
//!   shortcut pressed goes to the page as it was pressed;
//! - [`Action::App`] and [`Action::Window`]: a message of AppKit's to the application or the window (`hide:`,
//!   `performMiniaturize:`, `toggleFullScreen:`).
//!
//! Elsewhere (Windows, Android, a host without the window) there is no menu bar: [`set`] answers false.

use crate::dom::Mods;

#[derive(Clone, Debug)]
pub enum Action {
    None,
    Handler(u64),
    /// A key the page gets: a character, or a named key (`Backspace`), with the modifiers held.
    Keys { key: String, mods: Mods },
    App(&'static str),
    Window(&'static str),
}

/// A submenu the platform knows: the windows list, the services, the help.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Special {
    None,
    Window,
    Services,
    Help,
}

#[derive(Clone, Debug)]
pub enum Kind {
    Normal,
    Checkbox,
    Radio,
    Separator,
    Submenu(Vec<Item>, Special),
}

#[derive(Clone, Debug)]
pub struct Item {
    /// The layer's id for the item (0: none), for [`Action::Handler`] and [`set_checked`].
    pub id: u64,
    pub label: String,
    pub kind: Kind,
    /// The shortcut's key: a character (lower case; `shift` in `mods` for the upper case), or a named key (`Up`,
    /// `F5`, `Backspace`, `Delete`, `Enter`, `Escape`, `Tab`, `Space`, `Home`, `End`, `PageUp`, `PageDown`); empty: none.
    pub key: String,
    pub mods: Mods,
    pub enabled: bool,
    pub visible: bool,
    pub checked: bool,
    pub action: Action,
}

static HANDLER: std::sync::OnceLock<fn(u64, bool)> = std::sync::OnceLock::new();

/// The layer's handler for [`Action::Handler`] items: the item's id, and whether its shortcut chose it.
pub fn set_handler(f: fn(u64, bool)) {
    let _ = HANDLER.set(f);
}

pub(crate) fn chosen(id: u64, by_key: bool) {
    if let Some(f) = HANDLER.get() {
        f(id, by_key);
    }
}

/// Whether a layer gave the app its menu bar ([`set`], a menu or none): its shortcuts are then the menu's alone.
static SET: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Whether a layer gave the app its menu bar (Electron's `Menu.setApplicationMenu`, its default one included): then
/// Command-Q and Command-W do only what its items do (dom.rs's fallback closes the window for a page with no menu).
pub fn is_set() -> bool {
    SET.load(std::sync::atomic::Ordering::Relaxed)
}

/// Shows `items` as the menu bar (None: no menu bar), from the main thread. False where there is none to show.
pub fn set(items: Option<&[Item]>) -> bool {
    SET.store(true, std::sync::atomic::Ordering::Relaxed);
    #[cfg(all(feature = "window", target_os = "macos"))]
    {
        crate::window::set_app_menu(items);
        true
    }
    #[cfg(not(all(feature = "window", target_os = "macos")))]
    {
        let _ = items;
        false
    }
}

/// A checkbox or radio item's check mark.
pub fn set_checked(id: u64, checked: bool) {
    #[cfg(all(feature = "window", target_os = "macos"))]
    crate::window::set_app_menu_checked(id, checked);
    #[cfg(not(all(feature = "window", target_os = "macos")))]
    let _ = (id, checked);
}
