import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, inbox } from 'threads-10k-sdk';
import { sample } from 'threads-10k-sdk/sample';
import { simulate } from 'threads-10k-sdk/mock';
test('Move the answer to a different question',()=>{
  const data=sample();
  assert.equal(inbox(data)[0].id,'r1');
  data.replies[2].parent_id='r1';
  assert.equal(analyze('inbox',data)[0].id,'r2');
});
test('Read beyond page one and retry the same cursor',async()=>{
  const run=await simulate({mode:'retry'});
  assert.deepEqual(run.pages.map(p=>p.status),[200,429,200]);
  assert.equal(run.total,175);
});
