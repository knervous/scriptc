//! Electron's `Menu` and `MenuItem` for the application menu (`Menu.buildFromTemplate`, `Menu.setApplicationMenu`,
//! `new Menu()`, `menu.append`), shown as the platform's menu bar (scriptc-host's app_menu.rs), and the menu Electron
//! gives an app that sets none by the time its `ready` listeners have run.
//!
//! A menu's items are the program's own objects (a template's, or what `new MenuItem(options)` returns, its options),
//! read when the menu is set. Choosing an item calls its `click(menuItem, focusedWindow, event)` on a later turn,
//! after a checkbox's `checked` flips (a radio item's is set, and its neighbors' cleared). A `role` decides what an
//! item does, as on macOS Electron: the edit roles hand the page their shortcut (undo, redo, cut, copy, paste, delete,
//! select all), the window and application roles are AppKit's (minimize, zoom, full screen, hide, about, front), and
//! quit, close and the zoom roles are the host's, and reload does nothing (a compiled page keeps its state). `appMenu`,
//! `fileMenu`, `editMenu`, `viewMenu` and `windowMenu` are Electron's submenus. A context menu (`menu.popup`) is a note.

use super::*;
use scriptc_host::core::app_menu::{self, Action, Item, Kind as ItemKind, Special};
use scriptc_host::core::dom::Mods;

thread_local! {
    /// Each Menu's items (held), by the Menu's number.
    static MENUS: RefCell<HashMap<u32, Vec<Value>>> = RefCell::new(HashMap::new());
    static NEXT_MENU: Cell<u32> = const { Cell::new(1) };
    /// The menu bar: the Menu the app set (held), and what each item does.
    static BAR: RefCell<Bar> = RefCell::new(Bar::default());
    /// The app set the menu bar (Menu.setApplicationMenu, null included): Electron's default stays out.
    static SET_BY_APP: Cell<bool> = const { Cell::new(false) };
    /// webContents' zoom level (Electron's: the factor is 1.2 to its power).
    static ZOOM_LEVEL: Cell<f64> = const { Cell::new(0.0) };
}

#[derive(Default)]
struct Bar {
    menu: Option<Value>,
    items: HashMap<u64, Chosen>,
    next: u64,
}

struct Chosen {
    /// The program's item (held), or undefined for one of Electron's own.
    item: Value,
    role: String,
    checkbox: bool,
    /// A radio item's group: the ids of the radio items next to it (itself included).
    radios: Vec<u64>,
}

const CMD: Mods = Mods { shift: false, ctrl: false, alt: false, meta: true };
const NONE: Mods = Mods { shift: false, ctrl: false, alt: false, meta: false };
const fn with(shift: bool, ctrl: bool, alt: bool) -> Mods {
    Mods { shift, ctrl, alt, meta: true }
}

pub(crate) fn menu_ctor() -> Value {
    named("Menu", || Kind::MenuCtor)
}

pub(crate) fn menu_item_ctor() -> Value {
    named("MenuItem", || Kind::MenuItemCtor)
}

/// A new Menu holding `items` (held).
fn new_menu(items: Vec<Value>) -> Value {
    let n = NEXT_MENU.with(|c| {
        let n = c.get();
        c.set(n + 1);
        n
    });
    for v in &items {
        values::retain_value(v);
    }
    MENUS.with(|m| m.borrow_mut().insert(n, items));
    make(Kind::Menu(n), true)
}

fn items_of(menu: u32) -> Vec<Value> {
    MENUS.with(|m| m.borrow().get(&menu).cloned().unwrap_or_default())
}

/// The elements of an array (none for another value).
fn elements(v: &Value) -> Vec<Value> {
    let Value::Object(r) = v else { return Vec::new() };
    if !values::is_array(*r) {
        return Vec::new();
    }
    let n = number_or(&member(v, "length"), 0.0) as usize;
    (0..n).map(|i| member(v, &i.to_string())).collect()
}

/// A submenu's items: an array of item objects, or a Menu.
fn submenu_items(v: &Value) -> Option<Vec<Value>> {
    match obj_of(v).map(|o| o.kind.clone()) {
        Some(Kind::Menu(n)) => Some(items_of(n)),
        _ => match v {
            Value::Object(r) if values::is_array(*r) => Some(elements(v)),
            _ => None,
        },
    }
}

