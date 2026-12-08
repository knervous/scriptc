//! What a page may read of another origin's answers: fetch()'s request modes and CORS (the Fetch standard, as Chromium
//! applies it), for a page whose layer asks for them ([`Layer::page_rules`](crate::layer::Layer::page_rules)). fetch()
//! and XMLHttpRequest both come through [`carry`]; Node's fetch, in an Electron app's main process, does not.
//!
//! - A cross-origin request carries `Origin`, and its answer is the page's only when Access-Control-Allow-Origin names
//!   that origin or is `*`; with `credentials: "include"` it must name it, beside Access-Control-Allow-Credentials.
//! - A request a form could not send (another method, or a header outside the safelist) asks first, with an OPTIONS
//!   request, whose answer is kept as long as Access-Control-Max-Age says (5 s without one, two hours at most).
//! - Redirects are followed here, one hop at a time, each checked.
//! - The page reads the safelisted response headers and those Access-Control-Expose-Headers names.
//! - `mode: "no-cors"` answers an opaque Response, `mode: "same-origin"` refuses another origin.
//! - No cookies go out or are kept unless the request includes credentials, and then only `SameSite=None; Secure` ones:
//!   to every server the page is another site (net.rs).
//! - With the check off (`checked: false`, Electron's `webSecurity: false`) every server counts as the page's own origin.
//!
//! Nothing else here hands a page another server's bytes: a canvas draws no `<img>` (canvas2d.rs). A `drawImage` would
//! have to keep the canvas of a remote image from being read.
//!
//! Not carried: mixed-content blocking, Private Network Access, Cross-Origin-Resource-Policy.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::modules::{Reply, header_lines};
use crate::net;

pub struct Ask<'a> {
    /// CORS and the modes apply.
    pub checked: bool,
    pub method: &'a str,
    pub headers: &'a [(String, String)],
    pub body: Vec<u8>,
    pub cache: &'a str,
    /// RequestInit's mode, credentials and redirect ("" when not given).
    pub mode: &'a str,
    pub credentials: &'a str,
    pub redirect: &'a str,
}

/// The answer as the page sees it, and the Response's `type` and `redirected`.
pub struct Answer {
    pub reply: Reply,
    pub kind: &'static str,
    pub redirected: bool,
}

/// An origin as the Origin header writes it: a scheme the app serves keeps its host (`app://main`), a file is `null`.
pub fn origin_of(u: &url::Url) -> String {
    match (u.scheme(), u.host_str()) {
        ("http" | "https", _) => u.origin().ascii_serialization(),
        ("file" | "data" | "blob" | "about", _) | (_, None) => "null".into(),
        (scheme, Some(host)) => match u.port() {
            Some(port) => format!("{scheme}://{host}:{port}"),
            None => format!("{scheme}://{host}"),
        },
    }
}

/// The request headers a page cannot set.
pub fn forbidden(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    n.starts_with("proxy-") || n.starts_with("sec-") || matches!(n.as_str(),
        "accept-charset" | "accept-encoding" | "access-control-request-headers" | "access-control-request-method"
        | "access-control-request-private-network" | "connection" | "content-length" | "cookie" | "cookie2" | "date" | "dnt" | "expect" | "host"
        | "keep-alive" | "origin" | "referer" | "set-cookie" | "te" | "trailer" | "transfer-encoding" | "upgrade" | "via")
}

/// A header a form could send too.
fn safelisted(name: &str, value: &str) -> bool {
    let plain = |v: &str| v.len() <= 128 && !v.bytes().any(|b| b == 0x7f || (b < 0x20 && b != b'\t') || b"\"():<>?@[\\]{}".contains(&b));
    match name.to_ascii_lowercase().as_str() {
        "accept" => plain(value),
        "accept-language" | "content-language" => value.len() <= 128 && value.bytes().all(|b| b.is_ascii_alphanumeric() || b" *,-.;=".contains(&b)),
        "content-type" => {
            let essence = value.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
            plain(value) && matches!(essence.as_str(), "application/x-www-form-urlencoded" | "multipart/form-data" | "text/plain")
        }
        "range" => value.strip_prefix("bytes=").and_then(|r| r.split_once('-')).is_some_and(|(a, b)| !a.is_empty() && a.bytes().all(|c| c.is_ascii_digit()) && b.bytes().all(|c| c.is_ascii_digit())),
        _ => false,
    }
}

