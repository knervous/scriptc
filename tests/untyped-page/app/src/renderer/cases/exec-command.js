// @ts-nocheck
// What the page may ask of the editing commands, and what selecting through them selects.
console.log(["cut", "COPY", "selectAll", "undo", "redo", "paste", "nope"].map((c) => `${c} ${document.queryCommandSupported(c)}`).join(", "));
console.log("enabled", ["cut", "copy", "paste", "selectAll"].map((c) => document.queryCommandEnabled(c)).join());
const field = document.createElement("textarea"), events = []; field.value = "some text"; document.body.append(field); field.focus(); field.setSelectionRange(2, 2);
field.addEventListener("cut", (e) => { events.push("cut"); e.preventDefault(); });
console.log("caret", ["cut", "copy", "selectAll"].map((c) => document.queryCommandEnabled(c)).join(), document.execCommand("cut"), events.length);
console.log("all", document.execCommand("selectAll"), field.selectionStart, field.selectionEnd);
console.log("other", document.execCommand("paste"), document.execCommand("nope")); field.remove();
