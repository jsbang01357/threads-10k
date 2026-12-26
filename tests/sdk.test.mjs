import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sample } from '../web/sample.mjs';
import { analyze, convert, explainInbox, fromExport, growth, ideas, inbox, network, overlap, returning, style } from '../web/sdk.mjs';
import { createMock, simulate } from '../web/mock.mjs';
import { reproduce } from '../web/reproduce.mjs';
import { setup,call } from './kit.mjs';
import { dump } from '../hosted/data.mjs';

test('public lab has no network access or database dependency',async()=>{
  const env=setup();
  const page=await call(env,'/dev');
  assert.equal(page.headers.get('X-Robots-Tag'),null);
  assert.match(page.headers.get('Cache-Control'),/no-transform/);
  assert.match(page.headers.get('Content-Security-Policy'),/connect-src 'none'/);
  for (const path of ['/playground','/dev/lab','/dev/recipes','/dev/export']) {
    const r=await call(env,path+'?lang=en&private=ignore');
    assert.equal(r.status,302);
    assert.match(r.headers.get('Location'),/^\/dev\?lang=en#(playground|recipes|export)$/);
  }
  assert.equal((await call(env,'/api/export')).status,401);
});
test('questions are direct, visible and within the inclusive window',()=>{
  const d=sample(), before=structuredClone(d);
  assert.deepEqual(explainInbox(d).rows.map(r=>r.reason),['selected','answered','mine','not-question','hidden-or-removed']);
  assert.deepEqual(d,before);
  d.replies[0].ts=d.now-604800;
  assert.equal(inbox(d).length,1);
  d.replies[0].ts--;
  assert.equal(inbox(d).length,0);
  d.replies[2].hidden=true;
  assert.equal(inbox(d)[0].id,'r2');
  d.replies[1].parent_id=null;
  assert.equal(explainInbox(d).rows[1].reason,'unknown-parent');
  assert.equal(network(d).missing,1);
  d.replies[1].parent_id='p1';
  d.replies[2].hidden=false;
  d.replies[2].post_id='p2';
  assert.equal(inbox(d)[0].id,'r2');
  d.posts[0].gone=123;
  assert.deepEqual(inbox(d),[]);
});
test('input errors and duplicate IDs fail without truncation',()=>{
  const d=sample();
  assert.throws(()=>convert(d,{bad:'x'}));
  assert.throws(()=>convert({...d,now:d.now*1000}),/UTC/);
  assert.throws(()=>convert({...d,replies:[...d.replies,d.replies[0]]}),/duplicate/);
  assert.throws(()=>analyze('constructor',d));
  assert.throws(()=>ideas({outgoing:[{id:'x',text:'test',views:-1}]}));
  assert.deepEqual(inbox({...d,replies:[]}),[]);
  const rows=Array.from({length:5001},(_,i)=>({...d.replies[0],id:'id'+i,username:'u'+i}));
  assert.equal(network({...d,replies:rows}).nodes.length,5002);
  assert.equal(inbox({...d,replies:rows}).length,5001);
});
test('renamed fields are allowlisted and backup fields stay private',async()=>{
  const d=sample();
  const replies=d.replies.map(({id,...row})=>({...row,commentId:id,extra:'secret'}));
  const mapped=convert({...d,replies},{id:'commentId'});
  assert.deepEqual(mapped.replies,d.replies);
  const {DB}=setup();
  const db=DB.raw;
  db.prepare("UPDATE settings SET value=? WHERE key='username'").run('"writer"');
  db.prepare('INSERT INTO settings VALUES(?,?)').run('private','"secret"');
  db.prepare('INSERT INTO settings VALUES(?,?)').run('conversation:p1','{"after":"secret"}');
  db.prepare('INSERT INTO posts(id,text,ts) VALUES(?,?,?)').run('p1','hello',d.now-50);
  db.prepare('INSERT INTO replies(id,post_id,parent_id,username,text,ts,permalink) VALUES(?,?,?,?,?,?,?)').run('r1','p1','p1','reader','ok?',d.now,'secret');
  db.prepare('INSERT INTO lost VALUES(?,?)').run('m2',d.now);
  db.prepare('INSERT INTO mined(idea_id,reply_ids) VALUES(?,?)').run(1,'["m3"]');
  const backup=JSON.parse(await dump(DB));
  backup.outgoing=d.outgoing;
  const out=fromExport(backup,d.now);
  assert.equal(out.partial,true);
  assert.equal(out.outgoing[2].lost,true);
  assert.equal(out.outgoing[3].used,true);
  assert.equal(JSON.stringify(out).includes('secret'),false);
  assert.equal(analyze('inbox',backup,{now:d.now})[0].id,'r1');
});
test('returning readers require different posts and Korean dates',()=>{
  const d=sample();
  assert.equal(returning(d).returning,1);
  d.replies[3].ts=d.replies[0].ts;
  assert.equal(returning(d).returning,0);
  d.replies[0].ts=Date.parse('2026-12-19T14:59:59Z')/1000;
  d.replies[3].ts=d.replies[0].ts+1;
  assert.equal(returning(d).returning,1);
  d.replies[3].post_id='p1';
  assert.equal(returning(d).returning,0);
});
test('comparable observations, missing views and text signals',()=>{
  const d=sample();
  assert.equal(growth(d)[0].offset,360);
  d.snapshots[0].at+=3600;
  assert.equal(growth(d)[0].views,null);
  d.snapshots[1].views=0;
  assert.equal(growth(d)[1].views,0);
  assert.equal(style(d).multiline,1);
  assert.equal(overlap(d)[0].index,0);
  assert.equal(ideas(d).length,3);
  assert.ok(!ideas(d).some(r=>r.id==='m0'));
  assert.equal(ideas(d).find(r=>r.id==='m1').views,null);
});
test('reproduction replaces personal identifiers, text and times',()=>{
  const d=sample();
  d.replies[0].id='secret-id';
  d.replies[0].text='secret?';
  d.replies[0].username='private-name';
  for(const r of d.replies) {
    const code=reproduce(d,r.id);
    assert.doesNotMatch(code,/secret|private-name|다크 모드|kim|lee|park/);
    assert.match(code,/assert.equal/);
  }
});
test('mock cursors, expired tokens, interruption and retry',async()=>{
  assert.equal((await simulate()).total,175);
  const failed=await simulate({mode:'failure'});
  assert.equal(failed.total,100);
  assert.equal(failed.complete,false);
  assert.equal((await simulate({mode:'expired'})).error.code,190);
  assert.equal((await simulate({mode:'rate'})).complete,false);
  assert.equal((await simulate({mode:'retry'})).total,175);
  assert.equal((await createMock()('/p/replies?after=x')).status,400);
  assert.equal((await createMock()('/unknown')).status,404);
});
