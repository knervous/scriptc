//! DOMMatrix, DOMMatrixReadOnly, DOMPoint and DOMPointReadOnly (Geometry Interfaces Module Level 1), host builtins
//! beside URL (objects.rs holds them as `Kind::Matrix` and `Kind::Point`).
//!
//! A matrix is 16 f64s in the interface's order, `m11 m12 m13 m14 m21 ... m44` (`toFloat64Array`'s), with the
//! 2D flag: `m[4 * (c - 1) + (r - 1)]` is `mcr`, so `a b c d e f` are `m[0] m[1] m[4] m[5] m[12] m[13]`, and a point
//! transforms as the column vector `out[r] = sum over c of m[4c + r] * p[c]`.
//!
//! - **Strings** (`new DOMMatrix(text)`, `setMatrixValue`) parse as a CSS `<transform-list>` or `none`: the transform
//!   functions of CSS Transforms 1 and 2 in absolute units, a relative length (`em`, `%`, `vw`) a SyntaxError as in a
//!   browser. `calc()` is refused, not guessed.
//! - **Angles** turn into sines and cosines as Chrome's do (`gfx::SinCosDegrees`): a multiple of 90 degrees is exact.
//! - **Numbers** in `toString` are ECMAScript's Number::toString (`js_number`), not Rust's.

use std::cell::RefCell;
use std::rc::Rc;

use crate::abi;
use crate::objects::{self, Value};
use crate::values;

const IDENTITY: [f64; 16] = [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1.];

