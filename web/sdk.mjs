// Public API. No browser, database or account dependencies.
import { DAY, unanswered, reunions } from './analytics.mjs';
import { asking, alike } from './coach.mjs';
import { harvest, compact } from './harvest.mjs';
export { alike, asking };
export const version = '3.0.0';

const columns = {
  posts: ['id','ts','text','gone','hidden'],
  replies: ['id','post_id','parent_id','username','ts','text','mine','hidden','gone','skip','lost'],
  outgoing: ['id','text','views','gone','hidden','lost','used','skip'],
  snapshots: ['post_id','at','views']
};
function valid(ok, message) {
  if (!ok) throw new TypeError(message);
}
function time(n) {
  valid(Number.isInteger(n) && n > 0 && n < 4102444801, 'Expected UTC seconds (1970–2100)');
  return n;
}
const label = x => typeof x === 'string' && x.trim().length > 0;
const name = x => x.trim().toLowerCase();
const removed = r => r.hidden || r.skip || r.gone || r.lost;
const count = n => n == null || (Number.isSafeInteger(n) && n >= 0);

export function convert(input, mapping = {}) {
  valid(input && typeof input === 'object' && !Array.isArray(input), 'Expected an object with named tables');
  valid(mapping && typeof mapping === 'object' && !Array.isArray(mapping),'Expected column mapping object');
  for (const [key,value] of Object.entries(mapping)) {
    valid(Object.values(columns).some(keys => keys.includes(key)) && label(value), 'Unknown field mapping');
  }
  const out = {};
  for (const k of ['me','now','previous','limit','draft','partial']) if (Object.hasOwn(input,k)) out[k] = input[k];
  for (const [table,keys] of Object.entries(columns)) {
    if (!Object.hasOwn(input,table)) continue;
    valid(Array.isArray(input[table]), table+' must be an array');
    const ids = new Set();
    out[table] = input[table].map((row,i) => {
      valid(row && typeof row === 'object' && !Array.isArray(row), table+'['+i+'] invalid row');
      const r = {};
      for (const k of keys) {
        const source = mapping[k] ?? k;
        if (Object.hasOwn(row,source)) r[k] = row[source];
        else if (Object.hasOwn(row,k)) r[k] = row[k];
      }
      if (table !== 'snapshots') {
        valid(label(r.id) && !ids.has(r.id), table+'['+i+'] missing or duplicate string id');
        ids.add(r.id);
      }
      if (table === 'replies' || table === 'snapshots') valid(label(r.post_id),table+'['+i+'] expected post_id');
      if (r.parent_id != null) valid(label(r.parent_id),'Expected a string parent_id');
      if (r.username != null) valid(typeof r.username === 'string','Expected a username');
      if (r.ts != null || table === 'replies') time(r.ts);
      if (table === 'snapshots') time(r.at);
      if (r.text != null || table === 'outgoing' || table === 'replies') valid(typeof r.text === 'string',table+'['+i+'] expected text');
      valid(count(r.views),'Expected non-negative views or null');
      return r;
    });
  }
  if (out.me != null) valid(label(out.me),'Expected me string');
  if (out.partial != null) valid(typeof out.partial==='boolean','Expected partial boolean');
  if (out.now != null) time(out.now);
  if (out.previous != null) valid(Array.isArray(out.previous) && out.previous.every(t=>typeof t === 'string'),'Expected previous string[]');
  if (out.draft != null) valid(typeof out.draft === 'string','Expected draft string');
  return out;
}

export function fromExport(raw, now = Math.floor(Date.now()/1000)) {
  valid(Array.isArray(raw?.settings), 'Expected a Threads 10k backup');
  const read = key => JSON.parse(raw.settings.find(s=>s.key===key)?.value ?? 'null');
  const lost = new Set((raw.lost ?? []).map(x=>x.id));
  const used = new Set((raw.mined ?? []).flatMap(x=>JSON.parse(x.reply_ids)));
  const sync = read('last_sync');
  const pending = raw.settings.some(s=>s.key?.startsWith('conversation:') && (JSON.parse(s.value)?.after || JSON.parse(s.value)?.retry));
  const data = convert({me:read('username'),now,posts:raw.posts,replies:raw.replies,
    snapshots:raw.snapshots ?? [], outgoing:raw.outgoing ?? [],
    partial:!!(pending || sync?.errors?.length || sync?.problem || read('replies_back') !== 'done')});
  for (const r of data.outgoing) {
    r.lost = lost.has(r.id);
    r.used = used.has(r.id);
  }
  return data;
}