/// The names a cross-origin request has to ask for, lowercase and sorted.
fn asked_headers(headers: &[(String, String)]) -> Vec<String> {
    let mut names: Vec<String> = headers.iter().filter(|(n, v)| !safelisted(n, v)).map(|(n, _)| n.to_ascii_lowercase()).collect();
    names.sort();
    names.dedup();
    names
}

fn value_of(headers: &[(String, String)], name: &str) -> Option<String> {
    let found: Vec<&str> = headers.iter().filter(|(n, _)| n.eq_ignore_ascii_case(name)).map(|(_, v)| v.trim()).collect();
    (!found.is_empty()).then(|| found.join(", "))
}

fn list_of(headers: &[(String, String)], name: &str) -> Vec<String> {
    value_of(headers, name).map(|v| v.split(',').map(|p| p.trim().to_string()).filter(|p| !p.is_empty()).collect()).unwrap_or_default()
}

/// Whether the answer lets `origin` read it.
fn allowed(headers: &[(String, String)], origin: &str, credentials: bool) -> Result<(), String> {
    match value_of(headers, "access-control-allow-origin") {
        None => return Err("no Access-Control-Allow-Origin header".into()),
        Some(v) if v == "*" && !credentials => return Ok(()),
        Some(v) if v == origin => {}
        Some(v) => return Err(format!("Access-Control-Allow-Origin is '{v}', not '{origin}'")),
    }
    if credentials && value_of(headers, "access-control-allow-credentials").as_deref() != Some("true") {
        return Err("no Access-Control-Allow-Credentials: true".into());
    }
    Ok(())
}

/// What a preflight allowed, until when.
struct Allowance {
    until: Instant,
    methods: Vec<String>,
    headers: Vec<String>,
}

impl Allowance {
    fn covers(&self, method: &str, asked: &[String], credentials: bool) -> Result<(), String> {
        let any = |list: &[String]| !credentials && list.iter().any(|v| v == "*");
        if !matches!(method, "GET" | "HEAD" | "POST") && !self.methods.iter().any(|m| m == method) && !any(&self.methods) {
            return Err(format!("Access-Control-Allow-Methods does not list {method}"));
        }
        // A `*` covers Authorization too, as it still does in Chromium.
        match asked.iter().find(|n| !self.headers.iter().any(|h| h.eq_ignore_ascii_case(n)) && !any(&self.headers)) {
            Some(n) => Err(format!("Access-Control-Allow-Headers does not list {n}")),
            None => Ok(()),
        }
    }
}

static ALLOWANCES: Mutex<Option<HashMap<(String, String, bool), Allowance>>> = Mutex::new(None);

/// Asks the server before a request a form could not send.
fn preflight(u: &url::Url, method: &str, asked: &[String], origin: &str, credentials: bool) -> Result<(), String> {
    let key = (u.to_string(), origin.to_string(), credentials);
    let kept = |map: &HashMap<(String, String, bool), Allowance>| map.get(&key).is_some_and(|a| a.until > Instant::now() && a.covers(method, asked, credentials).is_ok());
    if ALLOWANCES.lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(kept) {
        return Ok(());
    }
    let mut headers = vec![("Accept".to_string(), "*/*".to_string()), ("Origin".into(), origin.into()), ("Access-Control-Request-Method".into(), method.into())];
    if !asked.is_empty() {
        headers.push(("Access-Control-Request-Headers".into(), asked.join(",")));
    }
    let r = net::request_hop("OPTIONS", u.as_str(), &headers, Vec::new(), net::cache_mode("no-store"), false)?;
    if !(200..300).contains(&r.status) {
        return Err(format!("the preflight answered {}", r.status));
    }
    allowed(&r.headers, origin, credentials).map_err(|e| format!("the preflight has {e}"))?;
    let seconds = value_of(&r.headers, "access-control-max-age").and_then(|v| v.parse::<u64>().ok()).unwrap_or(5).min(7200);
    let allowance = Allowance { until: Instant::now() + Duration::from_secs(seconds), methods: list_of(&r.headers, "access-control-allow-methods"), headers: list_of(&r.headers, "access-control-allow-headers") };
    allowance.covers(method, asked, credentials)?;
    ALLOWANCES.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_default().insert(key, allowance);
    Ok(())
}

/// The headers of a cross-origin answer its page may read.
fn exposed(headers: Vec<(String, String)>, credentials: bool) -> Vec<(String, String)> {
    let named = list_of(&headers, "access-control-expose-headers");
    let all = !credentials && named.iter().any(|n| n == "*");
    headers
        .into_iter()
        .filter(|(n, _)| {
            let n = n.to_ascii_lowercase();
            !matches!(n.as_str(), "set-cookie" | "set-cookie2")
                && (all || named.iter().any(|e| e.eq_ignore_ascii_case(&n))
                    || matches!(n.as_str(), "cache-control" | "content-language" | "content-length" | "content-type" | "expires" | "last-modified" | "pragma"))
        })
        .collect()
}

