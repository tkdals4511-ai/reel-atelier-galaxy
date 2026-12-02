/* REEL ATELIER 2.5 – native Galaxy share intake.
   Stores incoming video exclusively in on-device IndexedDB.
   A shared Instagram URL does not contain its source video. */
'use strict';
(function(){
  const DB='reel-atelier-share-v1';
  function openDb(){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open(DB,1);
      request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('items'))request.result.createObjectStore('items');};
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
  }
  async function takeSavedShare(){
    const db=await openDb();
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('items','readonly');
        const req=tx.objectStore('items').get('latest');
        req.onsuccess=()=>resolve(req.result);
        req.onerror=()=>reject(req.error);
      });
    }finally{db.close();}
  }
  async function forgetShare(){
    const db=await openDb();
    try{await new Promise((resolve,reject)=>{
      const tx=db.transaction('items','readwrite');
      tx.objectStore('items').delete('latest');
      tx.oncomplete=resolve;
      tx.onerror=()=>reject(tx.error);
    });}finally{db.close();}
  }
  function notice(title,detail,isBad=false){
    const studio=document.getElementById('quickStudio');
    if(!studio)return;
    let view=document.getElementById('qShareNotice');
    if(!view){
      view=document.createElement('div');view.id='qShareNotice';
      view.setAttribute('role','status');view.setAttribute('aria-live','polite');
      view.style.cssText='background:#172838;color:#f1ede3;border:1px solid #ba985f;padding:15px;border-radius:13px;margin:0 0 16px;line-height:1.55;font-size:13px;';
      const heading=studio.querySelector('.q-steps');
      heading?.insertAdjacentElement('afterend',view);
    }
    view.style.borderColor=isBad?'#cc8066':'#ba985f';
    view.replaceChildren();
    const head=document.createElement('strong');head.textContent=title;
    const body=document.createElement('p');body.style.cssText='margin:6px 0 0;color:#bbcad9;font-size:12px;line-height:1.7;';body.textContent=detail;
    view.append(head,body);
  }
  async function consume(){
    const url=new URL(location.href);
    const failure=url.searchParams.get('error');
    if(failure){
      notice('파일 가져오기에 실패했습니다',failure==='large'?'영상 파일이 너무 큽니다. 갤럭시 갤러리에서 짧은 버전으로 저장한 뒤 다시 시도해 주세요.':'휴대폰 저장 공간 또는 공유 기능을 확인해 주세요.',true);
      return;
    }
    let share=null;
    try{share=await takeSavedShare();}catch(e){console.warn(e);}
    if(!share)return;
    if(share.file instanceof Blob && share.file.size>0){
      const filename=share.file.name||'instagram-reference.mp4';
      const type=share.file.type||(filename.match(/\.(mp4|mov|webm)$/i)?'video/mp4':'');
      const file=share.file instanceof File?share.file:new File([share.file],filename,{type});
      if(type.startsWith('video/')){
        notice('영상 받기 완료','갤럭시로 공유된 실제 영상 파일을 받아 AI 분석을 시작합니다.');
        const quick=window.REEL_ATELIER_QUICK;
        if(!quick?.importReference){
          notice('앱 업데이트가 필요합니다','앱 하단에서 업데이트를 확인한 뒤 다시 공유해 주세요.',true);return;
        }
        try{
          await quick.importReference(file);
          if(state.ref && state.ref.file && state.ref.name===file.name){
            await forgetShare();
            notice('참고 릴스를 가져왔습니다','자동 분석 결과에서 필요한 사진과 영상만 확인하고 올려주세요.');
          }else{
            notice('영상 처리 확인 필요','공유한 영상을 자동 분석하지 못했습니다. 위의 파일 버튼으로 다시 선택해 주세요.',true);
          }
        }catch(e){notice('분석 실패','동영상 코덱 또는 갤럭시 메모리 문제일 수 있습니다. 갤러리에서 MP4로 내보낸 뒤 다시 시도하세요.',true);}
      }else if(type.startsWith('image/')){
        try{await addAssets([file]);await forgetShare();notice('사진 받기 완료','사진이 내 소재에 추가됐습니다. 예시 릴스 분석 후 컷에 자동 배치할 수 있습니다.');}
        catch(e){notice('사진 저장 실패',e.message||'저장 공간을 확인해 주세요.',true);}
      }else{notice('지원하지 않는 파일입니다','영상 파일(MP4)이나 사진을 공유해 주세요.',true);}
    }else{
      const input=[share.url,share.text,share.title].filter(Boolean).join(' ');
      if(/instagram\.com/i.test(input)){
        notice('인스타그램 링크가 도착했습니다','인스타그램 공유 버튼은 영상이 아니라 링크만 보낼 수 있습니다. 릴스에서 공유 → 다운로드가 허용되면 갤럭시에 저장하고, 갤러리에서 해당 영상 → 공유 → REEL ATELIER를 선택하세요.');
      }else{notice('파일 대신 글자가 공유됐습니다','실제 동영상 파일을 갤러리에서 선택해 공유해 주세요.',true);}
      await forgetShare();
    }
    if(url.searchParams.has('incoming')){url.searchParams.delete('incoming');history.replaceState(null,'',url.pathname+url.search+url.hash);}
  }
  window.addEventListener('load',()=>{consume().catch(e=>{console.warn(e);notice('공유 파일 확인 실패','앱을 다시 실행하고 갤러리에서 파일을 선택해 주세요.',true);});},{once:true});
})();