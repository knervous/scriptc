// @native-any-only: package JavaScript whose documented types do not hold
// @options: {"npmStatic": ["doctypes"]}
// JSDoc types are descriptions: null, a node or a class passed where the docs say string or boolean (through method values,
// tables and classes held as values), text hash keys where they say number, documented results that come back as another
// kind, and `object && object.flag` with a null object.
import "./npm-js-renderer-lib/doctypes.ts";
