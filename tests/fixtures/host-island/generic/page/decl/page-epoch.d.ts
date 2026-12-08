// The host's page epoch module (scriptc:page-epoch): a number that moves whenever anything a DOM, CSSOM or layout read
// could see may have changed. It sits in decl/, not in lib/ beside gpu-stream.d.ts: a native-any page's triple-slash
// reference into lib/ is not found (SC0001), where one into another directory is.
declare module "scriptc:page-epoch" {
  /** The page's epoch: when two calls return the same number, every DOM, CSSOM or layout read made at the second
   *  (the tree, attributes, text, computed style, boxes and offsets, scroll offsets, the viewport and
   *  devicePixelRatio, focus, a drawable canvas child's geometry) returns what it returned at the first. It may move
   *  when nothing changed; it never stays put when something did. */
  export function epoch(): number;
}
