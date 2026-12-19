// The untyped half of page-formdata: the FormData a JavaScript library builds, tests and reads.
export function makeFormData(target, submitter) { return new FormData(target, submitter); }
export function isFormData(value) { return value instanceof FormData; }
export function formDataType() { return typeof FormData; }
export function entriesOf(data) {
  var out = [];
  data.forEach(function (value, key) { out.push(key + "=" + value); });
  return out.join("&");
}