/// `Menu`'s statics.
pub(crate) fn ctor_get(name: &str) -> Value {
    match name {
        "buildFromTemplate" => func(|_, a| {
            let template = arg(a, 0);
            match &template {
                Value::Object(r) if values::is_array(*r) => Ok(new_menu(elements(&template))),
                _ => Err(error("Invalid template for MenuItem: must have at least one of label, role or type")),
            }
        }),
        "setApplicationMenu" => func(|_, a| {
            set_application_menu(&arg(a, 0));
            Ok(Value::Undefined)
        }),
        "getApplicationMenu" => func(|_, _| Ok(BAR.with(|b| b.borrow().menu.clone()).unwrap_or(Value::Null))),
        "sendActionToFirstResponder" => func(|_, _| Ok(Value::Undefined)),
        _ => Value::Undefined,
    }
}

pub(crate) fn construct_menu() -> Result<Value, String> {
    Ok(new_menu(Vec::new()))
}

/// `new MenuItem(options)`: the options themselves (the item's properties are its options).
pub(crate) fn construct_item(args: &[Value]) -> Result<Value, String> {
    Ok(match arg(args, 0) {
        v @ Value::Object(_) => v,
        _ => plain(&[]),
    })
}

pub(crate) fn menu_get(menu: u32, name: &str) -> Value {
    match name {
        "items" => array(&items_of(menu)),
        _ => Value::Undefined,
    }
}

/// The names `menu_call` answers (with EventEmitter's).
pub(crate) const MENU_METHODS: &[&str] = &["append", "closePopup", "getMenuItemById", "insert", "popup"];

pub(crate) fn menu_call(o: &Obj, menu: u32, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "append" | "insert" => {
            let (at, item) = if name == "append" { (usize::MAX, arg(args, 0)) } else { (number_or(&arg(args, 0), 0.0).max(0.0) as usize, arg(args, 1)) };
            values::retain_value(&item);
            MENUS.with(|m| {
                let mut m = m.borrow_mut();
                let list = m.entry(menu).or_default();
                let at = at.min(list.len());
                list.insert(at, item);
            });
            Ok(Value::Undefined)
        }
        "getMenuItemById" => {
            let id = text(args, 0);
            Ok(find_by_id(&items_of(menu), &id).unwrap_or(Value::Null))
        }
        "popup" | "closePopup" => {
            note(&format!("Menu.{name}() (a context menu)"));
            Ok(Value::Undefined)
        }
        _ => return emitter_call(o, name, args),
    })
}

fn find_by_id(items: &[Value], id: &str) -> Option<Value> {
    for item in items {
        if field(item, "id") == id {
            return Some(item.clone());
        }
        if let Some(found) = submenu_items(&member(item, "submenu")).and_then(|sub| find_by_id(&sub, id)) {
            return Some(found);
        }
    }
    None
}

/// `Menu.setApplicationMenu(menu)`: the menu bar from the menu's items, or none for null.
fn set_application_menu(menu: &Value) {
    if workers::in_worker() {
        return;
    }
    SET_BY_APP.with(|s| s.set(true));
    let items = match obj_of(menu).map(|o| o.kind.clone()) {
        Some(Kind::Menu(n)) => Some(items_of(n)),
        _ => None,
    };
    values::retain_value(menu);
    let old = BAR.with(|b| std::mem::replace(&mut *b.borrow_mut(), Bar { menu: items.as_ref().map(|_| menu.clone()), ..Bar::default() }));
    release_bar(old);
    match items {
        Some(items) => show(&items),
        None => {
            values::release_value(menu.clone());
            app_menu::set(None);
        }
    }
}

fn release_bar(bar: Bar) {
    if let Some(m) = bar.menu {
        values::release_value(m);
    }
    for (_, c) in bar.items {
        values::release_value(c.item);
    }
}

fn show(items: &[Value]) {
    let name = app_name();
    let bar: Vec<Item> = items.iter().filter_map(|v| item_of(v, &name)).collect();
    radio_groups(&bar);
    app_menu::set_handler(chosen);
    app_menu::set(Some(&bar));
}

/// Electron's default menu, when the app set none by the time its `ready` listeners ran (macOS).
pub(crate) fn default_menu() {
    if workers::in_worker() || SET_BY_APP.with(Cell::get) || !cfg!(target_os = "macos") {
        return;
    }
    let name = app_name();
    let bar: Vec<Item> = ["appmenu", "filemenu", "editmenu", "viewmenu", "windowmenu"].iter().filter_map(|r| role_submenu(r, "", None, &name)).collect();
    app_menu::set_handler(chosen);
    app_menu::set(Some(&bar));
}

fn app_name() -> String {
    let n = with_app(|a| a.name.clone());
    if n.is_empty() { "Electron".into() } else { n }
}