function conversation(input) {
  const d = convert(input);
  valid(label(d.me) && d.posts && d.replies,'Expected me, posts and replies');
  time(d.now);
  d.me = name(d.me);
  const posts = new Set(d.posts.filter(p=>!removed(p) && !(p.ts>d.now)).map(p=>p.id));
  const ignored = new Map(), replies = [];
  for (const r of d.replies) {
    valid(!posts.has(r.id),'Post and reply IDs must be distinct');
    const reason = removed(r) ? 'hidden-or-removed' : !posts.has(r.post_id) ? 'unknown-post'
      : r.ts>d.now ? 'future' : !r.mine && !label(r.username) ? 'unknown-author' : null;
    if (reason) ignored.set(r.id,reason);
    else replies.push({...r,username:r.mine ? d.me : name(r.username)});
  }
  const byId = new Map(replies.map(r=>[r.id,r]));
  const parent = r => {
    if (r.parent_id === r.post_id) return d.me;
    const p = byId.get(r.parent_id);
    return p && p.post_id === r.post_id && p.id !== r.id ? p.username : null;
  };
  return {all:d.replies, ignored, parent, data:{...d,replies}};
}
function questions(input, explain) {
  const {all,ignored,parent,data:d} = conversation(input);
  const visible = d.replies.filter(r=>parent(r));
  const answers = new Map(visible.filter(r=>r.username===d.me).map(r=>[r.parent_id,r.id]));
  const result = unanswered({...d,replies:visible},d.now,7)
    .filter(r=>!answers.has(r.id) && asking(r))
    .map(({id,post_id,text})=>({id,post_id,text}));
  const direct = new Set(visible.filter(r=>r.parent_id===r.post_id).map(r=>r.id));
  const value = result.filter(r=>direct.has(r.id));
  if (!explain) return value;
  const rows = all.map(r=>{
    const reason = ignored.get(r.id) ?? (!parent(r) ? 'unknown-parent'
      : r.mine || name(r.username)===d.me ? 'mine' : !direct.has(r.id) ? 'nested'
      : d.now-r.ts>7*DAY ? 'older-than-7d' : !asking(r) ? 'not-question'
      : answers.has(r.id) ? 'answered' : 'selected');
    return reason==='answered' ? {id:r.id,reason,by:answers.get(r.id)} : {id:r.id,reason};
  });
  return {value,rows};
}
export const inbox = input => questions(input,false);
export const explainInbox = input => questions(input,true);
export function returning(input) {
  const {data:d} = conversation(input);
  return reunions(d,d.now,28).summary;
}
export function network(input) {
  const {data:d,parent} = conversation(input);
  const nodes = new Set([d.me]), edges = new Map();
  let missing = 0;
  for (const r of d.replies) {
    const source = r.username, target = parent(r);
    if (!target) { missing++; continue; }
    nodes.add(source);
    nodes.add(target);
    const key = JSON.stringify([source,target]);
    if (!edges.has(key)) edges.set(key,{source,target,weight:0});
    edges.get(key).weight++;
  }
  return {nodes:Array.from(nodes,id=>({id})),edges:[...edges.values()],missing};
}
function texts(d) {
  return (d.posts ?? []).filter(p=>!removed(p) && p.text && !(p.ts>d.now)).map(p=>p.text);
}
export function ideas(input) {
  const d = convert(input), limit = d.limit ?? 3;
  valid(d.outgoing && Number.isInteger(limit) && limit>=1 && limit<=20,'Expected outgoing and limit 1–20');
  return harvest(d.outgoing.filter(r=>!removed(r)),[...texts(d),...d.previous ?? []],String(d.now ?? 0),limit)
    .map(({id,text,kind,views})=>({id,text,kind,views:views??null}));
}
export function overlap(input) {
  const d = convert(input);
  valid(label(d.draft),'Expected draft');
  return [...texts(d),...d.previous ?? []].map((text,index)=>({index,similarity:alike(d.draft,text)}))
    .sort((a,b)=>b.similarity-a.similarity);
}
export function style(input) {
  const d = convert(input), lines = texts(d), n = lines.length;
  valid(d.posts,'Expected posts');
  return {posts:n,meanLength:n ? Math.round(lines.reduce((sum,t)=>sum+[...t].length,0)/n) : null,
    questions:lines.filter(t=>/[?？]/.test(t)).length,multiline:lines.filter(t=>t.includes('\n')).length,
    unique: new Set(lines.map(compact)).size};
}
export function growth(input) {
  const d = convert(input);
  valid(d.posts && d.snapshots,'Expected posts and snapshots');
  time(d.now);
  const groups = new Map();
  for (const s of d.snapshots) {
    if (s.views==null || s.at>d.now) continue;
    if (!groups.has(s.post_id)) groups.set(s.post_id,[]);
    groups.get(s.post_id).push(s);
  }
  return d.posts.filter(p=>!removed(p) && time(p.ts)+DAY<=d.now).map(p=>{
    const target = p.ts+DAY;
    const best = (groups.get(p.id) ?? []).filter(s=>Math.abs(s.at-target)<=3600)
      .sort((a,b)=>Math.abs(a.at-target)-Math.abs(b.at-target) || a.at-b.at)[0];
    return {id:p.id,views:best?.views ?? null,at:best?.at ?? null,offset:best ? best.at-target : null};
  });
}
export const recipes = Object.freeze({inbox,returning,ideas,network,growth,style,overlap});
export function analyze(recipe,input,{explain=false,mapping={},now}={}) {
  valid(Object.hasOwn(recipes,recipe),'Unknown recipe');
  const d = input?.settings ? fromExport(input,now) : convert(input,mapping);
  if (now!=null) d.now=time(now);
  if (!explain) return recipes[recipe](d);
  const details = recipe==='inbox' ? explainInbox(d) : {value:recipes[recipe](d)};
  return {...details,scope:{now:d.now??null,partial:d.partial??null,posts:d.posts?.length,replies:d.replies?.length,outgoing:d.outgoing?.length}};
}
