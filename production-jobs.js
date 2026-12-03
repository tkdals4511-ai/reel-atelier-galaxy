/* REEL ATELIER 4.4 – local production manager.
 * Real stage progress, IndexedDB archive capped at 10 finished videos,
 * completion alerts while PWA is alive, and honest interrupted-task status.
 * Does NOT promise that closed browsers can run on-device video encoders.
 */
'use strict';
(function(){
 const DB='reel-atelier-archive-v1',STORE='reels',CURRENT='reel-atelier-current-job-v1';
 const $=id=>document.getElementById(id);
 const stageRanges={analyze:[2,22],artwork:[22,79],encode:[79,98],save:[98,100]};
 let active=null,archiving=false,latestVideo=null,monitor=null;
 function id(){return 'reel-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);}
 function loadStatus(){try{return JSON.parse(localStorage.getItem(CURRENT)||'null');}catch(_){return null;}}
 function persist(){try{if(active)localStorage.setItem(CURRENT,JSON.stringify(active));else localStorage.removeItem(CURRENT);}catch(_){}}
 function updateUI(){
  const meter=$('v4JobPanel');if(!meter)return;
  const record=active;
  meter.hidden=!record;
  if(!record)return;
  $('v4JobPercent').textContent=record.progress+'%';
  $('v4JobProgress').value=record.progress;
  $('v4JobStep').textContent=record.message;
  $('v4JobState').textContent=record.status==='done'?'완료':record.status==='interrupted'?'작업 중단':record.status==='failed'?'제작 실패':'제작 중';
  meter.dataset.jobStatus=record.status;
 }
 function openDb(){return new Promise((resolve,reject)=>{
  const request=indexedDB.open(DB,1);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE,{keyPath:'id'});};
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
 });}
 async function txReadAll(){
  const db=await openDb();
  try{return await new Promise((resolve,reject)=>{
   const t=db.transaction(STORE,'readonly'),q=t.objectStore(STORE).getAll();
   q.onsuccess=()=>resolve(q.result||[]);q.onerror=()=>reject(q.error);
  });}finally{db.close();}
 }
 async function transaction(fn){
  const db=await openDb();
  try{return await new Promise((resolve,reject)=>{
   const t=db.transaction(STORE,'readwrite');let result;
   try{result=fn(t.objectStore(STORE));}catch(e){reject(e);return;}
   t.oncomplete=()=>resolve(result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);
  });}finally{db.close();}
 }
 const sorted=arr=>[...arr].sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));
 const typeName=r=>r.blob?.type?.includes('mp4')?'MP4':r.blob?.type?.includes('webm')?'WebM':'영상';
 function visibleArchive(){
  const target=$('v4LibraryList');if(!target)return;
  target.textContent='보관된 릴스를 확인하는 중…';
  txReadAll().then(rows=>{
   const all=sorted(rows).slice(0,10);
   $('v4LibraryCount').textContent=all.length+'/10';
   target.replaceChildren();
   if(!all.length){const p=document.createElement('p');p.className='v4-library-empty';p.textContent='아직 보관된 릴스가 없습니다.';target.append(p);return;}
   all.forEach((r,i)=>{
    const card=document.createElement('div');card.className='v4-library-row';
    const body=document.createElement('div');body.className='v4-library-info';
    const title=document.createElement('strong');title.textContent=r.title||'AI 릴스 '+(all.length-i);
    const small=document.createElement('small');small.textContent=new Date(r.savedAt).toLocaleString('ko-KR')+' · '+typeName(r);
    body.append(title,small);card.append(body);
    const save=document.createElement('button');save.type='button';save.textContent='저장';save.dataset.save=r.id;
    const del=document.createElement('button');del.type='button';del.textContent='삭제';del.dataset.delete=r.id;
    card.append(save,del);target.append(card);
   });
  }).catch(e=>{target.textContent='보관함을 읽을 수 없습니다: '+e.message;});
 }
 function monitorEncoding(){
  if(monitor)clearInterval(monitor);
  monitor=setInterval(()=>{
   if(!active||active.status!=='working'){clearInterval(monitor);monitor=null;return;}
   if(active.stage!=='encode')return;
   const p=$('exportProgress');
   if(!p)return;
   const n=Math.max(0,Math.min(100,Number(p.value)||0));
   if(n>0)advance('encode',n/100,'영상 합성·인코딩 '+Math.round(n)+'%');
  },450);
 }
 function start(title){
  active={id:id(),title:String(title||'AI 릴스').slice(0,100),status:'working',stage:'analyze',progress:1,message:'예시 릴스 분석 준비 중',startedAt:Date.now()};
  latestVideo=null;persist();updateUI();monitorEncoding();
 }
 function resume(message){
  if(!active){start('복구된 AI 릴스');return;}
  active.status='working';
  active.message=message||'저장된 장면부터 제작을 이어갑니다.';
  // Never reset previously measured progress to zero.
  active.progress=Math.max(1,Math.min(98,Number(active.progress)||1));
  persist();updateUI();monitorEncoding();
 }
  function advance(stage,fraction,message){
  if(!active||active.status!=='working')return;
  const range=stageRanges[stage]||stageRanges.analyze;
  const f=Math.max(0,Math.min(1,Number(fraction)||0));
  const n=Math.round(range[0]+(range[1]-range[0])*f);
  // Never falsely show completion before media validation and archiving.
  active.progress=Math.min(99,Math.max(active.progress,n));active.stage=stage;
  if(message)active.message=String(message).slice(0,160);
  persist();updateUI();
 }
 function fail(reason){
  if(!active)return;
  active.status='failed';active.message=String(reason||'영상 제작 오류').slice(0,180);persist();updateUI();
 }
 async function notifyDone(title){
  if(!('Notification' in window)||Notification.permission!=='granted')return;
  try{
   const reg=await navigator.serviceWorker?.ready;
   if(reg?.showNotification)await reg.showNotification('릴스 제작 완료',{body:title+' · 보관함에서 저장하세요',icon:'./icon-192.png',tag:'reel-atelier-complete',data:{url:location.href}});
   else new Notification('릴스 제작 완료',{body:title});
  }catch(e){console.warn('Completion notification not supported',e);}
 }
 async function enableNotifications(){
  if(!('Notification' in window))return '이 기기는 알림을 지원하지 않습니다.';
  const allowed=await Notification.requestPermission();
  return allowed==='granted'?'완료 알림이 켜졌습니다. 앱이 실행 중일 때 알림을 받을 수 있습니다.':'알림이 허용되지 않았습니다.';
 }
 async function archivedBlob(blob,name){
  if(!(blob instanceof Blob)||blob.size<100)throw Error('영상 파일이 비어 있습니다.');
  if(!/^video\//.test(blob.type))throw Error('동영상 형식이 아닙니다.');
  const fresh={id:active.id,title:active.title||name||'릴스',blob,filename:name||'REEL_ATELIER.mp4',savedAt:Date.now()};
  const all=await txReadAll();
  const evict=sorted(all).slice(9);
  try{
   await transaction(store=>{
    store.put(fresh);
    for(const record of evict)store.delete(record.id);
   });
  }catch(e){throw Error('휴대폰 저장 공간이 부족합니다. 보관함에서 오래된 영상을 정리하세요.');}
  latestVideo=fresh;
  active.progress=100;active.stage='save';active.status='done';active.message='영상 보관이 완료됐습니다.';
  persist();updateUI();visibleArchive();document.dispatchEvent(new Event('reel-atelier-export-archived'));await notifyDone(active.title);
 }
 async function captureDownload(){
  if(archiving||!active||active.status!=='working')return;
  const link=$('downloadLink');
  if(!link||link.hidden||!link.href||!link.href.startsWith('blob:'))return;
  archiving=true;advance('save',.2,'완성된 영상 파일을 보관하고 있습니다.');
  try{
   const res=await fetch(link.href);
   if(!res.ok)throw Error('영상 파일 읽기 실패');
   await archivedBlob(await res.blob(),link.download);
  }catch(e){fail(e.message||'보관 실패');}
  finally{archiving=false;}
 }
 function attachExporter(){
  const link=$('downloadLink');
  if(link)new MutationObserver(()=>{captureDownload().catch(console.warn);}).observe(link,{attributes:true,attributeFilter:['hidden','href','download']});
  const progress=$('exportProgress');
  if(progress)new MutationObserver(()=>{
   if(!active||active.status!=='working')return;
   const value=Math.max(0,Math.min(100,Number(progress.value)||0));
   advance('encode',value/100,'영상 합성·인코딩 '+Math.round(value)+'%');
  }).observe(progress,{attributes:true,attributeFilter:['value']});
  const status=$('exportStatus');
  if(status)new MutationObserver(()=>{
   if(!active||active.status!=='working')return;
   const msg=status.textContent||'';
   if(/실패|오류|지원하지|저장할 수 없|부족/.test(msg) && !/다시 시도합니다/.test(msg)){fail(msg);}
  }).observe(status,{childList:true,characterData:true,subtree:true});
 }
 async function saveFromArchive(r){
  const url=URL.createObjectURL(r.blob);
  const a=document.createElement('a');a.href=url;a.download=r.filename||'REEL_ATELIER.mp4';document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 function bindLibrary(){
  $('v4LibraryList')?.addEventListener('click',async e=>{
   const save=e.target.closest('[data-save]'),del=e.target.closest('[data-delete]');
   if(!save&&!del)return;
   const records=await txReadAll();
   const id=save?.dataset.save||del?.dataset.delete;
   const match=records.find(r=>r.id===id);if(!match)return;
   if(save)await saveFromArchive(match);
   else{await transaction(s=>s.delete(id));visibleArchive();}
  });
  $('v4AlertEnable')?.addEventListener('click',async()=>{
   const result=await enableNotifications();$('v4NotificationNote').textContent=result;
  });
 }
 function restore(){
  const old=loadStatus();
  if(old?.status==='working'){
   // Even if provider task continued server-side, on-device assembly cannot
   // be assumed to have survived. Never display an invented completion.
   old.status='interrupted';
   const pending=window.REEL_ATELIER_FREE_AI?.pendingTasks?.()?.length||0;
   old.message=pending?'휴대폰 합성은 중단됐지만 서버에서 진행 중인 AI 영상 '+pending+'개가 있습니다. 다시 제작하면 기존 서버 작업 번호로 이어서 확인합니다.':'앱이 닫혀 휴대폰에서 실행하던 합성이 중단됐습니다. 예시 릴스로 다시 제작할 수 있습니다.';
  }
  active=old;persist();updateUI();visibleArchive();
 }
 window.REEL_ATELIER_JOBS={
  start,resume,advance,fail,finish:captureDownload,enableNotifications,refresh:visibleArchive,
  get:()=>active?{...active}:null
 };
 document.addEventListener('DOMContentLoaded',()=>{bindLibrary();attachExporter();restore();},{once:true});
})();
