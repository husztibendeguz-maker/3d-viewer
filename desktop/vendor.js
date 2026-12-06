'use strict';
// Build step: copies the libraries the viewer loads from the CDN on the web into vendor/npm/, so the desktop
// app ships with them (electron-builder would drop folders such as three/examples from node_modules).

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'vendor', 'npm');
const COPIES = [
  ['three', 'build'],
  ['three', 'examples/jsm'],
  ['three-mesh-bvh', 'src'],
  ['occt-import-js', 'dist'],
  ['replicad-opencascadejs', 'dist'],
];
const skip = (src) => /replicad_with_exceptions|\.d\.ts$|\.map$/.test(src);

fs.rmSync(out, { recursive: true, force: true });
for (const [pkg, dir] of COPIES) {
  const from = path.join(root, 'node_modules', pkg, dir);
  if (!fs.existsSync(from)) throw new Error(`Missing ${from} (run npm install first)`);
  fs.cpSync(from, path.join(out, pkg, dir), { recursive: true, filter: (src) => !skip(src) });
  console.log('vendored', pkg, dir);
}
