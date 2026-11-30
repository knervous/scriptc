// @options: {"npmStatic": ["aggu"]}
// @known-defect(engine,native,native-any): new AggregateError has no lowering without hostHandles (SC2020); Babylon Lite throws it when several resize or scene-change callbacks fail
// @known-defect-expect: run: exit:1 'new AggregateError' is part of the standard library types but has no scriptc lowering yet
import { run } from "./npm-aggregate-error-untyped-lib/entry.ts";
run();
