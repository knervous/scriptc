// @native-only: the engine dyn model's spread copy of a record checked from untyped data keeps its declared fields only
// A record checked from parsed JSON keeps the keys the text had, and a declared optional field the text lacked, written
// afterwards, is an own key too: JavaScript appended it after the parsed ones, so JSON.stringify, Object.keys, a spread
// copy, for-in and a URLSearchParams init from a spread all list it last.
interface Settings {
  theme?: string;
  size?: number;
}

const settings = JSON.parse('{"lang":"en","theme":"dark"}') as Settings;
settings.size = 12;
console.log(JSON.stringify(settings));
console.log(Object.keys(settings).join(","));
console.log(JSON.stringify({ ...settings }));
const seen: string[] = [];
for (const key in settings) seen.push(key);
console.log(seen.join(","));

const query = JSON.parse('{"page":"2"}') as { sort?: string };
query.sort = "name";
console.log(new URLSearchParams({ ...query }).toString());
