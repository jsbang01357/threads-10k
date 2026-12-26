import { inbox, returning, ideas, network } from 'threads-10k-sdk';
import { sample } from 'threads-10k-sdk/sample';
const data=sample();
console.log(inbox(data), returning(data), ideas(data), network(data));
data.replies.find(r=>r.id==='r3').parent_id='r1';
console.log(inbox(data)); // r2 replaces r1
