/* util.js: the helpers every module of the desk leans on. */

/** Copies the own fields of every later argument onto the first: extend(target, a, b, ...). */
function extend(target) {
  for (var i = 1; i < arguments.length; i++) {
    var source = arguments[i];
    if (!source) continue;
    for (var key in source) {
      if (Object.prototype.hasOwnProperty.call(source, key)) target[key] = source[key];
    }
  }
  return target;
}

/** A number from a number, a numeric string ("12", "4.5"), or the fallback (0 when there is none). */
function toNumber(value, fallback) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value !== "" && !isNaN(value)) return parseFloat(value);
  return fallback === undefined ? 0 : fallback;
}

/** pad(text, width) pads with spaces, pad(text, width, "0") with zeros. */
function pad(text, width, ch) {
  text = String(text);
  ch = ch || " ";
  while (text.length < width) text = ch + text;
  return text;
}

/** 1250 -> "EUR 12.50"; the currency is optional. */
function money(cents, currency) {
  currency = currency || "EUR";
  var sign = cents < 0 ? "-" : "";
  cents = Math.abs(Math.round(cents));
  return sign + currency + " " + Math.floor(cents / 100) + "." + pad(cents % 100, 2, "0");
}

/** columns: ["name", "qty"] (10 wide each) or [["name", 20], ["qty", 5]]; rows are objects keyed by column. */
function table(rows, columns) {
  var names = [], widths = [];
  for (var c = 0; c < columns.length; c++) {
    var col = columns[c];
    names.push(typeof col === "string" ? col : col[0]);
    widths.push(typeof col === "string" ? 10 : col[1]);
  }
  var lines = [];
  for (var r = 0; r < rows.length; r++) {
    var cells = [];
    for (var k = 0; k < names.length; k++) cells.push(pad(rows[r][names[k]], widths[k]));
    lines.push(cells.join(" "));
  }
  return lines.join("\n");
}

export { extend, toNumber, pad, money, table };
