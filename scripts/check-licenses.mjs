// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');

const REQUIRED_FILES = ['LICENSE', 'NOTICE', 'THIRD_PARTY_LICENSES.md'];

const DISALLOWED_PATTERNS = [/\bAGPL\b/i, /\bGPL\b/i, /\bLGPL\b/i, /\bSSPL\b/i, /\bBUSL\b/i];

const PERMISSIVE_PATTERNS = [
  /\bMIT\b/i,
  /\bApache-2\.0\b/i,
  /\bBSD-2-Clause\b/i,
  /\bBSD-3-Clause\b/i,
  /\bISC\b/i,
  /\b0BSD\b/i,
  /\bCC0-1\.0\b/i,
  /\bBlueOak-1\.0\.0\b/i,
  /\bUnlicense\b/i,
  /\bWTFPL\b/i,
  /\bPython-2\.0\b/i,
  /\bMPL-2\.0\b/i,
  /\bCC-BY-4\.0\b/i,
  /\bOFL-1\.1\b/i,
];

function extractLicenseString(pkg) {
  if (typeof pkg.license === 'string') return pkg.license;
  if (pkg.license && typeof pkg.license.type === 'string') return pkg.license.type;
  if (Array.isArray(pkg.licenses)) {
    return pkg.licenses.map((l) => (typeof l === 'string' ? l : (l?.type ?? ''))).join(' OR ');
  }
  return '';
}

function isLicenseAcceptable(expr) {
  if (!expr.trim()) return true; // Some internal helper packages omit license field
  // Split dual/multi-option OR expressions: acceptable if any branch is permissive and non-disallowed.
  const branches = expr.split(/\s+OR\s+/i);
  if (branches.length > 1) {
    return branches.some(
      (b) =>
        PERMISSIVE_PATTERNS.some((p) => p.test(b)) && !DISALLOWED_PATTERNS.some((d) => d.test(b)),
    );
  }
  return !DISALLOWED_PATTERNS.some((d) => d.test(expr));
}

function main() {
  const failures = [];

  for (const file of REQUIRED_FILES) {
    const fullPath = join(ROOT, file);
    if (!existsSync(fullPath)) {
      failures.push(`Missing required governance file: ${file}`);
    }
  }

  const licenseText = existsSync(join(ROOT, 'LICENSE'))
    ? readFileSync(join(ROOT, 'LICENSE'), 'utf8')
    : '';
  if (!licenseText.includes('Apache License') || !licenseText.includes('Version 2.0')) {
    failures.push('Root LICENSE does not appear to be Apache License Version 2.0.');
  }

  const workspacePkgPaths = [
    join(ROOT, 'package.json'),
    join(ROOT, 'packages/core/package.json'),
    join(ROOT, 'apps/web/package.json'),
  ];
  for (const pkgPath of workspacePkgPaths) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    if (pkg.license !== 'Apache-2.0') {
      failures.push(`${pkgPath} must declare "license": "Apache-2.0" (found "${pkg.license}").`);
    }
  }

  let auditedCount = 0;
  const pnpmDir = join(ROOT, 'node_modules/.pnpm');
  if (existsSync(pnpmDir)) {
    for (const entry of readdirSync(pnpmDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const nmDir = join(pnpmDir, entry.name, 'node_modules');
      if (!existsSync(nmDir)) continue;

      for (const pkgEntry of readdirSync(nmDir, { withFileTypes: true })) {
        if (!pkgEntry.isDirectory()) continue;
        if (pkgEntry.name.startsWith('@')) {
          const scopeDir = join(nmDir, pkgEntry.name);
          for (const scopedPkg of readdirSync(scopeDir, { withFileTypes: true })) {
            const p = join(scopeDir, scopedPkg.name, 'package.json');
            if (!existsSync(p)) continue;
            const pkg = JSON.parse(readFileSync(p, 'utf8'));
            const expr = extractLicenseString(pkg);
            auditedCount += 1;
            if (!isLicenseAcceptable(expr)) {
              failures.push(`Disallowed dependency license: ${pkg.name}@${pkg.version} (${expr})`);
            }
          }
        } else {
          const p = join(nmDir, pkgEntry.name, 'package.json');
          if (!existsSync(p)) continue;
          const pkg = JSON.parse(readFileSync(p, 'utf8'));
          const expr = extractLicenseString(pkg);
          auditedCount += 1;
          if (!isLicenseAcceptable(expr)) {
            failures.push(`Disallowed dependency license: ${pkg.name}@${pkg.version} (${expr})`);
          }
        }
      }
    }
  }

  if (failures.length > 0) {
    console.error('License compliance audit FAILED:');
    for (const msg of failures) {
      console.error(`  - ${msg}`);
    }
    process.exit(1);
  }

  console.log(
    `License compliance audit PASSED (Apache-2.0 governance verified, ${auditedCount} installed packages scanned).`,
  );
}

main();
