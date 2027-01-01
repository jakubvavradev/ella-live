import pkg from './package.json' with { type: 'json' };
export default { base: './', define: { __V__: JSON.stringify(pkg.version) }, build: { target: 'es2022', chunkSizeWarningLimit: 2000 } };
