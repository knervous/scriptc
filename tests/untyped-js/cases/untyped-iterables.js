// Untyped iterables taken apart by patterns, Map, Set, Array.from, typed arrays and spreads: objects and classes with a
// generator as their Symbol.iterator, and generators themselves.
function steps( say ) {
  const t = ( f ) => { try { say( String( f() ) ); } catch ( e ) { say( "threw " + e.message ); } };
  let closed = 0;
  const g = function* ( n ) { try { for ( let i = 0; i < n; i ++ ) yield i * 2; } finally { closed ++; } };
  const it = { [ Symbol.iterator ]: () => g( 4 ) }, untyped = ( x ) => x;
  t( () => { const [ a, b ] = untyped( it ); return a + "," + b + " " + closed; } );
  t( () => { const [ a, , b = 7, ...rest ] = untyped( it ); return a + "," + b + "," + rest.join( "|" ) + " " + closed; } );
  t( () => Array.from( untyped( it ) ).join() );
  t( () => Array.from( untyped( it ), ( x ) => x + 1 ).join() );
  t( () => new Set( untyped( it ) ).size );
  t( () => new Map( untyped( { [ Symbol.iterator ]: function* () { yield [ "a", 1 ]; yield [ "b", 2 ]; } } ) ).get( "b" ) );
  t( () => Math.max( ...untyped( it ) ) );
  t( () => [ ...untyped( it ), 9 ].join() );
  t( () => new Float32Array( untyped( it ) ).join() );
  t( () => Object.fromEntries( untyped( { [ Symbol.iterator ]: function* () { yield [ "k", 5 ]; } } ) ).k );
  t( () => untyped( g( 3 ) ).next().value + " " + [ ...untyped( g( 3 ) ) ].join() );
}
function makes( say ) {
  const t = ( n, f ) => { try { say( n + String( f() ) ); } catch ( e ) { say( n + "threw " + e.message ); } };
  const it = { [ Symbol.iterator ]: function* () { yield 1; yield 2; yield 3; } }, untyped = ( x ) => x;
  const pairs = { [ Symbol.iterator ]: function* () { yield [ "a", 1 ]; yield [ "b", 2 ]; } };
  t( "default ", () => { const [ a, b = 7 ] = untyped( it ); return a + "," + b; } );
  t( "default local ", () => { const v = untyped( it ); const [ a, b = 7 ] = v; return a + "," + b; } );
  t( "rest ", () => { const [ a, ...b ] = untyped( it ); return a + "," + b.join(); } );
  t( "plain array ", () => { const [ a, b = 7 ] = untyped( [ 1 ] ); return a + "," + b; } );
  t( "param ", () => ( ( [ a, b = 7 ] ) => a + "," + b )( untyped( it ) ) );
  t( "map ", () => new Map( pairs ).get( "b" ) );
  t( "map untyped ", () => new Map( untyped( pairs ) ).get( "b" ) );
  t( "map array ", () => new Map( untyped( [ [ "b", 2 ] ] ) ).get( "b" ) );
  t( "map entries ", () => new Map( untyped( new Map( [ [ "b", 2 ] ] ) ) ).get( "b" ) );
  t( "map generator ", () => new Map( untyped( pairs[ Symbol.iterator ]() ) ).get( "b" ) );
}
class Vec { constructor( x, y ) { this.x = x; this.y = y; } *[ Symbol.iterator ]() { yield this.x; yield this.y; } }
function instances( say ) {
  const untyped = ( x ) => x, v = untyped( new Vec( 3, 4 ) );
  const [ a, b ] = v;
  const [ c, ...d ] = v;
  say( "instance " + a + "," + b + " " + c + "," + d.join() + " " + new Set( v ).size + " " + [ ...v ].join() );
}
for ( const part of [ steps, makes, instances ] ) part( ( line ) => console.log( line ) );
