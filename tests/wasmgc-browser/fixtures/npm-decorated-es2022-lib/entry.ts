import { Fields, metadataOf, SubFields } from "decofields";
export function run(): void {
  const s = new SubFields();
  console.log(s.value, s.other, s.more, s.read(), Fields.total, s instanceof Fields);
  console.log(metadataOf());
}