fn next_id(item: &Value, role: &str, checkbox: bool) -> u64 {
    values::retain_value(item);
    BAR.with(|b| {
        let mut b = b.borrow_mut();
        b.next += 1;
        let id = b.next;
        b.items.insert(id, Chosen { item: item.clone(), role: role.to_string(), checkbox, radios: Vec::new() });
        id
    })
}

/// Each radio item's group: the radio items next to it in its menu.
fn radio_groups(items: &[Item]) {
    let mut run: Vec<u64> = Vec::new();
    let flush = |run: &mut Vec<u64>| {
        BAR.with(|b| {
            let mut b = b.borrow_mut();
            for id in run.iter() {
                if let Some(c) = b.items.get_mut(id) {
                    c.radios = run.clone();
                }
            }
        });
        run.clear();
    };
    for item in items {
        match &item.kind {
            ItemKind::Radio => run.push(item.id),
            ItemKind::Submenu(children, _) => {
                flush(&mut run);
                radio_groups(children);
            }
            _ => flush(&mut run),
        }
    }
    flush(&mut run);
}

/// A program's item as the menu bar shows it (None: not an item).
fn item_of(v: &Value, app: &str) -> Option<Item> {
    if !matches!(v, Value::Object(_)) {
        return None;
    }
    let kind = field(v, "type");
    let role = field(v, "role").to_lowercase();
    let label = field(v, "label");
    let visible = !matches!(member(v, "visible"), Value::Bool(false));
    let enabled = !matches!(member(v, "enabled"), Value::Bool(false));
    let checked = flag(v, "checked");
    let accelerator = field(v, "accelerator");
    if kind == "separator" {
        return Some(Item { id: 0, label: String::new(), kind: ItemKind::Separator, key: String::new(), mods: NONE, enabled, visible, checked: false, action: Action::None });
    }
    let sub = submenu_items(&member(v, "submenu"));
    if let Some(mut item) = role_submenu(&role, &label, sub.as_deref(), app) {
        item.visible = visible;
        item.enabled = enabled;
        return Some(item);
    }
    if let Some(sub) = sub {
        let special = match role.as_str() {
            "window" => Special::Window,
            "services" => Special::Services,
            "help" => Special::Help,
            _ => Special::None,
        };
        let children = sub.iter().filter_map(|c| item_of(c, app)).collect();
        return Some(Item { id: 0, label, kind: ItemKind::Submenu(children, special), key: String::new(), mods: NONE, enabled, visible, checked: false, action: Action::None });
    }
    let (key, mods) = if accelerator.is_empty() { (String::new(), NONE) } else { parse_accelerator(&accelerator) };
    if !role.is_empty()
        && let Some((default_label, default_key, default_mods, action)) = role_item(&role, app)
    {
        let id = next_id(v, &role, false);
        let (key, mods) = if accelerator.is_empty() { (default_key.to_string(), default_mods) } else { (key, mods) };
        let action = if matches!(action, Action::Handler(_)) { Action::Handler(id) } else { action };
        return Some(Item { id, label: if label.is_empty() { default_label } else { label }, kind: ItemKind::Normal, key, mods, enabled, visible, checked, action });
    }
    if !role.is_empty() {
        note(&format!("the menu role '{role}'"));
    }
    let item_kind = match kind.as_str() {
        "checkbox" => ItemKind::Checkbox,
        "radio" => ItemKind::Radio,
        _ => ItemKind::Normal,
    };
    let id = next_id(v, "", matches!(item_kind, ItemKind::Checkbox));
    Some(Item { id, label, kind: item_kind, key, mods, enabled, visible, checked, action: Action::Handler(id) })
}

/// One of Electron's own items, for a role inside one of its submenus.
fn role_entry(role: &str, app: &str) -> Option<Item> {
    if role == "-" {
        return Some(Item { id: 0, label: String::new(), kind: ItemKind::Separator, key: String::new(), mods: NONE, enabled: true, visible: true, checked: false, action: Action::None });
    }
    if role == "services" {
        return Some(Item { id: 0, label: "Services".into(), kind: ItemKind::Submenu(Vec::new(), Special::Services), key: String::new(), mods: NONE, enabled: true, visible: true, checked: false, action: Action::None });
    }
    let (label, key, mods, action) = role_item(role, app)?;
    let id = next_id(&Value::Undefined, role, false);
    let action = if matches!(action, Action::Handler(_)) { Action::Handler(id) } else { action };
    Some(Item { id, label, kind: ItemKind::Normal, key: key.to_string(), mods, enabled: true, visible: true, checked: false, action })
}

