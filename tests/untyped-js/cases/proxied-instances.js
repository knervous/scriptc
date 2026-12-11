// A Proxy of a class instance or of an array: the traps get the value itself, its methods run with the Proxy as `this`,
// and class tests look behind it. (A method that uses `super` runs on the instance, so its own reads skip the traps.)
class Builder { constructor() { this.stack = null; this.n = 1; this.list = [ 1, 2 ]; } get twice() { return this.n * 2; } add( k ) { this.n += k; return this; } who() { return this.n + ":" + this.twice; } }
class Sub extends Builder { constructor() { super(); this.extra = "x"; } add( k ) { super.add( k * 10 ); return this; } }
function run( say ) {
  const t = ( f ) => { try { say( String( f() ) ); } catch ( e ) { say( "threw " + e.message ); } };
  for ( const b of [ new Builder(), new Sub() ] ) {
    const seen = [];
    const p = new Proxy( b, { get: ( target, property, receiver ) => {
      if ( Symbol.iterator === property ) return function* () { yield undefined; };
      seen.push( String( property ) );
      return Reflect.get( target, property, receiver );
    } } );
    t( () => p.n + " " + p.stack + " " + p.list.length + " " + p.twice + " " + p.missing + " " + p.extra );
    t( () => { p.add( 2 ); return b.n; } );
    t( () => p.who() );
    t( () => [ ...p ].length );
    t( () => { const { n, twice } = p; return n + "," + twice; } );
    t( () => p instanceof Builder );
    t( () => p === b );
    t( () => { p.n = 9; return b.n + " " + p.n; } );
    t( () => "n" in p );
    t( () => Object.keys( p ).join() );
    t( () => typeof p.add + " " + typeof p );
    if ( b.extra === undefined ) t( () => seen.join() );
    const m = new Map(); m.set( p, 1 ); t( () => m.get( p ) + " " + m.get( b ) );
  }
  const params = [ 3, 4 ]; let index = 0;
  const q = new Proxy( params, { get: ( target, property, receiver ) => {
    if ( property === "length" ) return params.length;
    if ( Symbol.iterator === property ) return function* () { for ( const x of params ) yield x * 2; };
    return params[ property ] === undefined ? params[ index ++ ] : Reflect.get( target, property, receiver );
  } } );
  t( () => q.length + " " + q[ 0 ] + " " + q[ 1 ] );
  t( () => [ ...q ].join() );
  t( () => { const [ a, b ] = q; return a + "," + b; } );
  t( () => { const { left, right } = q; return left + "," + right; } );
  t( () => Array.isArray( q ) );
}
run( ( line ) => console.log( line ) );