fn opaque(kind: &'static str, url: String) -> Answer {
    Answer { reply: Reply { status: 0, status_text: String::new(), url, headers: String::new(), body: Vec::new() }, kind, redirected: false }
}

/// A page's http(s) request, by the rules above. `page`: the page's URL.
pub fn carry(page: &url::Url, u: &url::Url, ask: Ask) -> Result<Answer, String> {
    let blocked = |why: String| {
        // The reason is the console's in a browser; the page learns only that the fetch failed.
        eprintln!("{}", net::redact(&format!("Access to fetch at '{u}' from origin '{}' has been blocked by CORS policy: {why}", origin_of(page))));
        why
    };
    let own = origin_of(page);
    let mut headers: Vec<(String, String)> = ask.headers.iter().filter(|(n, _)| !forbidden(n)).cloned().collect();
    let (mut url, mut method, mut body) = (u.clone(), ask.method.to_string(), ask.body);
    let mut origin = own.clone();
    let mut crossed = false;
    let mut hops = 0;
    if ask.checked && ask.mode == "no-cors" {
        if !matches!(method.as_str(), "GET" | "HEAD" | "POST") {
            return Err(format!("'{method}' is unsupported in no-cors mode"));
        }
        headers.retain(|(n, v)| safelisted(n, v));
    }
    loop {
        let cross = ask.checked && (origin_of(&url) != own || own == "null");
        if cross && ask.mode == "same-origin" {
            return Err("mode is 'same-origin' and the URL is another origin's".into());
        }
        crossed |= cross;
        let checked = crossed && ask.mode != "no-cors";
        let include = ask.credentials == "include";
        let cookies = include || (ask.credentials != "omit" && !crossed);
        let mut sent = headers.clone();
        if checked || (ask.checked && !matches!(method.as_str(), "GET" | "HEAD")) {
            sent.push(("Origin".into(), origin.clone()));
        }
        if checked {
            let asked = asked_headers(&headers);
            if !asked.is_empty() || !matches!(method.as_str(), "GET" | "HEAD" | "POST") {
                preflight(&url, &method, &asked, &origin, include).map_err(&blocked)?;
            }
        }
        let r = net::request_hop(&method, url.as_str(), &sent, body.clone(), net::cache_mode(ask.cache), cookies)?;
        if checked {
            allowed(&r.headers, &origin, include).map_err(&blocked)?;
        }
        let to = matches!(r.status, 301 | 302 | 303 | 307 | 308).then(|| value_of(&r.headers, "location")).flatten();
        let Some(to) = to else {
            if crossed && ask.mode == "no-cors" {
                return Ok(opaque("opaque", String::new()));
            }
            let headers = if crossed { exposed(r.headers, include) } else { r.headers.into_iter().filter(|(n, _)| !n.eq_ignore_ascii_case("set-cookie")).collect() };
            let reply = Reply { status: r.status, status_text: r.status_text, url: url.to_string().split('#').next().unwrap_or_default().to_string(), headers: header_lines(&headers), body: r.body };
            return Ok(Answer { reply, kind: if crossed { "cors" } else { "basic" }, redirected: hops > 0 });
        };
        match ask.redirect {
            "error" => return Err("redirected, and redirect is 'error'".into()),
            "manual" => return Ok(opaque("opaqueredirect", url.to_string())),
            _ => {}
        }
        hops += 1;
        let next = url.join(&to).map_err(|e| format!("redirected to an invalid URL ({e})"))?;
        if hops > 20 || !matches!(next.scheme(), "http" | "https") {
            return Err(if hops > 20 { "too many redirects".into() } else { format!("redirected to a {}: URL", next.scheme()) });
        }
        if next.origin() != url.origin() {
            // The request now speaks for no one origin: another site sent it on.
            if cross {
                origin = "null".into();
            }
            headers.retain(|(n, _)| !n.eq_ignore_ascii_case("authorization"));
        }
        if (matches!(r.status, 301 | 302) && method == "POST") || (r.status == 303 && !matches!(method.as_str(), "GET" | "HEAD")) {
            method = "GET".into();
            body.clear();
            headers.retain(|(n, _)| !n.to_ascii_lowercase().starts_with("content-"));
        }
        url = next;
    }
}