/// Electron's submenu roles (`appMenu`, `editMenu`, ...): its submenu, under `label` when given. The `window` and
/// `help` roles keep the item's own submenu.
fn role_submenu(role: &str, label: &str, own: Option<&[Value]>, app: &str) -> Option<Item> {
    let (title, roles, special): (&str, &[&str], Special) = match role {
        "appmenu" => (app, &["about", "-", "services", "-", "hide", "hideothers", "unhide", "-", "quit"], Special::None),
        "filemenu" => ("File", &["close"], Special::None),
        "editmenu" => ("Edit", &["undo", "redo", "-", "cut", "copy", "paste", "pasteandmatchstyle", "delete", "selectall"], Special::None),
        "viewmenu" => ("View", &["reload", "forcereload", "toggledevtools", "-", "resetzoom", "zoomin", "zoomout", "-", "togglefullscreen"], Special::None),
        "windowmenu" => ("Window", &["minimize", "zoom", "-", "front"], Special::Window),
        "window" if own.is_none() => ("Window", &["minimize", "zoom", "-", "front"], Special::Window),
        "help" if own.is_none() => ("Help", &[], Special::Help),
        _ => return None,
    };
    let children = roles.iter().filter_map(|r| role_entry(r, app)).collect();
    let label = if label.is_empty() { title.to_string() } else { label.to_string() };
    Some(Item { id: 0, label, kind: ItemKind::Submenu(children, special), key: String::new(), mods: NONE, enabled: true, visible: true, checked: false, action: Action::None })
}

/// A role's label, shortcut and action (macOS Electron's). `Action::Handler` is the host's own (`chosen`).
fn role_item(role: &str, app: &str) -> Option<(String, &'static str, Mods, Action)> {
    let keys = |key: &str, mods: Mods| Action::Keys { key: key.to_string(), mods };
    Some(match role {
        "undo" => ("Undo".into(), "z", CMD, keys("z", CMD)),
        "redo" => ("Redo".into(), "z", with(true, false, false), keys("z", with(true, false, false))),
        "cut" => ("Cut".into(), "x", CMD, keys("x", CMD)),
        "copy" => ("Copy".into(), "c", CMD, keys("c", CMD)),
        "paste" => ("Paste".into(), "v", CMD, keys("v", CMD)),
        "pasteandmatchstyle" => ("Paste and Match Style".into(), "v", with(true, false, true), keys("v", CMD)),
        "delete" => ("Delete".into(), "", NONE, keys("Backspace", NONE)),
        "selectall" => ("Select All".into(), "a", CMD, keys("a", CMD)),
        "minimize" => ("Minimize".into(), "m", CMD, Action::Window("performMiniaturize:")),
        "zoom" => ("Zoom".into(), "", NONE, Action::Window("performZoom:")),
        "togglefullscreen" => ("Toggle Full Screen".into(), "f", with(false, true, false), Action::Window("toggleFullScreen:")),
        "front" => ("Bring All to Front".into(), "", NONE, Action::App("arrangeInFront:")),
        "hide" => (format!("Hide {app}"), "h", CMD, Action::App("hide:")),
        "hideothers" => ("Hide Others".into(), "h", with(false, false, true), Action::App("hideOtherApplications:")),
        "unhide" => ("Show All".into(), "", NONE, Action::App("unhideAllApplications:")),
        "about" => (format!("About {app}"), "", NONE, Action::App("orderFrontStandardAboutPanel:")),
        "quit" => (format!("Quit {app}"), "q", CMD, Action::Handler(0)),
        "close" => ("Close Window".into(), "w", CMD, Action::Handler(0)),
        "reload" => ("Reload".into(), "r", CMD, Action::Handler(0)),
        "forcereload" => ("Force Reload".into(), "r", with(true, false, false), Action::Handler(0)),
        "toggledevtools" => ("Toggle Developer Tools".into(), "i", with(false, false, true), Action::Handler(0)),
        "resetzoom" => ("Actual Size".into(), "0", CMD, Action::Handler(0)),
        "zoomin" => ("Zoom In".into(), "+", CMD, Action::Handler(0)),
        "zoomout" => ("Zoom Out".into(), "-", CMD, Action::Handler(0)),
        _ => return None,
    })
}

