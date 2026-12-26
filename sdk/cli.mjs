#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createServer } from 'node:http';
import { analyze, convert, fromExport, recipes, version } from './dist/sdk.mjs';
import { createMock, simulate } from './dist/mock.mjs';
import { sample } from './dist/sample.mjs';

const print = x => console.log(JSON.stringify(x,null,2));
try {
  const {positionals:[command,file],values:opt} = parseArgs({allowPositionals:true,options:{
    sample:{type:'boolean'},explain:{type:'boolean'},map:{type:'string'},now:{type:'string'},
    mode:{type:'string'},size:{type:'string'},port:{type:'string'},help:{type:'boolean'},version:{type:'boolean'}
  }});
  const mock = {mode:opt.mode, size:opt.size===undefined ? undefined : Number(opt.size)};
  if (opt.version) console.log(version);
  else if (!command || opt.help) console.log('threads-10k <'+Object.keys(recipes).join('|')+'|convert> [file.json | --sample] [--map columns.json] [--now seconds] [--explain]\nthreads-10k <mock|simulate> [--port 8788] [--size 175] [--mode ok|expired|rate|retry|failure]');
  else if (command==='simulate') print(await simulate(mock));
  else if (command==='mock') {
    const request=createMock(mock);
    const server=createServer(async (req,res)=>{
      try {
        const result=await request(req.url);
        res.writeHead(result.status,Object.fromEntries(result.headers));
        res.end(await result.text());
      } catch { res.writeHead(400); res.end(); }
    });
    server.on('error',e=>{console.error(e.code); process.exitCode=1;});
    server.listen(Number(opt.port??8788),'127.0.0.1',()=>console.error('http://127.0.0.1:'+server.address().port+'/p1/conversation?limit=100'));
  } else {
    const raw=opt.sample ? sample() : JSON.parse(readFileSync(!file || file==='-' ? 0 : file,'utf8'));
    const mapping=opt.map ? JSON.parse(readFileSync(opt.map,'utf8')) : {};
    const now=opt.now==null ? undefined : Number(opt.now);
    if (command==='convert') print(raw.settings ? fromExport(raw,now) : convert(now==null ? raw : {...raw,now},mapping));
    else print(analyze(command,raw,{mapping,now,explain:opt.explain}));
  }
} catch (e) {
  console.error(e instanceof SyntaxError ? 'Invalid JSON' : e.message);
  process.exitCode=1;
}
