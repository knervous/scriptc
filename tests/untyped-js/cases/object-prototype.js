// Object.prototype's own members, read by name, by descriptor and at the end of a walk up the prototypes.
class M { constructor() { this.a = 1; } get b() { return 2; } set c( v ) {} m() {} }
class M2 extends M { get d() { return 3; } }
function keysOf( obj ) {
  const found = [], all = []; let proto = Object.getPrototypeOf( obj ), n = 0;
  while ( proto ) {
    const ds = Object.getOwnPropertyDescriptors( proto );
    for ( const key in ds ) { const x = ds[ key ]; all.push( key + ":" + typeof x.value + ":" + typeof x.get + ":" + x.enumerable ); if ( x && typeof x.get === "function" ) found.push( key ); }
    n ++; proto = Object.getPrototypeOf( proto );
  }
  return [ found.join(), all.join(" "), n ];
}
const t = ( f ) => { try { console.log( String( f() ) ); } catch ( e ) { console.log( "threw " + e.message ); } };
const O = Object.getPrototypeOf( {} );
t( () => keysOf( new M2() ).join( "\n" ) );
t( () => keysOf( {} ).join( "\n" ) );
t( () => Object.keys( O ).length + " " + Object.values( O ).length + " " + Object.entries( O ).length );
t( () => { let n = 0; for ( const k in O ) n ++; return n; } );
t( () => O.propertyIsEnumerable( "toString" ) );
t( () => Object.isExtensible( O ) + " " + Object.isSealed( O ) + " " + Object.isFrozen( O ) );
t( () => "toString" in O );
t( () => "nope" in O );
t( () => O.nope );
t( () => typeof O.toString );
t( () => typeof O.hasOwnProperty );
t( () => typeof O.constructor );
t( () => Object.getOwnPropertyDescriptor( O, "toString" ).writable );
t( () => typeof Object.getOwnPropertyDescriptor( O, "__proto__" ).get );
t( () => Object.getOwnPropertyDescriptor( O, "nope" ) );
t( () => Object.getOwnPropertyDescriptors( O ).hasOwnProperty.value.call( { a: 1 }, "a" ) );
t( () => ( { ...O, z: 1 } ).z );
for ( const k of [ "constructor", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "toString", "valueOf", "toLocaleString", "__lookupGetter__", "__proto__" ] ) t( () => k + " " + typeof O[ k ] + " " + ( k in O ) );
t( () => O[ "has" + "OwnProperty" ].call( { a: 1 }, "a" ) );
t( () => Object.getOwnPropertyDescriptors( O ).valueOf.value === O.valueOf );
t( () => Object.getOwnPropertyDescriptor( O, "__proto__" ).get.call( {} ) === O );
t( () => Object.create( O ).missing );
