// @ts-nocheck
// Form submission and constraint validation: requestSubmit() with and without a submitter, a submit button's click,
// the SubmitEvent and its submitter, invalid controls stopping a submission (their `invalid` events, the first one
// focused), novalidate and formnovalidate, checkValidity() and reportValidity() on a form and on its controls,
// setCustomValidity(), willValidate, and submit(), which fires nothing. Every submission is canceled: the page stays.
const form = document.createElement("form");
form.action = "javascript:void 0";
form.innerHTML = `<input id="f-name" name="name"><input id="f-mail" type="email" name="mail"><input id="f-count" type="number" min="1" max="9" step="2" name="count">
<select id="f-pick" name="pick"><option value="">choose</option><option value="a">a</option></select><input id="f-agree" type="checkbox" name="agree">
<input type="radio" id="f-r1" name="r" value="1"><input type="radio" id="f-r2" name="r" value="2"><textarea id="f-note" name="note"></textarea>
<input type="hidden" id="f-hidden"><button id="f-plain" type="button">plain</button><button id="f-save">save</button><button id="f-skip" formnovalidate>skip</button>`;
document.body.append(form);
const other = document.createElement("form");
other.innerHTML = `<button id="o-save">other</button>`;
document.body.append(other);
const $ = (id) => document.getElementById(id);
const log = [];
form.addEventListener("submit", (e) => {
  e.preventDefault();
  log.push(`submit ${e.constructor.name} ${e instanceof SubmitEvent} ${e.isTrusted} ${e.bubbles} ${e.cancelable} ${e.submitter ? e.submitter.id : e.submitter}`);
});
for (const el of form.querySelectorAll("input, select, textarea, button")) el.addEventListener("invalid", (e) => log.push(`invalid ${el.id} ${e.bubbles} ${e.cancelable} ${e.isTrusted}`));
const flush = (label) => { console.log(label + ":", log.splice(0).join("; ") || "nothing", "| focused:", document.activeElement && document.activeElement.id || "none"); };

form.requestSubmit();
flush("requestSubmit()");
form.requestSubmit($("f-save"));
flush("requestSubmit(save)");
$("f-save").click();
flush("save.click()");
for (const [what, arg] of [["a plain button", $("f-plain")], ["an input", $("f-name")], ["another form's button", $("o-save")], ["a text", "x"]]) {
  try { form.requestSubmit(arg); console.log(what, "submitted"); } catch (e) { console.log(what + ":", e.name, e.message); }
}
flush("refused submitters");

$("f-name").required = true;
$("f-agree").required = true;
$("f-r2").required = true;
$("f-pick").required = true;
$("f-note").required = true;
console.log("willValidate:", ["f-name", "f-hidden", "f-plain", "f-save", "f-pick", "f-note"].map((id) => $(id).willValidate).join());
console.log("checkValidity:", form.checkValidity());
flush("after checkValidity");
form.requestSubmit();
flush("requestSubmit() with required fields empty");
form.requestSubmit($("f-skip"));
flush("requestSubmit(skip) with formnovalidate");
form.noValidate = true;
form.requestSubmit();
flush("requestSubmit() with novalidate");
form.noValidate = false;

$("f-name").addEventListener("invalid", (e) => e.preventDefault(), { once: true });
$("f-save").focus();
console.log("reportValidity:", form.reportValidity());
flush("reportValidity, the first invalid handled");

$("f-name").value = "Ada";
$("f-agree").checked = true;
$("f-r1").checked = true;
$("f-pick").value = "a";
$("f-note").value = "two\nlines";
console.log("filled checkValidity:", form.checkValidity());
$("f-mail").value = "not an address";
$("f-count").value = "4";
console.log("controls:", $("f-mail").checkValidity(), $("f-count").checkValidity());
flush("bad email, number off its step");
$("f-mail").value = "ada@example.org";
$("f-count").value = "5";
console.log("controls:", $("f-mail").checkValidity(), $("f-count").checkValidity(), form.checkValidity());
$("f-count").value = "11";
console.log("over max:", $("f-count").checkValidity());
$("f-count").value = "3";
$("f-note").setCustomValidity("too short");
console.log("custom:", $("f-note").checkValidity(), $("f-note").reportValidity());
flush("custom error");
$("f-note").setCustomValidity("");
form.requestSubmit($("f-save"));
flush("requestSubmit(save) valid");

form.submit();
flush("submit()");
const made = new SubmitEvent("submit", { submitter: $("f-save"), cancelable: true });
console.log("constructed:", made.submitter.id, new SubmitEvent("submit").submitter, made instanceof Event, made.isTrusted);
try { new SubmitEvent("submit", { submitter: {} }); } catch (e) { console.log("bad submitter:", e.name); }
form.remove();
other.remove();
