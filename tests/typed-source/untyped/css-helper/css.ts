export type Fragment = string & { readonly fragment: true };
export function inline(strings: TemplateStringsArray, ...values: (Fragment | number)[]): Fragment {
  return strings.reduce((result, text, i) => result + text + (values[i] ?? ""), "") as Fragment;
}
