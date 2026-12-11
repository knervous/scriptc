// @native-any-only: package JavaScript whose documented types do not hold
// @options: {"npmStatic": ["docmiss"]}
// Reads of a documented dictionary (Object<string, T>) may miss: the variable holds undefined.
import "./npm-js-renderer-lib/docmiss.ts";
