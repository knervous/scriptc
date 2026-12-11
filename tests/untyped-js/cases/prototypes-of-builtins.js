// Object.getPrototypeOf of every kind of value: never Object.prototype for a number, a Map or a typed array, always the same
// object for the same kind, and through Proxies.
class C {}
class D extends C { get p() { return 1; } }
function run( say ) {
  const t = ( n, f ) => { try { say( n + String( f() ) ); } catch ( e ) { say( n + "threw " + e.message ); } };
  const untyped = ( x ) => x, P = ( x ) => Object.getPrototypeOf( x );
  const list = [ [ "number", 1 ], [ "string", "a" ], [ "boolean", true ], [ "symbol", Symbol.iterator ], [ "bigint", 1n ], [ "function", () => 1 ], [ "instance", new C(), () => C.prototype ],
    [ "sub", new D(), () => D.prototype ], [ "array", [ 1 ], () => Array.prototype ], [ "f32", new Float32Array( 1 ) ], [ "view", new DataView( new ArrayBuffer( 4 ) ) ], [ "buffer", new ArrayBuffer( 4 ) ],
    [ "map", new Map(), () => Map.prototype ], [ "set", new Set(), () => Set.prototype ], [ "weakmap", new WeakMap(), () => WeakMap.prototype ], [ "date", new Date( 0 ) ], [ "regexp", /a/ ],
    [ "promise", Promise.resolve( 1 ) ], [ "error", new Error( "x" ), () => Error.prototype ], [ "proxy", new Proxy( new D(), {} ), () => D.prototype ],
    [ "proxy trap", new Proxy( new C(), { getPrototypeOf: () => Array.prototype } ), () => Array.prototype ], [ "null object", Object.create( null ), () => null ], [ "plain", {}, () => Object.prototype ] ];
  for ( const [ name, value, proto ] of list ) {
    t( name + " is plain: ", () => P( untyped( value ) ) === Object.prototype );
    t( name + " same: ", () => P( untyped( value ) ) === P( untyped( value ) ) );
    if ( proto ) t( name + " is its own: ", () => P( untyped( value ) ) === proto() );
  }
  t( "two numbers ", () => P( untyped( 1 ) ) === P( untyped( 2 ) ) );
  t( "number and string ", () => P( untyped( 1 ) ) === P( untyped( "a" ) ) );
  t( "up from a map ", () => P( P( untyped( new Map() ) ) ) === Object.prototype );
  t( "up from an instance ", () => P( P( P( untyped( new D() ) ) ) ) === Object.prototype );
}
run( ( line ) => console.log( line ) );
