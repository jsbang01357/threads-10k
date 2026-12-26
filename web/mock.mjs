// Local, synthetic subset for testing pagination. No forwarding or token handling.
export function createMock({size=175,mode='ok'}={}) {
  if (!Number.isInteger(size) || size<0 || size>10000 || !['ok','expired','rate','retry','failure'].includes(mode)) throw new RangeError('Invalid mock options');
  let failed=false;
  return async function request(path) {
    const u=new URL(path,'http://localhost');
    const json=(body,status=200,headers={})=>Response.json(body,{status,headers});
    const error=(status,code,message)=>json({error:{code,message}},status,status===429 ? {'Retry-After':'1'} : {});
    if(!/^\/(v1\.0\/)?[\w-]+\/(conversation|replies)$/.test(u.pathname)) return error(404,100,'Unknown endpoint');
    const after=u.searchParams.get('after') ?? '0';
    const start=Number(after), limit=Number(u.searchParams.get('limit') ?? 100);
    if(!/^\d+$/.test(after) || start>size || !Number.isInteger(limit) || limit<1 || limit>100) return error(400,100,'Invalid limit or cursor');
    if(mode==='expired') return error(401,190,'Token expired');
    if(mode==='rate' || (mode==='retry' && start && !failed)) { failed=true; return error(429,4,'Try again'); }
    if(mode==='failure' && start) return error(503,2,'Page unavailable');
    const end=Math.min(size,start+limit);
    const data=Array.from({length:end-start},(_,i)=>{
      const n=start+i+1;
      return {id:String(n),username:'reader_'+n,text:'Question '+n+'?',timestamp:new Date((1798160000-n)*1000).toISOString(),replied_to:{id:u.pathname.split('/').at(-2)}};
    });
    const paging={};
    if(end<size) {
      paging.cursors={after:String(end)};
      paging.next=u.pathname+'?limit='+limit+'&after='+end;
    }
    return json({data,paging});
  };
}

export async function simulate(options) {
  const request=createMock(options), pages=[];
  let path='/p1/conversation?limit=100', total=0, retried=false;
  while(path) {
    const response=await request(path), {data,paging,error}=await response.json();
    pages.push({path,status:response.status,count:data?.length ?? 0});
    if(response.status===429 && !retried) { retried=true; continue; }
    if(error) return {pages,total,complete:false,error};
    total+=data.length;
    path=paging.next;
  }
  return {pages,total,complete:true};
}
