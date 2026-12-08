// Two program modules imported at once and destructured (an app's start: `const [{ setResolver },
// { elementUrl }] = await Promise.all([import('./ui'), import('./assets')])`): each entry settles
// with its module's namespace, and the destructured exports are the modules' own functions.
async function boot(): Promise<void> {
  const [{ setUrlResolver }, { assetElementUrl, scheme }] = await Promise.all([
    import("./promise-all-namespaces-lib/resolver.ts"),
    import("./promise-all-namespaces-lib/asset-url.ts"),
  ]);
  console.log(setUrlResolver(assetElementUrl), scheme);
}
void boot();
