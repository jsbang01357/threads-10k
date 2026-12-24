import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const box=vm.runInThisContext(readFileSync(new URL('../web/map.js',import.meta.url),'utf8')+';({orbit,spread,weave})');
const states=['가','나','다'];
const crowd=size=>Array.from({length:size},(_,i)=>({id:'u'+i,in:i%7===0?0:Math.ceil(60/(i+1)),last:i,state:states[i%11?(i%5?2:1):0],
  posts:Object.fromEntries([i%9,...(i%4?[]:[(i*5+3)%9])].map(k=>['p'+k,1]))}));
const posts=Array.from({length:9},(_,i)=>({id:'p'+i,text:'글',ts:i,people:10}));
const overlaps=list=>list.flatMap((a,i)=>list.slice(i+1).filter(b=>Math.hypot(a.x-b.x,a.y-b.y)<a.r+b.r-.01).map(b=>[a.id,b.id]));

test('관계 지도는 사람을 빠뜨리거나 겹치지 않고, 자주 온 사람을 안쪽에 둔다',()=>{
  for (const size of [1,2,30,308,400]) {
    const {dots}=box.orbit(crowd(size),states,p=>p.state);
    assert.equal(dots.length,size);
    assert.deepEqual(overlaps(dots),[]);
    const far=d=>Math.hypot(d.x,d.y), often=dots.filter(d=>d.p.in>=10), once=dots.filter(d=>d.p.in===1);
    if (once.length) assert.ok(Math.max(...often.map(far))<Math.min(...once.map(far)));
  }
});

test('한 묶음을 펼치면 모두에게 이름 한 줄이 들어갈 간격이 생긴다',()=>{
  for (const size of [1,2,191,400]) {
    const {dots}=box.spread(crowd(size));
    assert.equal(dots.length,size);
    assert.deepEqual(overlaps(dots),[]);
    for (const [i,a] of dots.entries()) for (const b of dots.slice(i+1)) assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>14.9);
  }
});

test('글 지도는 글과 사람을 겹치지 않게 잇고, 같은 자료면 같은 자리에 둔다',()=>{
  for (const size of [1,30,120]) {
    const make=()=>box.weave(crowd(size),posts), a=make();
    assert.equal(a.dots.length,size);
    assert.deepEqual(overlaps([...a.posts,...a.dots]),[]);
    assert.ok(a.links.every(l=>l.dot.p.posts[l.hub.id]));
    assert.deepEqual(make().dots.map(d=>[d.x,d.y]),a.dots.map(d=>[d.x,d.y]));
  }
  assert.equal(box.weave([],posts).dots.length,0);
  assert.ok(box.weave(crowd(120),posts,4).posts.length<=4);
});
