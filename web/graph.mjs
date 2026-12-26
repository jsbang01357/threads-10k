// Browser-only SVG preview. Export the full edge list via network().
export function graph({nodes,edges},limit=40) {
  const svg=(tag,attrs)=>{
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    return el;
  };
  const root=svg('svg',{viewBox:'0 0 540 340',role:'img','aria-label':'Reply network'});
  const dots=nodes.slice(0,Math.max(1,Math.min(limit,80)));
  const positions=new Map(dots.map(({id},i)=>{
    const a=2*Math.PI*(i-1)/Math.max(1,dots.length-1)-.6;
    return [id,i===0?[270,162]:[270+177*Math.cos(a),162+118*Math.sin(a)]];
  }));
  for (const {source,target,weight} of edges) {
    if(!positions.has(source)||!positions.has(target)) continue;
    const [x1,y1]=positions.get(source),[x2,y2]=positions.get(target);
    root.append(svg('line',{x1,x2,y1,y2,stroke:'#94b7fa','stroke-width':Math.min(8,1+weight)}));
  }
  for (const [id,[cx,cy]] of positions) {
    const main=id===dots[0].id;
    root.append(svg('circle',{cx,cy,r:main?19:10,fill:main?'#2458ef':'#142f68',stroke:'white','stroke-width':3}));
    if (main||dots.length<=14) {
      const text=svg('text',{x:cx,y:cy+(main?39:28),'font-size':15,fill:'#13244b','text-anchor':'middle'});
      text.textContent=id.slice(0,16);
      root.append(text);
    }
  }
  return root;
}
