/* REEL ATELIER v3: persistent signature styling and matching Reel covers.
   Only the user's own footage is drawn; this is not an AI video generator. */
'use strict';
(function(){
  const KEY='reel-atelier-signature-v3';
  let settings={theme:'dark',name:'이상민 트레이너',title:''};
  try{settings={...settings,...JSON.parse(localStorage.getItem(KEY)||'{}')};}catch(_){}
  const validText=v=>String(v||'').replace(/\s+/g,' ').trim().slice(0,55);
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(settings));}catch(_){}};
  function palette(){
    return settings.theme==='light'
      ?{base:'#f3eee6',gold:'#af8348',ink:'#182130',white:'#fffaf1',shadow:'rgba(10,17,28,.53)'}
      :{base:'#0d1420',gold:'#e4c28a',ink:'#0d1420',white:'#fff7e8',shadow:'rgba(4,9,16,.68)'};
  }
  function apply(){
    if(!state.scenes)return;
    const p=palette();
    state.scenes.forEach(s=>{
      if(s.signatureApplied!==settings.theme){
        s.captionColor=p.white;
        s.position='bottom';
        s.size='medium';
        if(s.transition==='flash'||s.transition==='slide')s.transition='fade';
        s.signatureApplied=settings.theme;
      }
    });
    drawPreview();autosave();
  }
  const original=drawFrame;
  drawFrame=function(ctx,w,h,t,opt){
    original.call(this,ctx,w,h,t,opt);
    const p=palette();
    ctx.save();
    const line=Math.max(2,Math.round(w*.0036));
    ctx.fillStyle=p.gold;ctx.fillRect(w*.07,h*.086,w*.105,line);
    ctx.font='700 '+Math.round(w*.024)+'px system-ui, sans-serif';
    ctx.fillStyle='#fff9ee';ctx.textAlign='left';ctx.textBaseline='middle';
    ctx.shadowColor=p.shadow;ctx.shadowBlur=Math.round(w*.015);
    ctx.fillText(settings.name,w*.07,h*.114,w*.78);
    ctx.shadowBlur=0;
    ctx.globalAlpha=.92;ctx.fillStyle=p.gold;
    ctx.fillRect(w*.07,h*.909,w*.17,line);
    ctx.restore();
  };
  async function cover(){
    const w=1080,h=1920;
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const ctx=c.getContext('2d',{alpha:false});
    if(!ctx)throw Error('이미지 생성이 지원되지 않는 기기입니다.');
    const i=Math.max(0,state.scenes.findIndex(s=>!!assetById(s.assetId)));
    const s=state.scenes[i];
    if(s){
      const a=assetById(s.assetId);
      if(a?.type==='video'){
        ensureAssetLoaded(a);
        const el=a.element;
        if(el&&el.readyState<2)await new Promise(resolve=>{
          const timer=setTimeout(resolve,5500);
          el.addEventListener('loadeddata',()=>{clearTimeout(timer);resolve();},{once:true});
          el.addEventListener('error',()=>{clearTimeout(timer);resolve();},{once:true});
        });
      }
    }
    const t=state.scenes.slice(0,i).reduce((a,s)=>a+Number(s.duration||0),0)+.2;
    drawFrame(ctx,w,h,t);
    const p=palette();
    const gradient=ctx.createLinearGradient(0,h*.2,0,h*.9);
    gradient.addColorStop(0,'rgba(4,9,18,.07)');
    gradient.addColorStop(.55,'rgba(4,9,18,.60)');
    gradient.addColorStop(1,'rgba(4,9,18,.83)');
    ctx.fillStyle=gradient;ctx.fillRect(0,h*.20,w,h*.70);
    // Center the headline inside the crop-safe central 3:4 region.
    let title=validText(settings.title||state.scenes.map(s=>s.caption).find(s=>String(s||'').trim())||'오늘의 이야기');
    if(title.length>30)title=title.slice(0,29)+'…';
    ctx.font='800 '+Math.round(w*.069)+'px system-ui, sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    const lines=wrapText(ctx,title,w*.76,w*.069).slice(0,3);
    const y=h*.54-(lines.length-1)*w*.052;
    lines.forEach((line,k)=>{
      ctx.strokeStyle='rgba(4,8,13,.72)';ctx.lineWidth=12;ctx.lineJoin='round';
      ctx.strokeText(line,w*.5,y+k*w*.103,w*.77);
      ctx.fillStyle='#fff8ec';ctx.fillText(line,w*.5,y+k*w*.103,w*.77);
    });
    ctx.fillStyle=p.gold;ctx.fillRect(w*.41,h*.68,w*.18,5);
    ctx.font='700 '+Math.round(w*.027)+'px system-ui, sans-serif';
    ctx.fillStyle='#fff5dd';ctx.fillText(settings.name,w*.5,h*.723,w*.7);
    const blob=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('표지 저장 실패')),'image/png'));
    return{blob,name:'REEL_ATELIER_COVER.png'};
  }
  window.REEL_ATELIER_BRAND={
    apply,cover,
    setTheme:v=>{settings.theme=v==='light'?'light':'dark';save();apply();},
    setName:v=>{settings.name=validText(v)||settings.name;save();drawPreview();},
    setTitle:v=>{settings.title=validText(v);save();},
    clearTitle:()=>{settings.title='';save();},
    get:()=>({...settings})
  };
})();