/// An accelerator (`CommandOrControl+Shift+Z`, `Alt+F4`, `CmdOrCtrl+Plus`): its key and modifiers.
pub(crate) fn parse_accelerator(accelerator: &str) -> (String, Mods) {
    let mut mods = NONE;
    let mut key = String::new();
    let parts: Vec<&str> = accelerator.split('+').collect();
    for (i, part) in parts.iter().enumerate() {
        // `Cmd++` names the plus key.
        let part = if part.is_empty() && i + 1 == parts.len() { "Plus" } else { part.trim() };
        match part.to_lowercase().as_str() {
            "" => {}
            "command" | "cmd" | "commandorcontrol" | "cmdorctrl" | "super" | "meta" => mods.meta = true,
            "control" | "ctrl" => mods.ctrl = true,
            "alt" | "option" | "altgr" => mods.alt = true,
            "shift" => mods.shift = true,
            "plus" => key = "+".into(),
            "space" => key = "Space".into(),
            "tab" => key = "Tab".into(),
            "backspace" => key = "Backspace".into(),
            "delete" => key = "Delete".into(),
            "enter" | "return" => key = "Enter".into(),
            "esc" | "escape" => key = "Escape".into(),
            "up" => key = "Up".into(),
            "down" => key = "Down".into(),
            "left" => key = "Left".into(),
            "right" => key = "Right".into(),
            "home" => key = "Home".into(),
            "end" => key = "End".into(),
            "pageup" => key = "PageUp".into(),
            "pagedown" => key = "PageDown".into(),
            other if other.len() > 1 && other.starts_with('f') && other[1..].parse::<u32>().is_ok() => key = other.to_uppercase(),
            other => key = other.chars().next().map(|c| c.to_lowercase().to_string()).unwrap_or_default(),
        }
    }
    (key, mods)
}

/// An item was chosen (app_menu.rs's handler, on the main thread): its action on the next turn.
fn chosen(id: u64, by_key: bool) {
    queue(Task::Later("menu item", Box::new(move || choose(id, by_key))));
}

fn focused_window() -> Value {
    with_app(|a| a.windows.iter().find(|w| !w.destroyed && w.show).map(|w| Value::Object(w.win))).unwrap_or(Value::Undefined)
}

fn choose(id: u64, by_key: bool) {
    let Some((item, role, checkbox, radios)) = BAR.with(|b| b.borrow().items.get(&id).map(|c| (c.item.clone(), c.role.clone(), c.checkbox, c.radios.clone()))) else { return };
    match role.as_str() {
        "quit" => {
            if !with_app(|a| std::mem::replace(&mut a.quitting, true)) {
                queue(Task::Quit(0));
            }
            return;
        }
        "close" => {
            if let Value::Object(w) = focused_window()
                && let Some(o) = objects::layer_object_id(w).and_then(obj)
                && let Kind::Window(win) = o.kind
            {
                let _ = window_call(&o, win, "close", &[]);
            }
            return;
        }
        "resetzoom" => return set_zoom_level(0.0),
        "zoomin" => return set_zoom_level(ZOOM_LEVEL.with(Cell::get) + 0.5),
        "zoomout" => return set_zoom_level(ZOOM_LEVEL.with(Cell::get) - 0.5),
        // View > Reload does nothing, and says nothing (as webContents.reload(), lib.rs): a compiled page cannot run its
        // modules again, so it keeps its state.
        "reload" | "forcereload" => return,
        "toggledevtools" => {
            note(&format!("the menu role '{role}'"));
            return;
        }
        _ => {}
    }
    let Value::Object(r) = item else { return };
    if checkbox {
        let on = !flag(&item, "checked");
        let _ = objects::set(r, "checked", Value::Bool(on));
        app_menu::set_checked(id, on);
    } else if !radios.is_empty() {
        for other in &radios {
            let on = *other == id;
            if let Some(Value::Object(o)) = BAR.with(|b| b.borrow().items.get(other).map(|c| c.item.clone())) {
                let _ = objects::set(o, "checked", Value::Bool(on));
            }
            app_menu::set_checked(*other, on);
        }
    }
    let click = member(&item, "click");
    if values::callable(&click) {
        let event = plain(&[("triggeredByAccelerator", Value::Bool(by_key)), ("shiftKey", Value::Bool(false)), ("ctrlKey", Value::Bool(false)), ("altKey", Value::Bool(false)), ("metaKey", Value::Bool(false))]);
        call_reported(&click, Some(r), &[item.clone(), focused_window(), event], "a menu item's click");
    }
}

/// webContents' zoom level: the page's zoom is 1.2 to its power.
pub(crate) fn set_zoom_level(level: f64) {
    let level = if level.is_finite() { level.clamp(-8.0, 9.0) } else { 0.0 };
    ZOOM_LEVEL.with(|z| z.set(level));
    dom::set_page_zoom(1.2f64.powf(level) as f32);
}

pub(crate) fn zoom_level() -> f64 {
    ZOOM_LEVEL.with(Cell::get)
}
