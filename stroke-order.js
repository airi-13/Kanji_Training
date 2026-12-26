// KanjiVG と同じ109×109の座標系。筆跡はこの問題の画面内でだけ扱う。
const StrokeOrder = (() => {
  const ns='http://www.w3.org/2000/svg';
  const N=20;
  function svg(name,attrs={}) {
    const el=document.createElementNS(ns,name);
    for(const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    return el;
  }
  function outline(letter) {
    const frame=svg('svg',{viewBox:'0 0 109 109',class:'trace',role:'img'});
    frame.append(svg('path',{d:'M54.5 0V109M0 54.5H109',stroke:'#d4dae2','stroke-width':'.5','stroke-dasharray':'2 2'}));
    const paths=strokeData[letter].map(d=>svg('path',{d,class:'guide'}));
    frame.append(...paths);
    return {frame,paths};
  }
  function sample(path) {
    const length=path.getTotalLength();
    const points=Array.from({length:N+1},(_,j)=>path.getPointAtLength(length*j/N));
    return {length,points};
  }
  const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
  const cost=(a,b)=>a.points.reduce((sum,p,i)=>sum+dist(p,b.points[i]),0)/(N+1);
  // 各画を弧長に沿って等間隔に標本化し、画の長さ・始点・終点・向き・位置を比較。
  function check(guides,drawn) {
    if (guides.length!==drawn.length) return Math.min(guides.length,drawn.length);
    return drawn.findIndex((line,i)=>{
      const ref=guides[i];
      const err=cost(line,ref);
      const a=line.points[0],b=line.points[N], start=ref.points[0],end=ref.points[N];
      if(line.length<ref.length*.46 || line.length>ref.length*1.75+5 ||
         err>8 || dist(a,start)>13 || dist(b,end)>13 ||
         dist(a,start)+dist(b,end)>=dist(a,end)+dist(b,start)) return true;
      return guides.some((other,j)=>j!==i && cost(line,other)+.45<err);
    });
  }
  function show(host,letter,finish) {
    const {frame,paths}=outline(letter);
    const drawn=[];
    const status=document.createElement('div');
    status.className='traceStatus';
    status.setAttribute('aria-live','polite');
    frame.setAttribute('aria-label',letter+'の書き順。薄い線を一画ずつなぞってください');
    const buttons=document.createElement('div');
    buttons.className='traceTools';
    buttons.innerHTML='<button>一画もどす</button><button>消す</button><button class="primary">判定する</button>';
    const [undo,clear,submit]=buttons.children;
    host.append(frame,status,buttons);
    const guides=paths.map(sample);
    let pen,active=null;
    function refresh(){
      status.textContent=drawn.length+' / '+paths.length+' 画';
      undo.disabled=clear.disabled=active!==null||!drawn.length;
      submit.disabled=active!==null||drawn.length!==paths.length;
    }
    function point(e) {
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(frame.getScreenCTM().inverse());
      return p.x.toFixed(2)+' '+p.y.toFixed(2);
    }
    frame.onpointerdown=e=>{
      if(active!==null||drawn.length>=paths.length||e.button!==0)return;
      e.preventDefault();
      active=e.pointerId;
      frame.setPointerCapture(active);
      pen=svg('path',{d:'M'+point(e),class:'ink'});
      frame.append(pen);
      refresh();
    };
    frame.onpointermove=e=>{
      if(e.pointerId===active) pen.setAttribute('d',pen.getAttribute('d')+'L'+point(e));
    };
    frame.onpointerup=e=>{
      if(e.pointerId!==active)return;
      frame.onpointermove(e);
      active=null;
      if(pen.getTotalLength()<1) pen.remove();
      else drawn.push(pen);
      refresh();
    };
    frame.onlostpointercapture=frame.onpointercancel=e=>{
      if(e.pointerId===active){pen.remove();active=null;refresh();}
    };
    undo.onclick=()=>{drawn.pop()?.remove();refresh();};
    clear.onclick=()=>{for(const p of drawn.splice(0)) p.remove();refresh();};
    submit.onclick=()=>finish(check(guides,drawn.map(sample)));
    refresh();
  }
  function model(host,letter,wrong=-1) {
    const {frame,paths}=outline(letter);
    frame.classList.add('model');
    frame.setAttribute('aria-label',letter+'の正しい書き順');
    const lines=paths.map(p=>svg('path',{d:p.getAttribute('d'),class:'ink'}));
    const controls=document.createElement('div');
    controls.className='traceTools';
    controls.innerHTML='<button>前の画</button><button>最初から再生</button><button>次の画</button>';
    const [prev,play,next]=controls.children;
    const label=document.createElement('div');
    label.className='traceStatus';
    host.append(frame,label,controls);
    let cursor,token=0;
    function step(n,auto){
      const id=++token;
      cursor=n;
      label.textContent=(n+1)+' / '+paths.length+' 画';
      prev.disabled=n===0;
      next.disabled=n===paths.length-1;
      lines.forEach((line,i)=>{
        line.getAnimations().forEach(a=>a.cancel());
        if(i>n) line.remove();
        else {
          line.style.stroke=i===n?'#db0015':'#25344b';
          frame.append(line);
        }
      });
      const len=paths[n].getTotalLength();
      const a=lines[n].animate([{strokeDasharray:len,strokeDashoffset:len},{strokeDasharray:len,strokeDashoffset:0}],{duration:500});
      if(auto && n+1<lines.length) a.onfinish=()=>setTimeout(()=>{
        if(token===id && frame.isConnected && frame.getClientRects().length) step(n+1,true);
      },210);
    }
    prev.onclick=()=>step(cursor-1,false);
    next.onclick=()=>step(cursor+1,false);
    play.onclick=()=>step(0,true);
    step(Math.max(wrong,0),wrong<0);
  }
  return {show,model,sample,check,outline};
})();
