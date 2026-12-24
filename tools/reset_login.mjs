// 비밀번호를 잊었을 때 새로 정하는 일회용 주소를 만든다. 저장소에는 코드의 해시만 남고 하루 뒤 못 쓰게 된다.
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const site = process.argv[2]?.replace(/\/$/, '');
if (!/^https:\/\//.test(site || '')) { console.error('내 사이트 주소를 함께 적어 주세요.\n  npm run reset-login -- https://threads-10k.내이름.workers.dev'); process.exit(1); }
const code = randomBytes(32).toString('base64url'), hash = createHash('sha256').update(code).digest('base64url');
execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '-y', '--command', `DELETE FROM invites WHERE person=1; INSERT INTO invites(hash,person,until) VALUES('${hash}',1,unixepoch()+86400);`], { stdio: ['ignore', 'ignore', 'inherit'] });
console.log(`하루 안에 이 주소를 열어 새 아이디와 비밀번호를 정하세요. 한 번만 쓸 수 있습니다.\n${site}/login#${code}`);
