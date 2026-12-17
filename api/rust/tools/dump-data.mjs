// Prints the DATA_DIR files a request may change, for `rust-anything app record --db-dump`.
// DATA_DIR comes from the environment (default: the working directory).
import fs from 'node:fs';
import path from 'node:path';
const dir = process.env.DATA_DIR || '.';
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f === 'db.json' || /^state-.*\.json$/.test(f)).sort() : [];
for (const f of files) console.log(`== ${f}\n${fs.readFileSync(path.join(dir, f), 'utf8')}`);
const audit = path.join(dir, 'audit.log');
if (fs.existsSync(audit)) console.log(`== audit.log (tail)\n${fs.readFileSync(audit, 'utf8').trim().split('\n').slice(-20).join('\n')}`);
