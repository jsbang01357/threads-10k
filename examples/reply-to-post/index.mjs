import { readFileSync } from 'node:fs';
import { harvest } from '../../web/harvest.mjs';

const input = process.argv[2] || new URL('sample.json', import.meta.url);
let data;
try { data = JSON.parse(readFileSync(input,'utf8')); }
catch { console.error('Cannot read JSON input.'); process.exit(1); }
const { replies, previous = [] } = data || {};
if (!Array.isArray(replies) || !Array.isArray(previous) || !previous.every(x=>typeof x==='string') ||
    !replies.every(r=>typeof r?.id==='string' && /^[a-zA-Z0-9_-]+$/.test(r.id) && typeof r.text==='string' && (r.views==null || (Number.isInteger(r.views)&&r.views>=0)))) {
  console.error('Invalid data. See sample.json for the expected format.');
  process.exit(1);
}
const picks = harvest(replies,previous,'example');
console.log('# Reply to post');
for (const {id,text,views,kind} of picks) {
  console.log('\n## '+kind+' · '+id+' · '+(views==null?'views unknown':views+' views')+'\n');
  console.log(text.replace(/\r\n?/g,'\n').split('\n').map(line=>'    '+line).join('\n'));
  console.log('\nDraft\n');
}
console.error(picks.length+' / '+replies.length+' selected');
