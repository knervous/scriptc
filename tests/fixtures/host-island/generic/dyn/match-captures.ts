// `text.match(re)` read through some of its captures only (the runtime skips the others), and a global match.
const re = /^([A-Z]{3})(CH|HE)(\d{2})(\d{2})(\d)/i;
function idx(name: string): number { const m = name.toLowerCase().match(re); if (!m) return -1; return parseInt(m[3]!, 10) * 100 + Number(m[4]!); }
function piece(name: string): string { const m = name.match(/(\w+)-(\d+)/); return m ? m[1]! : 'none'; }
function all(name: string): string { const m = name.match(/\d/g); return m ? m[0]! + m.length : 'none'; }
console.log(idx('HUMCH01024'), idx('zz'), piece('ab-12'), piece('q'), all('a1b2c3'), all('x'));
