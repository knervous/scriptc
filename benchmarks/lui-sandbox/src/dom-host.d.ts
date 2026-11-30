// The page half of LUI's DOM bridge (@scriptw/lui/dom-host, a JavaScript module), as this page uses it.
declare module '@scriptw/lui/dom-host' {
  export function createDomHost(options?: { memory?: () => WebAssembly.Memory | undefined }): { imports: WebAssembly.Imports };
}
