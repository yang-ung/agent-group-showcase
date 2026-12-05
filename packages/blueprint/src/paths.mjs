// Artifact path patterns: workspace-relative, '/'-separated, no '.'/'..', and
// segments made of literal characters plus {placeholder} parts. One placeholder
// value is one path segment fragment and never contains '/'.
const SEGMENT = /^(?:[A-Za-z0-9._-]+|\{[a-z][a-z0-9_]{0,31}\})+$/;
const PART = /\{([a-z][a-z0-9_]{0,31})\}|([A-Za-z0-9._-]+)/g;
export const VALUE = '[A-Za-z0-9][A-Za-z0-9._-]{0,99}';

export function validPattern(p) {
  return typeof p === 'string' && p.length > 0 && p.length <= 256 && !p.startsWith('/') && p.split('/').every(s => !s.startsWith('.') && SEGMENT.test(s));
}
export function placeholders(p) {
  return [...p.matchAll(/\{([a-z][a-z0-9_]{0,31})\}/g)].map(m => m[1]);
}
// Compiles a pattern to a matcher that returns placeholder bindings or null.
// A placeholder repeated in one pattern must bind the same value each time.
export function compile(p) {
  const names = [];
  const source = p.split('/').map(segment => [...segment.matchAll(PART)].map(m => {
    if (m[1]) { names.push(m[1]); return `(${VALUE})`; }
    return m[2].replace(/[.]/g, '\\.');
  }).join('')).join('/');
  const re = new RegExp(`^${source}$`);
  return rel => {
    const m = re.exec(rel);
    if (!m) return null;
    const bindings = {};
    for (const [i, name] of names.entries()) {
      if (Object.hasOwn(bindings, name) && bindings[name] !== m[i + 1]) return null;
      bindings[name] = m[i + 1];
    }
    return bindings;
  };
}
export function instantiate(p, bindings) {
  return p.replace(/\{([a-z][a-z0-9_]{0,31})\}/g, (_, name) => {
    if (!Object.hasOwn(bindings, name)) throw Object.assign(new Error('BINDING_MISSING'), { code: 'BINDING_MISSING' });
    return bindings[name];
  });
}
