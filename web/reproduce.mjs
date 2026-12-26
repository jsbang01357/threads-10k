import { inbox, asking } from './sdk.mjs';

// Rebuild only the selected thread with replacement IDs, text and relative time.
export function reproduce(d,id) {
  const row=d.replies.find(r=>r.id===id);
  if (!row) throw Error('Unknown row');
  const map=new Map();
  const alias=(value,kind)=>{
    if(value==null) return null;
    const key=kind+value;
    if(!map.has(key)) map.set(key,kind+map.size);
    return map.get(key);
  };
  const now=1798167600;
  const posts=d.posts.filter(p=>p.id===row.post_id).map(p=>({id:'p0',gone:!!(p.gone||p.hidden||p.ts>d.now)}));
  const replies=d.replies.filter(r=>r.post_id===row.post_id && (r===row || r.parent_id===id || r.id===row.parent_id)).map(r=>{
    const user=r.username?.trim().toLowerCase();
    return {id:alias(r.id,'r'),post_id:'p0',parent_id:r.parent_id===row.post_id?'p0':alias(r.parent_id,'r'),
      username:r.mine || user===d.me.trim().toLowerCase()?'writer':user?alias(user,'u'):null,
      ts:now+(r.ts>d.now?1:d.now-r.ts>604800?-604801:-60),text:asking(r)?'Question?':'Reply',
      hidden:!!(r.hidden||r.gone||r.lost||r.skip)};
  });
  const input={me:'writer',now,posts,replies}, target=alias(id,'r');
  const expected=inbox(d).some(r=>r.id===id);
  if(inbox(input).some(r=>r.id===target)!==expected) throw Error('Synthetic example does not reproduce this result');
  return "import assert from 'node:assert/strict';\nimport { inbox } from 'threads-10k-sdk';\nconst input = "+JSON.stringify(input,null,2)+";\nassert.equal(inbox(input).some(r => r.id === '"+target+"'), "+expected+");\n";
}
