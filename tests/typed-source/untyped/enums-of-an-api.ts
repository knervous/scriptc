/// <reference path="./api-helper/api.d.ts" />
// `api.Severity.Error`, where a declaration file has the enum and the program's object has its members.
const Severity = { Hint: 1, Error: 8 }, Kind = { Method: 0, Keyword: 17 };
const api = { Severity, languages: { Kind, kinds: (of: number) => `kind ${of}` } } as unknown as typeof demo;
const exported = api.Severity, { languages } = api;
function worst(list: demo.Severity[]): demo.Severity { return list.includes(exported.Error) ? api.Severity.Error : exported.Hint; }
console.log(api.Severity.Error, exported.Hint, languages.Kind.Keyword, api.languages.Kind.Method + 1, worst([1, 8]), worst([1]) === api.Severity.Hint);
console.log(api.languages.kinds(api.languages.Kind.Keyword));
