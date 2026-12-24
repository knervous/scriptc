// A named property written to a typed list seen through `any`: read back, found by `in` and Object.keys, deleted.
// @known-defect(engine,native,native-any,production,native-sim): a typed list's storage has no place for named properties. The untyped lanes refuse the write by name; the native lane keeps it in the page's view of the list, which `in`, Object.keys, for-in and delete do not ask
// @known-defect-expect(native): stdout: e e false false true 0,1,2
// @known-defect-expect(native-any,production,native-sim): run: exit:1 named properties on a typed array from untyped code are not supported yet
// @known-defect-expect(engine): compile: 'delete' on 'unknown' receivers
const typed: number[] = [1, 2, 3], list: any = typed; const key = "ex" + "tra";
list.extra = "e"; console.log(list.extra, list[key], "extra" in list, key in list, Object.hasOwn(list, "extra"), Object.keys(list).join());
let walked = ""; for (const k in list) walked += k + " "; console.log(walked);
delete list.extra; console.log(list.extra, "extra" in list, typed.join(), typed.length);