#[derive(Clone, Copy, Debug)]
pub struct Matrix {
    pub m: [f64; 16],
    pub is_2d: bool,
    /// A DOMMatrixReadOnly: no setters and no Self methods.
    pub read_only: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct Point {
    pub p: [f64; 4],
    /// A DOMPointReadOnly.
    pub read_only: bool,
}

impl Matrix {
    fn new(m: [f64; 16], is_2d: bool) -> Matrix {
        Matrix { m, is_2d, read_only: false }
    }
    fn identity() -> Matrix {
        Matrix::new(IDENTITY, true)
    }
}

/// `a * b`: b applied first, then a (a post-multiplied by b, the spec's "post-multiply").
fn mul(a: &[f64; 16], b: &[f64; 16]) -> [f64; 16] {
    let mut out = [0.0; 16];
    for col in 0..4 {
        for row in 0..4 {
            out[4 * col + row] = (0..4).map(|k| a[4 * k + row] * b[4 * col + k]).sum();
        }
    }
    out
}

fn translation(x: f64, y: f64, z: f64) -> [f64; 16] {
    let mut m = IDENTITY;
    m[12] = x;
    m[13] = y;
    m[14] = z;
    m
}

fn scaling(x: f64, y: f64, z: f64) -> [f64; 16] {
    let mut m = IDENTITY;
    m[0] = x;
    m[5] = y;
    m[10] = z;
    m
}

/// Chrome's `SinCosDegrees`: exact for a multiple of 90 degrees, otherwise of the angle reduced modulo 360.
fn sin_cos_degrees(degrees: f64) -> (f64, f64) {
    let quarters = degrees / 90.0;
    if quarters.is_finite() && quarters == quarters.trunc() && quarters.abs() < 2_147_483_647.0 {
        return [(0.0, 1.0), (1.0, 0.0), (0.0, -1.0), (-1.0, 0.0)][(quarters as i64).rem_euclid(4) as usize];
    }
    let radians = (degrees % 360.0) * (std::f64::consts::PI / 180.0);
    (radians.sin(), radians.cos())
}

/// A rotation of `degrees` about the axis (x, y, z) (normalized; none for the zero vector), as CSS's rotate3d.
fn rotation(x: f64, y: f64, z: f64, degrees: f64) -> [f64; 16] {
    let length = (x * x + y * y + z * z).sqrt();
    if length == 0.0 || !length.is_finite() {
        return IDENTITY;
    }
    let (x, y, z) = (x / length, y / length, z / length);
    let (s, c) = sin_cos_degrees(degrees);
    let mut m = IDENTITY;
    if x == 0.0 && y == 0.0 {
        let s = if z > 0.0 { s } else { -s };
        m[0] = c;
        m[1] = s;
        m[4] = -s;
        m[5] = c;
    } else if y == 0.0 && z == 0.0 {
        let s = if x > 0.0 { s } else { -s };
        m[5] = c;
        m[6] = s;
        m[9] = -s;
        m[10] = c;
    } else if x == 0.0 && z == 0.0 {
        let s = if y > 0.0 { s } else { -s };
        m[0] = c;
        m[2] = -s;
        m[8] = s;
        m[10] = c;
    } else {
        let t = 1.0 - c;
        m[0] = t * x * x + c;
        m[1] = t * x * y + s * z;
        m[2] = t * x * z - s * y;
        m[4] = t * x * y - s * z;
        m[5] = t * y * y + c;
        m[6] = t * y * z + s * x;
        m[8] = t * x * z + s * y;
        m[9] = t * y * z - s * x;
        m[10] = t * z * z + c;
    }
    m
}

fn skewing(x_degrees: f64, y_degrees: f64) -> [f64; 16] {
    let tan = |d: f64| (d * (std::f64::consts::PI / 180.0)).tan();
    let mut m = IDENTITY;
    m[4] = tan(x_degrees);
    m[1] = tan(y_degrees);
    m
}

/// The inverse, or None when the matrix is not invertible (or not finite).
fn invert(matrix: &Matrix) -> Option<[f64; 16]> {
    let m = &matrix.m;
    if matrix.is_2d {
        let (a, b, c, d, e, f) = (m[0], m[1], m[4], m[5], m[12], m[13]);
        let det = a * d - b * c;
        if det == 0.0 || !det.is_finite() {
            return None;
        }
        let mut out = IDENTITY;
        out[0] = d / det;
        out[1] = -b / det;
        out[4] = -c / det;
        out[5] = a / det;
        out[12] = (c * f - d * e) / det;
        out[13] = (b * e - a * f) / det;
        return out.iter().all(|v| v.is_finite()).then_some(out);
    }
    let (a00, a01, a02, a03) = (m[0], m[1], m[2], m[3]);
    let (a10, a11, a12, a13) = (m[4], m[5], m[6], m[7]);
    let (a20, a21, a22, a23) = (m[8], m[9], m[10], m[11]);
    let (a30, a31, a32, a33) = (m[12], m[13], m[14], m[15]);
    let b00 = a00 * a11 - a01 * a10;
    let b01 = a00 * a12 - a02 * a10;
    let b02 = a00 * a13 - a03 * a10;
    let b03 = a01 * a12 - a02 * a11;
    let b04 = a01 * a13 - a03 * a11;
    let b05 = a02 * a13 - a03 * a12;
    let b06 = a20 * a31 - a21 * a30;
    let b07 = a20 * a32 - a22 * a30;
    let b08 = a20 * a33 - a23 * a30;
    let b09 = a21 * a32 - a22 * a31;
    let b10 = a21 * a33 - a23 * a31;
    let b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if det == 0.0 || !det.is_finite() {
        return None;
    }
    let inv = 1.0 / det;
    let out = [
        (a11 * b11 - a12 * b10 + a13 * b09) * inv,
        (a02 * b10 - a01 * b11 - a03 * b09) * inv,
        (a31 * b05 - a32 * b04 + a33 * b03) * inv,
        (a22 * b04 - a21 * b05 - a23 * b03) * inv,
        (a12 * b08 - a10 * b11 - a13 * b07) * inv,
        (a00 * b11 - a02 * b08 + a03 * b07) * inv,
        (a32 * b02 - a30 * b05 - a33 * b01) * inv,
        (a20 * b05 - a22 * b02 + a23 * b01) * inv,
        (a10 * b10 - a11 * b08 + a13 * b06) * inv,
        (a01 * b08 - a00 * b10 - a03 * b06) * inv,
        (a30 * b04 - a31 * b02 + a33 * b00) * inv,
        (a21 * b02 - a20 * b04 - a23 * b00) * inv,
        (a11 * b07 - a10 * b09 - a12 * b06) * inv,
        (a00 * b09 - a01 * b07 + a02 * b06) * inv,
        (a31 * b01 - a30 * b03 - a32 * b00) * inv,
        (a20 * b03 - a21 * b01 + a22 * b00) * inv,
    ];
    out.iter().all(|v| v.is_finite()).then_some(out)
}

// ---------------------------------------------------------------------------------------------------------------
// Values in and out.

/// ECMAScript ToNumber for the values the host sees (an object is NaN: it has no valueOf here).
pub fn to_number(v: &Value) -> f64 {
    match v {
        Value::Number(n) => *n,
        Value::Bool(b) => f64::from(u8::from(*b)),
        Value::Null => 0.0,
        Value::Str(s) => string_to_number(s),
        _ => f64::NAN,
    }
}

fn string_to_number(s: &str) -> f64 {
    let t = s.trim();
    if t.is_empty() {
        return 0.0;
    }
    match t {
        "Infinity" | "+Infinity" => return f64::INFINITY,
        "-Infinity" => return f64::NEG_INFINITY,
        _ => {}
    }
    if let Some(hex) = t.strip_prefix("0x").or_else(|| t.strip_prefix("0X")) {
        return u64::from_str_radix(hex, 16).map_or(f64::NAN, |v| v as f64);
    }
    if t.chars().any(|c| c.is_ascii_alphabetic() && c != 'e' && c != 'E') {
        return f64::NAN;
    }
    t.parse::<f64>().unwrap_or(f64::NAN)
}

/// An optional argument: None when missing or undefined (WebIDL's "not present").
fn opt(args: &[Value], i: usize) -> Option<f64> {
    match args.get(i) {
        None | Some(Value::Undefined) => None,
        Some(v) => Some(to_number(v)),
    }
}

fn arg(args: &[Value], i: usize, default: f64) -> f64 {
    opt(args, i).unwrap_or(default)
}

/// ECMAScript ToBoolean.
fn truthy(v: &Value) -> bool {
    match v {
        Value::Undefined | Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => *n != 0.0 && !n.is_nan(),
        Value::Str(s) => !s.is_empty(),
        _ => true,
    }
}

fn type_error(message: &str) -> String {
    abi::throw(values::new_error("TypeError", message))
}

/// A DOMException of `name` (the host's DOMExceptions are Errors so named).
fn dom_exception(name: &str, message: &str) -> String {
    abi::throw(values::new_error(name, message))
}

/// ECMAScript's Number::toString(10).
pub fn js_number(n: f64) -> String {
    if n.is_nan() {
        return "NaN".into();
    }
    if n == 0.0 {
        return "0".into();
    }
    if n.is_infinite() {
        return if n > 0.0 { "Infinity" } else { "-Infinity" }.into();
    }
    let sign = if n < 0.0 { "-" } else { "" };
    let shortest = format!("{:e}", n.abs());
    let (mantissa, exponent) = shortest.split_once('e').unwrap_or((&shortest, "0"));
    let exponent: i32 = exponent.parse().unwrap_or(0);
    let digits: String = mantissa.chars().filter(|c| *c != '.').collect();
    let k = digits.len() as i32;
    let point = exponent + 1;
    let body = if k <= point && point <= 21 {
        format!("{digits}{}", "0".repeat((point - k) as usize))
    } else if 0 < point && point <= 21 {
        format!("{}.{}", &digits[..point as usize], &digits[point as usize..])
    } else if -6 < point && point <= 0 {
        format!("0.{}{digits}", "0".repeat((-point) as usize))
    } else {
        let e = point - 1;
        let e = if e >= 0 { format!("+{e}") } else { e.to_string() };
        if k == 1 { format!("{digits}e{e}") } else { format!("{}.{}e{e}", &digits[..1], &digits[1..]) }
    };
    format!("{sign}{body}")
}

/// The stringifier: `matrix(a, b, c, d, e, f)` or `matrix3d(m11, ..., m44)`; an InvalidStateError when a value is not
/// finite.
pub fn matrix_string(m: &Matrix) -> Result<String, String> {
    matrix_text(m).ok_or_else(|| dom_exception("InvalidStateError", "Cannot stringify a matrix with a non-finite value"))
}

/// The stringifier's text, None (nothing thrown) when a value is not finite.
pub fn matrix_text(m: &Matrix) -> Option<String> {
    if !m.m.iter().all(|v| v.is_finite()) {
        return None;
    }
    let list = |values: &[f64]| values.iter().map(|v| js_number(*v)).collect::<Vec<_>>().join(", ");
    Some(if m.is_2d {
        format!("matrix({})", list(&[m.m[0], m.m[1], m.m[4], m.m[5], m.m[12], m.m[13]]))
    } else {
        format!("matrix3d({})", list(&m.m))
    })
}

/// The members a..f and m11..m44, by index into `m`.
fn member_index(name: &str) -> Option<usize> {
    Some(match name {
        "a" | "m11" => 0,
        "b" | "m12" => 1,
        "c" | "m21" => 4,
        "d" | "m22" => 5,
        "e" | "m41" => 12,
        "f" | "m42" => 13,
        _ => {
            let b = name.as_bytes();
            if b.len() != 3 || b[0] != b'm' || !(b'1'..=b'4').contains(&b[1]) || !(b'1'..=b'4').contains(&b[2]) {
                return None;
            }
            4 * usize::from(b[1] - b'1') + usize::from(b[2] - b'1')
        }
    })
}

const MATRIX_MEMBERS: [&str; 24] = [
    "a", "b", "c", "d", "e", "f", "m11", "m12", "m13", "m14", "m21", "m22", "m23", "m24", "m31", "m32", "m33", "m34", "m41",
    "m42", "m43", "m44", "is2D", "isIdentity",
];

fn is_identity(m: &Matrix) -> bool {
    m.m == IDENTITY
}

pub fn matrix_get(m: &Matrix, name: &str) -> Option<Value> {
    if let Some(i) = member_index(name) {
        return Some(Value::Number(m.m[i]));
    }
    match name {
        "is2D" => Some(Value::Bool(m.is_2d)),
        "isIdentity" => Some(Value::Bool(is_identity(m))),
        _ => None,
    }
}

const READ_ONLY_METHODS: &[&str] = &[
    "translate", "scale", "scaleNonUniform", "scale3d", "rotate", "rotateFromVector", "rotateAxisAngle", "skewX", "skewY",
    "multiply", "flipX", "flipY", "inverse", "transformPoint", "toFloat32Array", "toFloat64Array", "toJSON", "toString",
];
const SELF_METHODS: &[&str] = &[
    "multiplySelf", "preMultiplySelf", "translateSelf", "scaleSelf", "scale3dSelf", "rotateSelf", "rotateFromVectorSelf",
    "rotateAxisAngleSelf", "skewXSelf", "skewYSelf", "invertSelf", "setMatrixValue",
];

pub fn matrix_has_method(m: &Matrix, name: &str) -> bool {
    READ_ONLY_METHODS.contains(&name) || (!m.read_only && SELF_METHODS.contains(&name))
}

/// A member's setter (DOMMatrix only): the 2D flag clears when a 3D member leaves its identity value.
pub fn matrix_set(m: &mut Matrix, name: &str, value: &Value) -> Result<(), String> {
    let Some(i) = member_index(name) else {
        return Err(format!("DOMMatrix.{name} cannot be set natively"));
    };
    if m.read_only {
        return Err(type_error(&format!("Cannot set property {name} of [object DOMMatrixReadOnly] which has only a getter")));
    }
    let v = to_number(value);
    m.m[i] = v;
    let identity_value = if i == 10 || i == 15 { 1.0 } else { 0.0 };
    if ![0, 1, 4, 5, 12, 13].contains(&i) && v != identity_value {
        m.is_2d = false;
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------------------------
// The operations (the Self forms; the read-only ones run them on a copy).

fn translate_self(m: &mut Matrix, x: f64, y: f64, z: f64) {
    m.m = mul(&m.m, &translation(x, y, z));
    if z != 0.0 {
        m.is_2d = false;
    }
}

fn scale_self(m: &mut Matrix, args: &[Value]) {
    let sx = arg(args, 0, 1.0);
    let sy = opt(args, 1).unwrap_or(sx);
    let sz = arg(args, 2, 1.0);
    let (ox, oy, oz) = (arg(args, 3, 0.0), arg(args, 4, 0.0), arg(args, 5, 0.0));
    translate_self(m, ox, oy, oz);
    m.m = mul(&m.m, &scaling(sx, sy, sz));
    translate_self(m, -ox, -oy, -oz);
    if sz != 1.0 || oz != 0.0 {
        m.is_2d = false;
    }
}

fn scale3d_self(m: &mut Matrix, args: &[Value]) {
    let s = arg(args, 0, 1.0);
    let (ox, oy, oz) = (arg(args, 1, 0.0), arg(args, 2, 0.0), arg(args, 3, 0.0));
    translate_self(m, ox, oy, oz);
    m.m = mul(&m.m, &scaling(s, s, s));
    translate_self(m, -ox, -oy, -oz);
    if s != 1.0 {
        m.is_2d = false;
    }
}

fn rotate_self(m: &mut Matrix, args: &[Value]) {
    let (mut rx, mut ry, mut rz) = (arg(args, 0, 0.0), opt(args, 1), opt(args, 2));
    if ry.is_none() && rz.is_none() {
        rz = Some(rx);
        rx = 0.0;
        ry = Some(0.0);
    }
    let (ry, rz) = (ry.unwrap_or(0.0), rz.unwrap_or(0.0));
    if rx != 0.0 || ry != 0.0 {
        m.is_2d = false;
    }
    m.m = mul(&m.m, &rotation(0.0, 0.0, 1.0, rz));
    m.m = mul(&m.m, &rotation(0.0, 1.0, 0.0, ry));
    m.m = mul(&m.m, &rotation(1.0, 0.0, 0.0, rx));
}

fn rotate_from_vector_self(m: &mut Matrix, args: &[Value]) {
    let (x, y) = (arg(args, 0, 0.0), arg(args, 1, 0.0));
    let degrees = if x == 0.0 && y == 0.0 { 0.0 } else { y.atan2(x).to_degrees() };
    m.m = mul(&m.m, &rotation(0.0, 0.0, 1.0, degrees));
}

fn rotate_axis_angle_self(m: &mut Matrix, args: &[Value]) {
    let (x, y, z, angle) = (arg(args, 0, 0.0), arg(args, 1, 0.0), arg(args, 2, 0.0), arg(args, 3, 0.0));
    m.m = mul(&m.m, &rotation(x, y, z, angle));
    if x != 0.0 || y != 0.0 {
        m.is_2d = false;
    }
}

fn invert_self(m: &mut Matrix) {
    match invert(m) {
        Some(inverse) => m.m = inverse,
        None => {
            m.m = [f64::NAN; 16];
            m.is_2d = false;
        }
    }
}

/// A DOMMatrixInit read from `v` and validated and fixed up (Geometry 1, 6.4): a DOMMatrix or a dictionary.
fn matrix_from_init(v: Option<&Value>) -> Result<Matrix, String> {
    let r = match v {
        None | Some(Value::Undefined | Value::Null) => return Ok(Matrix::identity()),
        Some(Value::Object(r)) => *r,
        Some(_) => return Err(type_error("The provided value is not of type 'DOMMatrixInit'")),
    };
    if let Some(m) = objects::matrix_of(r) {
        return Ok(Matrix { read_only: false, ..m });
    }
    let member = |key: &str| -> Result<Option<f64>, String> {
        match objects::get(r, key)? {
            Value::Undefined => Ok(None),
            v => Ok(Some(to_number(&v))),
        }
    };
    let mut m = IDENTITY;
    for (letter, long, i) in [("a", "m11", 0), ("b", "m12", 1), ("c", "m21", 4), ("d", "m22", 5), ("e", "m41", 12), ("f", "m42", 13)] {
        let (x, y) = (member(letter)?, member(long)?);
        if let (Some(x), Some(y)) = (x, y)
            && !(x == y || (x.is_nan() && y.is_nan()))
        {
            return Err(type_error(&format!("The '{letter}' property should equal the '{long}' property")));
        }
        if let Some(v) = y.or(x) {
            m[i] = v;
        }
    }
    let mut three_d = false;
    for (key, i) in [("m13", 2), ("m14", 3), ("m23", 6), ("m24", 7), ("m31", 8), ("m32", 9), ("m33", 10), ("m34", 11), ("m43", 14), ("m44", 15)] {
        if let Some(v) = member(key)? {
            m[i] = v;
            if v != if i == 10 || i == 15 { 1.0 } else { 0.0 } {
                three_d = true;
            }
        }
    }
    let is_2d = match objects::get(r, "is2D")? {
        Value::Undefined => !three_d,
        flag => {
            let flag = truthy(&flag);
            if flag && three_d {
                return Err(type_error("The is2D member is set to true but the input matrix is a 3d matrix"));
            }
            flag
        }
    };
    Ok(Matrix::new(m, is_2d))
}

/// A DOMMatrixInit (a DOMMatrix or a dictionary, absent for the identity), validated and fixed up: what drawable.rs
/// takes as a canvas child's transform.
pub fn matrix_from_value(v: Option<&Value>) -> Result<Matrix, String> {
    matrix_from_init(v)
}

/// A DOMPointInit read from `v`: a DOMPoint or a dictionary (x, y, z 0 and w 1 when absent).
fn point_from_init(v: Option<&Value>) -> Result<[f64; 4], String> {
    let r = match v {
        None | Some(Value::Undefined | Value::Null) => return Ok([0.0, 0.0, 0.0, 1.0]),
        Some(Value::Object(r)) => *r,
        Some(_) => return Err(type_error("The provided value is not of type 'DOMPointInit'")),
    };
    if let Some(p) = objects::point_of(r) {
        return Ok(p.p);
    }
    let mut p = [0.0, 0.0, 0.0, 1.0];
    for (i, key) in ["x", "y", "z", "w"].into_iter().enumerate() {
        match objects::get(r, key)? {
            Value::Undefined => {}
            v => p[i] = to_number(&v),
        }
    }
    Ok(p)
}

fn transform(m: &[f64; 16], p: &[f64; 4]) -> [f64; 4] {
    let mut out = [0.0; 4];
    for (row, o) in out.iter_mut().enumerate() {
        *o = (0..4).map(|c| m[4 * c + row] * p[c]).sum();
    }
    out
}

fn float_array(m: &[f64; 16], name: &str) -> Result<Value, String> {
    let elem = values::typed_array_elem(name).ok_or("no typed array")?;
    let bytes: Vec<u8> = if name == "Float32Array" {
        m.iter().flat_map(|v| (*v as f32).to_le_bytes()).collect()
    } else {
        m.iter().flat_map(|v| v.to_le_bytes()).collect()
    };
    Ok(values::new_bytes(elem, bytes))
}

fn matrix_json(m: &Matrix) -> Result<Value, String> {
    let json = values::new_object();
    let Value::Object(r) = json else { unreachable!() };
    for name in MATRIX_MEMBERS {
        values::set(r, name, matrix_get(m, name).unwrap_or(Value::Undefined))?;
    }
    Ok(json)
}

/// A method of a DOMMatrix or DOMMatrixReadOnly (`obj` is the receiver, returned by the Self forms).
pub fn matrix_call(cell: &Rc<RefCell<Matrix>>, obj: u64, name: &str, args: &[Value]) -> Result<Value, String> {
    let current = *cell.borrow();
    if SELF_METHODS.contains(&name) {
        if current.read_only {
            return Err(format!("{name} is not a function"));
        }
        let mut m = current;
        self_op(&mut m, name, args)?;
        *cell.borrow_mut() = m;
        return Ok(Value::Object(obj));
    }
    let mut copy = Matrix { read_only: false, ..current };
    let op = match name {
        "translate" => "translateSelf",
        "scale" => "scaleSelf",
        "scale3d" => "scale3dSelf",
        "rotate" => "rotateSelf",
        "rotateFromVector" => "rotateFromVectorSelf",
        "rotateAxisAngle" => "rotateAxisAngleSelf",
        "skewX" => "skewXSelf",
        "skewY" => "skewYSelf",
        "multiply" => "multiplySelf",
        "inverse" => "invertSelf",
        "scaleNonUniform" => {
            copy.m = mul(&copy.m, &scaling(arg(args, 0, 1.0), arg(args, 1, 1.0), 1.0));
            return Ok(objects::new_matrix(copy));
        }
        "flipX" | "flipY" => {
            let flip = if name == "flipX" { scaling(-1.0, 1.0, 1.0) } else { scaling(1.0, -1.0, 1.0) };
            copy.m = mul(&copy.m, &flip);
            return Ok(objects::new_matrix(copy));
        }
        "transformPoint" => {
            let p = point_from_init(args.first())?;
            return Ok(objects::new_point(Point { p: transform(&current.m, &p), read_only: false }));
        }
        "toFloat32Array" | "toFloat64Array" => return float_array(&current.m, if name == "toFloat32Array" { "Float32Array" } else { "Float64Array" }),
        "toJSON" => return matrix_json(&current),
        "toString" => return matrix_string(&current).map(Value::Str),
        _ => return Err(format!("{name} is not a function")),
    };
    self_op(&mut copy, op, args)?;
    Ok(objects::new_matrix(copy))
}

fn self_op(m: &mut Matrix, name: &str, args: &[Value]) -> Result<(), String> {
    match name {
        "multiplySelf" | "preMultiplySelf" => {
            let other = matrix_from_init(args.first())?;
            m.m = if name == "multiplySelf" { mul(&m.m, &other.m) } else { mul(&other.m, &m.m) };
            m.is_2d &= other.is_2d;
        }
        "translateSelf" => translate_self(m, arg(args, 0, 0.0), arg(args, 1, 0.0), arg(args, 2, 0.0)),
        "scaleSelf" => scale_self(m, args),
        "scale3dSelf" => scale3d_self(m, args),
        "rotateSelf" => rotate_self(m, args),
        "rotateFromVectorSelf" => rotate_from_vector_self(m, args),
        "rotateAxisAngleSelf" => rotate_axis_angle_self(m, args),
        "skewXSelf" => m.m = mul(&m.m, &skewing(arg(args, 0, 0.0), 0.0)),
        "skewYSelf" => m.m = mul(&m.m, &skewing(0.0, arg(args, 0, 0.0))),
        "invertSelf" => invert_self(m),
        "setMatrixValue" => {
            let text = match args.first() {
                Some(Value::Str(s)) => s.clone(),
                Some(v) => objects::to_display(v),
                None => "undefined".into(),
            };
            let (matrix, is_2d) = parse_transform_list(&text)?;
            m.m = matrix;
            m.is_2d = is_2d;
        }
        _ => return Err(format!("{name} is not a function")),
    }
    Ok(())
}

/// `new DOMMatrix(init)` / `new DOMMatrixReadOnly(init)`: nothing, a CSS transform list, or 6 or 16 numbers.
pub fn construct_matrix(read_only: bool, args: &[Value]) -> Result<Value, String> {
    let mut m = match args.first() {
        None | Some(Value::Undefined) => Matrix::identity(),
        Some(Value::Str(s)) => {
            let (m, is_2d) = parse_transform_list(s)?;
            Matrix::new(m, is_2d)
        }
        Some(Value::Object(r)) if values::is_array(*r) || values::bytes_of(*r).is_some() => {
            let numbers = sequence(*r)?;
            match numbers.len() {
                6 => {
                    let mut m = IDENTITY;
                    for (i, v) in [0, 1, 4, 5, 12, 13].into_iter().zip(numbers) {
                        m[i] = v;
                    }
                    Matrix::new(m, true)
                }
                16 => Matrix::new(numbers.try_into().unwrap_or(IDENTITY), false),
                n => return Err(type_error(&format!("The sequence must contain 6 elements for a 2D matrix or 16 elements for a 3D matrix (it has {n})"))),
            }
        }
        // A matrix is not a sequence: WebIDL stringifies it, and its string parses back to it.
        Some(Value::Object(r)) if objects::matrix_of(*r).is_some() => {
            let source = objects::matrix_of(*r).unwrap_or(Matrix::identity());
            matrix_string(&source)?;
            Matrix::new(source.m, source.is_2d)
        }
        Some(v) => {
            let (m, is_2d) = parse_transform_list(&objects::to_display(v))?;
            Matrix::new(m, is_2d)
        }
    };
    m.read_only = read_only;
    Ok(objects::new_matrix(m))
}

/// The numbers of an array or typed array, each through ToNumber.
fn sequence(r: u64) -> Result<Vec<f64>, String> {
    if let Some((elem, bytes)) = values::bytes_of(r) {
        return Ok(values::typed_array_numbers(elem, &bytes));
    }
    let len = match objects::get(r, "length")? {
        Value::Number(n) => n as usize,
        _ => 0,
    };
    (0..len).map(|i| objects::get(r, &i.to_string()).map(|v| to_number(&v))).collect()
}

/// `DOMMatrix.fromMatrix`, `fromFloat32Array`, `fromFloat64Array` (and the read-only interface's).
pub fn matrix_static(read_only: bool, name: &str, args: &[Value]) -> Result<Value, String> {
    let mut m = match name {
        "fromMatrix" => matrix_from_init(args.first())?,
        "fromFloat32Array" | "fromFloat64Array" => {
            let Some(Value::Object(r)) = args.first() else { return Err(type_error(&format!("{name}: the argument is not a typed array"))) };
            let Some((_, _)) = values::bytes_of(*r) else { return Err(type_error(&format!("{name}: the argument is not a typed array"))) };
            let numbers = sequence(*r)?;
            match numbers.len() {
                6 => {
                    let mut m = IDENTITY;
                    for (i, v) in [0, 1, 4, 5, 12, 13].into_iter().zip(numbers) {
                        m[i] = v;
                    }
                    Matrix::new(m, true)
                }
                16 => Matrix::new(numbers.try_into().unwrap_or(IDENTITY), false),
                n => return Err(type_error(&format!("{name}: the array must have 6 or 16 elements (it has {n})"))),
            }
        }
        _ => return Err(format!("{name} is not a function")),
    };
    m.read_only = read_only;
    Ok(objects::new_matrix(m))
}

pub const MATRIX_STATICS: &[&str] = &["fromMatrix", "fromFloat32Array", "fromFloat64Array"];

// ---------------------------------------------------------------------------------------------------------------
// DOMPoint.

pub fn point_get(p: &Point, name: &str) -> Option<Value> {
    let i = ["x", "y", "z", "w"].iter().position(|k| *k == name)?;
    Some(Value::Number(p.p[i]))
}

pub fn point_set(p: &mut Point, name: &str, value: &Value) -> Result<(), String> {
    let Some(i) = ["x", "y", "z", "w"].iter().position(|k| *k == name) else {
        return Err(format!("DOMPoint.{name} cannot be set natively"));
    };
    if p.read_only {
        return Err(type_error(&format!("Cannot set property {name} of [object DOMPointReadOnly] which has only a getter")));
    }
    p.p[i] = to_number(value);
    Ok(())
}

pub fn point_has_method(name: &str) -> bool {
    matches!(name, "matrixTransform" | "toJSON")
}

pub fn point_call(p: &Point, name: &str, args: &[Value]) -> Result<Value, String> {
    match name {
        "matrixTransform" => {
            let m = matrix_from_init(args.first())?;
            Ok(objects::new_point(Point { p: transform(&m.m, &p.p), read_only: false }))
        }
        "toJSON" => {
            let json = values::new_object();
            let Value::Object(r) = json else { unreachable!() };
            for (i, key) in ["x", "y", "z", "w"].into_iter().enumerate() {
                values::set(r, key, Value::Number(p.p[i]))?;
            }
            Ok(json)
        }
        _ => Err(format!("{name} is not a function")),
    }
}

pub fn construct_point(read_only: bool, args: &[Value]) -> Result<Value, String> {
    let p = [arg(args, 0, 0.0), arg(args, 1, 0.0), arg(args, 2, 0.0), arg(args, 3, 1.0)];
    Ok(objects::new_point(Point { p, read_only }))
}

/// `DOMPoint.fromPoint` (and the read-only interface's).
pub fn point_static(read_only: bool, name: &str, args: &[Value]) -> Result<Value, String> {
    match name {
        "fromPoint" => Ok(objects::new_point(Point { p: point_from_init(args.first())?, read_only })),
        _ => Err(format!("{name} is not a function")),
    }
}

// ---------------------------------------------------------------------------------------------------------------
// CSS transform lists.

enum Arg {
    Number(f64),
    Dimension(f64, String),
    Percentage(f64),
    Ident(String),
}

fn syntax(text: &str) -> String {
    dom_exception("SyntaxError", &format!("Failed to parse '{text}'."))
}

/// `text` as a `<transform-list>` or `none`: the matrix the list composes, and whether every function was 2D.
pub fn parse_transform_list(text: &str) -> Result<([f64; 16], bool), String> {
    let trimmed = text.trim_matches(|c: char| c.is_ascii_whitespace());
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("none") {
        return Ok((IDENTITY, true));
    }
    let bytes = trimmed.as_bytes();
    let mut i = 0;
    let mut matrix = IDENTITY;
    let mut is_2d = true;
    while i < bytes.len() {
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i == bytes.len() {
            break;
        }
        let start = i;
        while i < bytes.len() && (bytes[i].is_ascii_alphanumeric() || bytes[i] == b'-') {
            i += 1;
        }
        if i == start || i >= bytes.len() || bytes[i] != b'(' {
            return Err(syntax(text));
        }
        let function = trimmed[start..i].to_ascii_lowercase();
        i += 1;
        let close = trimmed[i..].find(')').map(|p| i + p).ok_or_else(|| syntax(text))?;
        let inner = &trimmed[i..close];
        if inner.contains('(') {
            return Err(format!("DOMMatrix: '{text}' has a function inside a transform function (calc() and the like are not parsed natively)"));
        }
        let args = inner.split(',').map(|a| parse_arg(a.trim_matches(|c: char| c.is_ascii_whitespace()))).collect::<Option<Vec<Arg>>>().ok_or_else(|| syntax(text))?;
        let (m, two_d) = transform_function(&function, &args).ok_or_else(|| syntax(text))?;
        matrix = mul(&matrix, &m);
        is_2d &= two_d;
        i = close + 1;
    }
    Ok((matrix, is_2d))
}

fn parse_arg(text: &str) -> Option<Arg> {
    let b = text.as_bytes();
    if b.is_empty() {
        return None;
    }
    if b[0].is_ascii_alphabetic() {
        return text.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-').then(|| Arg::Ident(text.to_ascii_lowercase()));
    }
    let mut i = 0;
    if b[i] == b'+' || b[i] == b'-' {
        i += 1;
    }
    let digits = |i: &mut usize| {
        let s = *i;
        while *i < b.len() && b[*i].is_ascii_digit() {
            *i += 1;
        }
        *i > s
    };
    let whole = digits(&mut i);
    let mut fraction = false;
    if i < b.len() && b[i] == b'.' {
        i += 1;
        fraction = digits(&mut i);
        if !fraction {
            return None;
        }
    }
    if !whole && !fraction {
        return None;
    }
    if i < b.len() && (b[i] == b'e' || b[i] == b'E') {
        let mut j = i + 1;
        if j < b.len() && (b[j] == b'+' || b[j] == b'-') {
            j += 1;
        }
        if j < b.len() && b[j].is_ascii_digit() {
            i = j;
            digits(&mut i);
        }
    }
    let value: f64 = text[..i].parse().ok()?;
    let unit = &text[i..];
    if unit.is_empty() {
        Some(Arg::Number(value))
    } else if unit == "%" {
        Some(Arg::Percentage(value))
    } else if unit.bytes().all(|c| c.is_ascii_alphabetic()) {
        Some(Arg::Dimension(value, unit.to_ascii_lowercase()))
    } else {
        None
    }
}

/// An absolute length in px; a unitless zero is one too. A relative length (em, %, vw) is not.
fn length(a: &Arg) -> Option<f64> {
    match a {
        Arg::Number(v) if *v == 0.0 => Some(0.0),
        Arg::Dimension(v, unit) => Some(
            v * match unit.as_str() {
                "px" => 1.0,
                "in" => 96.0,
                "cm" => 96.0 / 2.54,
                "mm" => 96.0 / 25.4,
                "q" => 96.0 / 101.6,
                "pt" => 96.0 / 72.0,
                "pc" => 16.0,
                _ => return None,
            },
        ),
        _ => None,
    }
}

/// An angle in degrees; a unitless zero is one too.
fn angle(a: &Arg) -> Option<f64> {
    match a {
        Arg::Number(v) if *v == 0.0 => Some(0.0),
        Arg::Dimension(v, unit) => Some(match unit.as_str() {
            "deg" => *v,
            "rad" => v.to_degrees(),
            "grad" => v * 0.9,
            "turn" => v * 360.0,
            _ => return None,
        }),
        _ => None,
    }
}

fn number(a: &Arg) -> Option<f64> {
    match a {
        Arg::Number(v) => Some(*v),
        _ => None,
    }
}

fn number_or_percentage(a: &Arg) -> Option<f64> {
    match a {
        Arg::Number(v) => Some(*v),
        Arg::Percentage(v) => Some(v / 100.0),
        _ => None,
    }
}

/// One transform function's matrix, and whether it is a 2D function.
fn transform_function(name: &str, args: &[Arg]) -> Option<([f64; 16], bool)> {
    let n = args.len();
    let each = |f: fn(&Arg) -> Option<f64>| args.iter().map(f).collect::<Option<Vec<f64>>>();
    Some(match (name, n) {
        ("matrix", 6) => {
            let v = each(number)?;
            let mut m = IDENTITY;
            for (i, x) in [0, 1, 4, 5, 12, 13].into_iter().zip(v) {
                m[i] = x;
            }
            (m, true)
        }
        ("matrix3d", 16) => (each(number)?.try_into().ok()?, false),
        ("translate", 1 | 2) => {
            let v = each(length)?;
            (translation(v[0], v.get(1).copied().unwrap_or(0.0), 0.0), true)
        }
        ("translatex", 1) => (translation(length(&args[0])?, 0.0, 0.0), true),
        ("translatey", 1) => (translation(0.0, length(&args[0])?, 0.0), true),
        ("translatez", 1) => (translation(0.0, 0.0, length(&args[0])?), false),
        ("translate3d", 3) => {
            let v = each(length)?;
            (translation(v[0], v[1], v[2]), false)
        }
        ("scale", 1 | 2) => {
            let v = each(number_or_percentage)?;
            (scaling(v[0], v.get(1).copied().unwrap_or(v[0]), 1.0), true)
        }
        ("scalex", 1) => (scaling(number_or_percentage(&args[0])?, 1.0, 1.0), true),
        ("scaley", 1) => (scaling(1.0, number_or_percentage(&args[0])?, 1.0), true),
        ("scalez", 1) => (scaling(1.0, 1.0, number_or_percentage(&args[0])?), false),
        ("scale3d", 3) => {
            let v = each(number_or_percentage)?;
            (scaling(v[0], v[1], v[2]), false)
        }
        ("rotate", 1) => (rotation(0.0, 0.0, 1.0, angle(&args[0])?), true),
        ("rotatez", 1) => (rotation(0.0, 0.0, 1.0, angle(&args[0])?), false),
        ("rotatex", 1) => (rotation(1.0, 0.0, 0.0, angle(&args[0])?), false),
        ("rotatey", 1) => (rotation(0.0, 1.0, 0.0, angle(&args[0])?), false),
        ("rotate3d", 4) => (rotation(number(&args[0])?, number(&args[1])?, number(&args[2])?, angle(&args[3])?), false),
        ("skew", 1 | 2) => {
            let v = each(angle)?;
            (skewing(v[0], v.get(1).copied().unwrap_or(0.0)), true)
        }
        ("skewx", 1) => (skewing(angle(&args[0])?, 0.0), true),
        ("skewy", 1) => (skewing(0.0, angle(&args[0])?), true),
        ("perspective", 1) => {
            let mut m = IDENTITY;
            match &args[0] {
                Arg::Ident(none) if none == "none" => {}
                a => {
                    let d = length(a)?;
                    if d < 0.0 {
                        return None;
                    }
                    m[11] = -1.0 / d.max(1.0);
                }
            }
            (m, false)
        }
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_print_as_ecmascript_does() {
        for (n, s) in [(0.1, "0.1"), (1e-7, "1e-7"), (1e21, "1e+21"), (123.0, "123"), (-5.0, "-5"), (1.5e-6, "0.0000015"), (6.123233995736766e-17, "6.123233995736766e-17"), (1e20, "100000000000000000000"), (-0.0, "0"), (0.25, "0.25")] {
            assert_eq!(js_number(n), s, "{n}");
        }
    }

    #[test]
    fn transform_lists_compose_in_order() {
        let (m, two_d) = parse_transform_list("translate(10px, 20px) scale(2)").unwrap();
        assert!(two_d);
        assert_eq!([m[0], m[1], m[4], m[5], m[12], m[13]], [2.0, 0.0, 0.0, 2.0, 10.0, 20.0]);
        let (m, two_d) = parse_transform_list("translate3d(1px, 2px, 0)").unwrap();
        assert!(!two_d);
        assert_eq!(m[12], 1.0);
        let (m, _) = parse_transform_list("translate(1in, 0)").unwrap();
        assert_eq!(m[12], 96.0);
        let (m, _) = parse_transform_list("rotate(90deg)").unwrap();
        assert_eq!([m[0], m[1], m[4], m[5]], [0.0, 1.0, -1.0, 0.0]);
    }

    #[test]
    fn products_and_inverses() {
        let a = translation(10.0, 20.0, 0.0);
        let b = scaling(2.0, 3.0, 1.0);
        let ab = mul(&a, &b);
        assert_eq!([ab[0], ab[5], ab[12], ab[13]], [2.0, 3.0, 10.0, 20.0]);
        let ba = mul(&b, &a);
        assert_eq!([ba[12], ba[13]], [20.0, 60.0]);
        let mut m = IDENTITY;
        m[0] = 2.0;
        m[5] = 4.0;
        m[12] = 10.0;
        m[13] = 20.0;
        let inverse = invert(&Matrix::new(m, true)).unwrap();
        assert_eq!([inverse[0], inverse[5], inverse[12], inverse[13]], [0.5, 0.25, -5.0, -5.0]);
        let three_d = invert(&Matrix::new(m, false)).unwrap();
        assert_eq!([three_d[0], three_d[5], three_d[12], three_d[13]], [0.5, 0.25, -5.0, -5.0]);
        assert!(invert(&Matrix::new([0.0; 16], true)).is_none());
    }

    #[test]
    fn rotations_about_the_axes_agree_with_the_general_formula() {
        for degrees in [17.0, 30.0, 123.0] {
            for axis in [(1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)] {
                let special = rotation(axis.0, axis.1, axis.2, degrees);
                let (s, c) = sin_cos_degrees(degrees);
                let (x, y, z) = axis;
                let t = 1.0 - c;
                let general = [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0.0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0.0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0.0, 0.0, 0.0, 0.0, 1.0];
                for i in 0..16 {
                    assert!((special[i] - general[i]).abs() < 1e-15, "{axis:?} {degrees} [{i}]");
                }
            }
        }
    }
}
