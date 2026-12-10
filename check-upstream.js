// WebFPV-Freestyle-Lite: check-upstream.js
// Fails when anything under upstream/ has been changed since the last
// git subtree pull. upstream/ is never edited: anything Lite needs
// differently goes in src/lite.js, src/settings.js or src/calibrate.js.
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program. If not, see <https://www.gnu.org/licenses/>.

import { execFileSync } from 'node:child_process';

function run(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
}

const log = run(['log', '--grep', 'git-subtree-split', '-n', '1', '--format=%B']);
const match = log.match(/git-subtree-split:\s*([0-9a-f]{7,40})/);
if (!match) {
  console.error('check-upstream: no git-subtree-split line found in the log.');
  console.error('Has upstream/ been added with "git subtree add --prefix=upstream ... --squash"?');
  process.exit(2);
}

const pinned = match[1];
const pinnedTree = run(['rev-parse', `${pinned}^{tree}`]);
const upstreamTree = run(['rev-parse', 'HEAD:upstream']);

if (pinnedTree === upstreamTree) {
  console.log(`check-upstream: OK. upstream/ matches pinned upstream commit ${pinned}.`);
  process.exit(0);
}

console.error(`check-upstream: upstream/ differs from pinned upstream commit ${pinned}.`);
try {
  console.error(run(['diff', '--stat', pinned, 'HEAD:upstream']));
} catch {
  // the stat listing is a nicety, the failure itself is the point
}
console.error('upstream/ must never be edited. See PLAN.md and CLAUDE.md.');
process.exit(1);
