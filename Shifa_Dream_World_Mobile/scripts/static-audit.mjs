import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const errors = [];
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else files.push(full);
  }
}
walk(root);
const rel = file => path.relative(root, file).split(path.sep).join('/');
const indexPath = path.join(root, 'index.html');
const html = fs.readFileSync(indexPath, 'utf8');
const ids = [...html.matchAll(/(?:^|\s)id=["']([^"']+)["']/g)].map(match => match[1]);
const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
if (duplicateIds.length) errors.push('Duplicate HTML IDs: ' + duplicateIds.join(', '));

for (const id of ['chat-create-private-room','chat-private-room-code','chat-private-room-join','chat-invite-card','chat-invite-code','chat-copy-invite-code']) {
  if (!ids.includes(id)) errors.push('Missing private-room UI element: ' + id);
}

const localRefs = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
  .map(match => match[1])
  .filter(ref => !/^(?:https?:|#|data:|mailto:|tel:|javascript:)/i.test(ref));
for (const ref of localRefs) {
  const clean = decodeURIComponent(ref.split(/[?#]/, 1)[0]);
  const relative = clean.startsWith('./') ? clean.slice(2) : clean;
  if (relative && !fs.existsSync(path.resolve(root, relative))) errors.push('Missing local asset: ' + relative);
}

const jsFiles = files.filter(file => file.endsWith('.js'));
for (const file of jsFiles) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) errors.push('JavaScript syntax error in ' + rel(file) + ': ' + (result.stderr || result.stdout).trim());
  const source = fs.readFileSync(file, 'utf8');
  if (/(?:sb_secret_|SUPABASE_SERVICE_ROLE_KEY|service_role|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[0-9A-Z]{16})/i.test(source)) {
    errors.push('Possible server secret found in browser JavaScript: ' + rel(file));
  }
}

const cssPath = path.join(root, 'css', 'style.css');
const css = fs.readFileSync(cssPath, 'utf8');
let depth = 0, quote = '', escaped = false, comment = false;
for (let i = 0; i < css.length; i++) {
  const ch = css[i], next = css[i + 1];
  if (comment) { if (ch === '*' && next === '/') { comment = false; i++; } continue; }
  if (quote) { if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === quote) quote = ''; continue; }
  if (ch === '/' && next === '*') { comment = true; i++; continue; }
  if (ch === '"' || ch === "'") { quote = ch; continue; }
  if (ch === '{') depth++;
  if (ch === '}') depth--;
  if (depth < 0) { errors.push('CSS has an unmatched closing brace.'); break; }
}
if (depth !== 0 || comment || quote) errors.push('CSS braces, comment, or string are not balanced.');

const manifestPath = path.join(root, 'manifest.webmanifest');
try { JSON.parse(fs.readFileSync(manifestPath, 'utf8')); }
catch { errors.push('manifest.webmanifest is not valid JSON.'); }

const migrationDir = path.join(root, 'supabase', 'migrations');
const migrations = fs.readdirSync(migrationDir).filter(name => name.endsWith('.sql'));
const versions = migrations.map(name => name.split('_', 1)[0]);
const duplicateVersions = [...new Set(versions.filter((version, index) => versions.indexOf(version) !== index))];
if (duplicateVersions.length) errors.push('Duplicate migration version prefixes: ' + duplicateVersions.join(', '));
for (const name of migrations) {
  const sql = fs.readFileSync(path.join(migrationDir, name), 'utf8');
  const tokens = sql.match(/\$[A-Za-z_0-9]*\$/g) || [];
  const counts = new Map();
  for (const token of tokens) counts.set(token, (counts.get(token) || 0) + 1);
  for (const [token, count] of counts) if (count % 2 !== 0) errors.push('Unbalanced SQL dollar quote ' + token + ' in ' + name);
}

if (errors.length) {
  console.error('Pvt App static audit FAILED');
  for (const error of errors) console.error(' - ' + error);
  process.exitCode = 1;
} else {
  console.log('Pvt App static audit PASSED');
  console.log(' - ' + jsFiles.length + ' JavaScript files passed node --check');
  console.log(' - ' + ids.length + ' HTML IDs checked; no duplicates');
  console.log(' - ' + localRefs.length + ' local asset references verified');
  console.log(' - CSS braces and manifest JSON validated');
  console.log(' - ' + migrations.length + ' migration files checked; no duplicate versions or unbalanced dollar quotes');
  console.log(' - browser JavaScript secret scan passed');
}
