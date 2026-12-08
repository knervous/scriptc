/* scriptc runtime — `s.replace(re, fn)` / `s.replaceAll(re, fn)` with an untyped replacement on the native dyn lane
 * (the regex intrinsic's replaceFn / replaceAllFn; scr_dyn_native.c has the other native-dyn forms). Its own unit so
 * regex-free programs keep the regex unit out of their link.
 *
 * scr_regex.c answers it as it answers an untyped string's replace: a function is called with this undefined and
 * (match, ...captures, offset, string[, groups]), any other value is the replacement text. */
#include "scr_dyn_native.h"

/* +1, or NULL with the error pending. Borrows every operand. */
ScrStr *scr_dyn_native_regex_replace_fn(ScrStr *subject, ScrRegex *re, ScrDyn *fn, bool all) {
  ScrDyn *args[2] = {scr_dyn_native_regex(re), fn};
  ScrDyn *out = scr_dyn_regex_string_method(subject, all ? "replaceAll" : "replace", args, 2);
  scr_dyn_release(args[0]);
  if (!out) return NULL;
  ScrStr *text = scr_str_retain(out->v.str);
  scr_dyn_release(out);
  return text;
}
