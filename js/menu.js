// Local controls for the scene. Files remain in this tab until explicitly saved.
function createTreeMenu(api){
  const by=id=>document.getElementById(id);
  const body=document.body, panel=by('popover'), input=by('photo-input');
  const audio=by('soundtrack'), music=by('music-toggle'), volume=by('volume');
  const svg='http://www.w3.org/2000/svg';
  const shapes={
    photos:'M5 4h16v14H5z M2 8v13h15 M5 15l5-5 4 4 3-3 4 4 M15 8h.6',
    more:'M4 12h.6 M11.8 12h.6 M19.6 12h.6',
    hand:'M8 11V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 1 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7c0 8-9 11-14 4l-4-6c-1.2-2 1.5-3.5 3-1.8l3 3z',
    close:'M6 6l12 12 M18 6 6 18', add:'M21 13v7H3V4h10 M3 16l5-6 6 6 3-3 4 4 M18 3v7 M14.5 6.5h7 M12 8h.2',
    pause:'M8 5v14M16 5v14', play:'M6 4l13 8-13 8z', full:'M9 4H4v5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
    stars:'M10 3Q10 12 2 13Q10 14 10 22Q11 14 19 13Q11 12 10 3Z M18 2v6M15 5h6',
    heart:'M12 21 4 13C-2 6 6 0 12 7 18 0 26 6 20 13Z', tree:'M12 2 5 11h3l-5 7h18l-5-7h3z M12 18v4',
    shrink:'M3 10h7V3 M21 14h-7v7 M10 10 3 3 M14 14l7 7', left:'M14 5l-7 7 7 7',right:'M10 5l7 7-7 7',
    music:'M9 17V6l12-3v12 M9 10l12-3 M9 17a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0 M21 15a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0',
    replay:'M4 4v6h6 M4 10a8.5 8.5 0 1 1 1.7 8',
    trash:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
    eye:'M2 12q10-16 20 0-10 16-20 0z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    wish:'M3 5h18v14H3z M3 6l9 7 9-7',tune:'M3 7h5m4 0h9M3 17h9m4 0h5 M8 5h4v4H8zM12 15h4v4h-4z',
    help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M9.5 9a2.5 2.5 0 1 1 4 2L12 12.5V14M12 17h.1',
  };
  for(const button of document.querySelectorAll('[data-icon]')){
    const icon=document.createElementNS(svg,'svg'),line=document.createElementNS(svg,'path');
    for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','aria-hidden':'true',
      'stroke-width':['more','pause'].includes(button.dataset.icon)?2.7:1.65,'stroke-linejoin':'round','stroke-linecap':'round'}))icon.setAttribute(k,v);
    line.setAttribute('d',shapes[button.dataset.icon]);icon.append(line);button.prepend(icon);
  }

  let page='',timer,toastTimer,clean=false,idle=false,lastWake=0;
  const sections={library:'我的相册',more:'更多操作',help:'操作指南',wish:'圣诞祝福'};
  const local=false;
  const pending=new Map();
  const selected=new Set();
  let current=[],folder=[],modified=false,draft=[],removed=null,source=-1,book=0;
  let keep=false,busy=false,origin=null,greeting=null;
  const perPage=12;
  function notify(message){
    const note=by('notice');clearTimeout(toastTimer);
    note.textContent=message;note.hidden=false;
    toastTimer=setTimeout(()=>note.hidden=true,2450);
  }
  function wake(){
    if(clean)return;
    const now=performance.now();
    if(!idle&&now-lastWake<160&&timer)return;
    lastWake=now;idle=false;body.classList.remove('idle');
    clearTimeout(timer);
    timer=setTimeout(()=>{
      timer=0;
      if(clean||page||api.paused()||!by('hand-tuning').hidden)return;
      if(document.querySelector('.glass :focus-visible')||
         (matchMedia('(hover: hover)').matches&&document.querySelector('.glass:hover')))return;
      idle=true;body.classList.add('idle');
    },4000);
  }
  function hideUI(on){
    clean=on;clearTimeout(timer);timer=0;
    body.classList.toggle('clean',on);
    if(on){
      api.hands.hideTuning();
      notify('轻点画面或按 H 恢复菜单'+(by('camera-toggle').getAttribute('aria-pressed')==='true'?' · 手势仍在运行':''));
    }else{by('notice').hidden=true;wake()}
  }
  function discardUnused(){
    const kept=new Set(current);
    for(const id of pending.keys())if(!kept.has(id)){
      URL.revokeObjectURL(id);pending.delete(id);
    }
  }
  function show(next){
    if(busy)return;
    if(page==='library'&&next!=='library'){discardUnused();draft=[];selected.clear();removed=null}
    page=next;panel.hidden=!page;panel.scrollTop=0;
    by('panel-title').textContent=sections[page]||'';
    for(const key in sections)by(key).hidden=key!==page;
    by('library-toggle').setAttribute('aria-expanded',String(page==='library'));
    by('more-toggle').setAttribute('aria-expanded',String(!!page&&page!=='library'));
    if(page)api.hands.hideTuning();
    if(page)by('notice').hidden=true;
    if(page==='library'){
      draft=current.slice();selected.clear();removed=null;book=0;origin=null;source=-1;keep=false;
      by('import-info').textContent='支持拖入照片，单张不超过 32 MB。';
      renderLibrary();
    }else by('contact-sheet').replaceChildren();
    if(page==='more'){
      const paused=api.paused();
      by('pause').querySelector('span').textContent=paused?'继续画面':'暂停画面';
      by('pause').querySelector('path').setAttribute('d',shapes[paused?'play':'pause']);
      by('full').querySelector('span').textContent=document.fullscreenElement?'退出全屏':'全屏';
    }
    if(page==='wish'){
      by('recipient').value=greeting?.who||'';by('message').value=greeting?.message||'';
      by('recipient').focus();
    }
    api.interrupt();wake();
  }
  function close(){show('')}
  function toggle(key){show(page===key?'':key)}
  by('library-toggle').onclick=()=>toggle('library');
  by('more-toggle').onclick=()=>toggle('more');
  by('panel-close').onclick=close;
  by('help-toggle').onclick=()=>show('help');
  by('edit-wish').onclick=()=>show('wish');
  for(const back of panel.querySelectorAll('.back'))back.onclick=()=>show('more');
  by('pause').onclick=()=>{close();api.pause()};
  by('full').onclick=()=>{close();api.fullscreen()};
  by('replay').onclick=()=>{close();api.replay()};
  by('tune').onclick=()=>{close();api.hands.toggleTuning()};
  by('clean').onclick=()=>{close();hideUI(true)};
  by('save-wish').onclick=()=>{
    const who=by('recipient').value.trim(),message=by('message').value.trim().replace(/\s+/g,' ');
    greeting=who||message?{who,message}:null;
    by('dedication').firstElementChild.textContent=who?'致 '+who:'';
    by('dedication').lastElementChild.textContent=message||(who?'圣诞快乐':'');
    close();api.repaint();
    notify(!greeting?'已恢复原题字':api.inAlbum()?'回树点灯后显示祝福':'祝福已更新');
  };

  let effects=null,effectLevel=null,burst=null;
  function syncEffectLevel(){
    if(effectLevel)effectLevel.gain.value=audio.paused||audio.muted||audio.error?0:audio.volume*.9;
  }
  function prepareBurst(){
    const AudioContextType=window.AudioContext||window.webkitAudioContext;
    if(!AudioContextType)return;
    try{
      if(!effects){
        effects=new AudioContextType();
        effectLevel=effects.createGain();
        effectLevel.connect(effects.destination);
        syncEffectLevel();
        fetch('assets/starburst.mp3')
          .then(response=>{
            if(!response.ok)throw new Error('Starburst sound unavailable');
            return response.arrayBuffer();
          })
          .then(data=>effects.decodeAudioData(data))
          .then(buffer=>{burst=buffer})
          .catch(()=>{});
      }
      if(effects.state!=='running')effects.resume().catch(()=>{});
    }catch{}
  }
  function playBurst(){
    if(!burst||effects?.state!=='running'||audio.paused||audio.muted||audio.error||!audio.volume)return;
    const hit=effects.createBufferSource();
    hit.buffer=burst;
    hit.connect(effectLevel);
    hit.onended=()=>hit.disconnect();
    hit.start();
  }

  function setVolume(){
    audio.volume=volume.valueAsNumber/100;
    syncEffectLevel();
    by('level').textContent=volume.value+'%';
  }
  try{
    const saved=localStorage.getItem('winterlight-volume');
    if(saved!==null&&Number.isFinite(Number(saved)))volume.value=saved;
  }catch{}
  setVolume();
  volume.oninput=()=>{
    setVolume();
    try{localStorage.setItem('winterlight-volume',volume.value)}catch{}
  };
  const picker=by('track-picker'),trackPlay=by('track-play'),remember=by('remember-track');
  const defaultSong=audio.src;
  const defaultSongName=by('track-name').textContent;
  let custom=null,customUrl='',savedSong=null;
  const musicPreference='christmas-tree-music-enabled';
  let musicEnabled=true;
  try{musicEnabled=localStorage.getItem(musicPreference)!=='off'}catch{}
  function musicState(){
    syncEffectLevel();
    const playing=!audio.paused&&!audio.error;
    music.setAttribute('aria-pressed',String(playing));
    music.title=playing?'暂停背景音乐':'播放背景音乐';
    music.setAttribute('aria-label',music.title);
    trackPlay.setAttribute('aria-label',music.title);
    trackPlay.querySelector('path').setAttribute('d',shapes[playing?'pause':'play']);
  }
  function songLabel(){
    const name=custom?.name||defaultSongName;
    by('track-name').textContent=name;
    by('track-name').title=name;
    const saved=!!custom&&custom===savedSong;
    by('track-kind').textContent=(!custom?'内置配乐':saved?'已记住':'仅本次')+' · 单曲循环';
    by('track-options').hidden=!custom;
    remember.checked=saved;
  }
  function songMessage(message){
    by('track-info').textContent=message;
    if(page!=='more'&&message)notify(message);
  }
  function lockSong(on){
    by('pick-track').disabled=by('restore-track').disabled=remember.disabled=on;
  }
  async function playSong(fromInteraction=false){
    if(fromInteraction)prepareBurst();
    try{
      await audio.play();
      if(!fromInteraction&&!audio.paused)prepareBurst();
    }catch(e){
      if(e.name!=='AbortError'&&(fromInteraction||e.name!=='NotAllowedError')){
        songMessage('播放失败，请重新选择音乐或恢复默认。');
      }
    }
  }
  function clearMusicActivation(){
    window.removeEventListener('click',activateMusic,true);
    window.removeEventListener('keydown',activateMusic,true);
  }
  function activateMusic(event){
    if(!musicEnabled||!audio.volume||!event.isTrusted||event.repeat||event.ctrlKey||event.altKey||event.metaKey)return;
    if(event.type==='keydown'&&['Escape','Tab','Shift'].includes(event.key))return;
    if(event.target instanceof Element&&event.target.closest('#music-toggle,#track-play'))return;
    clearMusicActivation();
    if(audio.paused)void playSong(true);
    else prepareBurst();
  }
  // Browsers that block audible autoplay can start it on the first page interaction.
  if(musicEnabled){
    window.addEventListener('click',activateMusic,true);
    window.addEventListener('keydown',activateMusic,true);
  }
  for(const event of ['play','pause','error'])audio.addEventListener(event,musicState);
  music.onclick=trackPlay.onclick=async()=>{
    clearMusicActivation();
    musicEnabled=audio.paused;
    try{localStorage.setItem(musicPreference,musicEnabled?'on':'off')}catch{}
    songMessage('');
    if(!audio.paused){audio.pause();if(page!=='more')notify('音乐已暂停');return}
    if(!audio.volume){volume.value=40;setVolume()}
    await playSong(true);
    if(!audio.paused&&page!=='more')notify('音乐已播放 · 更多菜单可换音乐');
  };

  // Only a checked "remember" stores a copy, scoped to this browser origin.
  function songStore(action,file){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('christmas-tree-v13',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('music');
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result;
        try{
          const tx=db.transaction('music',action==='get'?'readonly':'readwrite');
          const songs=tx.objectStore('music');
          const request=action==='put'?songs.put(file,'chosen'):songs[action]('chosen');
          tx.oncomplete=()=>resolve(request.result);
          tx.onabort=()=>reject(tx.error);
        }catch(err){reject(err)}
        finally{db.close()}
      };
    });
  }
  // Test a new file off the active player, so a failed import won't interrupt playback.
  function playable(url){
    return new Promise(resolve=>{
      const test=new Audio();
      const timer=setTimeout(()=>finish(false),10000);
      function finish(ok){
        clearTimeout(timer);
        test.oncanplay=test.onerror=null;
        test.removeAttribute('src');test.load();
        resolve(ok);
      }
      test.preload='auto';test.oncanplay=()=>finish(true);test.onerror=()=>finish(false);
      test.src=url;
    });
  }
  async function changeSong(file,restoring=false){
    lockSong(true);songMessage('');
    let url='';
    try{
      if(file){
        url=URL.createObjectURL(file);
        if(!file.size||!await playable(url)){
          if(restoring)await songStore('delete');
          songMessage(restoring?'上次的音乐不可用，已恢复默认。':'无法播放此文件，请换一首 MP3 或 WAV。');
          return;
        }
      }
      if(!file&&savedSong){await songStore('delete');savedSong=null}
      const resume=!audio.paused;
      audio.pause();
      audio.src=url||defaultSong;
      audio.load();
      if(customUrl)URL.revokeObjectURL(customUrl);
      customUrl=url;url='';custom=file;
      if(restoring)savedSong=file;
      songLabel();musicState();
      if(resume)await playSong();
    }catch{songMessage('未能切换音乐，请检查浏览器存储或重新选择文件。')}
    finally{
      if(url)URL.revokeObjectURL(url);
      lockSong(false);
    }
  }
  by('pick-track').onclick=()=>picker.click();
  picker.onchange=()=>{
    const file=picker.files[0];picker.value='';
    if(file)changeSong(file);
  };
  by('restore-track').onclick=()=>changeSong(null);
  remember.onchange=async()=>{
    lockSong(true);
    try{
      const save=remember.checked;
      await songStore(save?'put':'delete',custom);
      savedSong=save?custom:null;
      songMessage(save?'已保存在此浏览器，下次同端口启动时可用。':'已取消记住，本次仍可播放。');
    }catch{songMessage('浏览器存储不可用，未更改保存设置。')}
    finally{songLabel();lockSong(false)}
  };
  lockSong(true);
  songStore('get')
    .then(file=>file?changeSong(file,true):undefined)
    .catch(()=>{})
    .finally(()=>{
      lockSong(false);
      if(musicEnabled&&audio.paused&&audio.volume)void playSong();
    });

  function setStorage(save){
    keep=save&&local;
    by('temp').setAttribute('aria-pressed',String(!keep));
    by('keep').setAttribute('aria-pressed',String(keep));
    by('keep').hidden=!local;
    by('keep').disabled=!local;
    by('save-hint').textContent=!local?'照片只在当前页面展示，刷新后恢复示例相册。':keep?
      '将临时照片复制到本机 img。排序和移除只在本页生效。':'刷新后恢复本机相册，原图保持不变。';
  }
  const singleIndex=()=>selected.size===1?draft.indexOf(selected.values().next().value):-1;
  function move(from,to){
    if(from===to||from<0||to<0||from>=draft.length||to>=draft.length)return;
    if(removed){removed=null;by('import-info').textContent='已更新展示顺序。'}
    draft.splice(to,0,draft.splice(from,1)[0]);
    if(selected.size<2){selected.clear();selected.add(draft[to])}
    book=Math.floor(to/perPage);renderLibrary();
  }
  function selection(){
    const count=selected.size,index=singleIndex(),total=draft.length;
    by('photo-info').textContent=count?'已选 '+count+' / '+total+' 张':
      total?total+' 张 · 点击多选，拖动排序':'暂无照片，星星会继续环绕';
    by('select-all').hidden=count===total;
    by('clear-selection').hidden=!count;
    by('tile-tools').hidden=!count;
    by('earlier').hidden=by('later').hidden=count!==1;
    by('earlier').disabled=index<=0;
    by('later').disabled=index<0||index>=total-1;
    by('remove-photo').querySelector('span').textContent=count>1?'移除所选 '+count+' 张':'移除';
    for(const tile of by('contact-sheet').children)
      tile.setAttribute('aria-pressed',String(selected.has(draft[tile.dataset.index])));
  }
  function renderLibrary(){
    const sheet=by('contact-sheet');
    const pages=Math.max(1,Math.ceil(draft.length/perPage));
    book=Math.min(book,pages-1);
    by('pager').hidden=pages<2;
    by('page-number').textContent=(book+1)+' / '+pages;
    by('prev-page').disabled=!book;by('next-page').disabled=book===pages-1;
    by('total').textContent=current.length;
    by('undo-remove').hidden=!removed;
    sheet.replaceChildren();
    for(let i=book*perPage;i<Math.min((book+1)*perPage,draft.length);i++){
      const id=draft[i],tile=document.createElement('button'),pic=document.createElement('img');
      tile.dataset.index=i;tile.draggable=true;tile.setAttribute('aria-label','选择第 '+(i+1)+' 张照片');
      pic.alt='';pic.decoding='async';pic.loading='lazy';pic.draggable=false;
      pic.onerror=()=>{pic.hidden=true;tile.title='图片不可用，展示时将用星星代替'};
      pic.src=pending.get(id)?.thumb||id;
      const n=document.createElement('span');n.textContent=i+1;tile.append(pic,n);
      tile.onclick=()=>{if(!selected.delete(id))selected.add(id);selection()};
      tile.ondragstart=e=>{source=i;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(i))};
      tile.ondragover=e=>{if(source>=0){e.preventDefault();tile.classList.add('over')}};
      tile.ondragleave=()=>tile.classList.remove('over');
      tile.ondrop=e=>{if(source>=0){e.preventDefault();tile.classList.remove('over');move(source,i);source=-1}};
      tile.ondragend=()=>{source=-1;tile.classList.remove('over')};
      sheet.append(tile);
    }
    selection();setStorage(keep);
  }
  function block(on){
    busy=on;
    for(const el of [by('utilities'),panel])el.inert=on;
  }
  async function add(files){
    if(!files.length||busy)return;
    if(page!=='library')show('library');
    const keys=new Set(draft.map(id=>pending.get(id)?.key).filter(Boolean));
    const start=draft.length;
    let skipped=0,repeated=0;
    block(true);
    try{
      for(const [i,file] of files.entries()){
        by('import-info').textContent='正在检查照片 '+(i+1)+' / '+files.length;
        if(!/\.(jpe?g|png|webp|avif|bmp)$/i.test(file.name)||!file.size||file.size>32*1024*1024){skipped++;continue}
        let bitmap;
        try{
          const key=crypto.subtle
            ?new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())).join('-')
            :[file.name,file.size,file.lastModified].join('|');
          if(keys.has(key)){repeated++;continue}
          bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
          const thumb=document.createElement('canvas'),ratio=Math.min(1,180/Math.max(bitmap.width,bitmap.height));
          thumb.width=Math.max(1,Math.round(bitmap.width*ratio));
          thumb.height=Math.max(1,Math.round(bitmap.height*ratio));
          thumb.getContext('2d').drawImage(bitmap,0,0,thumb.width,thumb.height);
          const id=URL.createObjectURL(file);
          pending.set(id,{file,key,thumb:thumb.toDataURL('image/jpeg',.78)});
          keys.add(key);draft.push(id);
        }catch{skipped++}finally{bitmap?.close()}
      }
      const n=draft.length-start;
      if(n){book=Math.floor(start/perPage);removed=null}
      by('import-info').textContent=['已添加 '+n+' 张',repeated?'重复 '+repeated+' 张':'',
        skipped?'格式不支持、损坏或过大 '+skipped+' 张':''].filter(Boolean).join(' · ');
      renderLibrary();
    }finally{block(false)}
  }
  by('prev-page').onclick=()=>{book--;renderLibrary()};
  by('next-page').onclick=()=>{book++;renderLibrary()};
  by('earlier').onclick=()=>{const i=singleIndex();move(i,i-1)};
  by('later').onclick=()=>{const i=singleIndex();move(i,i+1)};
  by('select-all').onclick=()=>{for(const id of draft)selected.add(id);selection()};
  by('clear-selection').onclick=()=>{selected.clear();selection()};
  by('remove-photo').onclick=()=>{
    if(!selected.size)return;
    removed={photos:draft,page:book};
    draft=draft.filter(id=>!selected.has(id));
    by('import-info').textContent='已移除 '+selected.size+' 张，原图保留。';
    selected.clear();renderLibrary();
  };
  by('undo-remove').onclick=()=>{
    if(!removed)return;
    draft=removed.photos;book=removed.page;removed=null;selected.clear();
    by('import-info').textContent='已撤销上次移除。';renderLibrary();
  };
  by('temp').onclick=()=>setStorage(false);
  by('keep').onclick=()=>setStorage(true);
  by('add-photo').onclick=()=>input.click();
  input.onchange=()=>{const files=Array.from(input.files);input.value='';add(files)};
  by('apply').onclick=async()=>{
    if(busy)return;
    let failed=0,saved=0,duplicate=0;
    const aliases=new Map();
    block(true);
    try{
      if(keep){
        for(const id of draft){
          const item=pending.get(id);
          if(!item)continue;
          by('import-info').textContent='正在保存第 '+(saved+failed+duplicate+1)+' 张照片…';
          try{
            const res=await fetch('save-photo',{method:'POST',body:item.file,
              headers:{'Content-Type':'application/octet-stream','X-Album-Action':'save-local'}});
            if(!res.ok)throw Error();
            const result=await res.json();
            if(result.duplicate)duplicate++;else saved++;
            aliases.set(id,result.id);
          }catch{failed++}
        }
      }
      const before=new Set(current.map(id=>aliases.get(id)||id));
      current=Array.from(new Set(draft.map(id=>aliases.get(id)||id)));
      const fresh=current.filter(id=>!before.has(id));
      modified=true;
      by('total').textContent=current.length;
      api.apply(current,fresh,origin,aliases);
    }finally{block(false)}
    close();
    const status=[saved?'已保存 '+saved+' 张':'',duplicate?'已存在 '+duplicate+' 张':'',
      failed?failed+' 张保存失败，仅本页展示':''].filter(Boolean).join(' · ');
    notify(status||(current.length?'本次展示 '+current.length+' 张照片':'已切换至星光展示'));
  };

  const drop=by('drop-zone');
  const isFile=e=>e.dataTransfer?.types.includes('Files');
  let dragTimer;
  window.addEventListener('dragover',e=>{
    if(!isFile(e))return;
    e.preventDefault();drop.hidden=busy;
    clearTimeout(dragTimer);dragTimer=setTimeout(()=>drop.hidden=true,500);
  });
  window.addEventListener('drop',e=>{
    if(!isFile(e))return;
    e.preventDefault();drop.hidden=true;
    if(busy)return;
    if(clean)hideUI(false);
    if(page!=='library')show('library');
    origin=[e.clientX/innerWidth-.5,1-e.clientY/innerHeight];
    add(Array.from(e.dataTransfer.files));
  });
  window.addEventListener('pointerdown',e=>{
    if(clean){hideUI(false);e.stopPropagation();return}
    wake();
    if(page&&!e.target.closest('#popover,#utilities')){
      if(!busy)close();
      if(e.target.id==='night')e.stopPropagation();
    }
  },true);
  for(const event of ['pointermove','focusin','wheel','focusout'])window.addEventListener(event,wake,{passive:true});
  document.addEventListener('fullscreenchange',wake);
  wake();
  return {
    busy:()=>busy||!!page,close,
    playBurst,
    blob:id=>pending.get(id)?.file,
    load(ids){
      if(!ids)return current;
      if(modified){
        const old=new Set(folder),next=new Set(ids);
        current=current.filter(id=>pending.has(id)||next.has(id));
        const known=new Set(current);
        for(const id of ids)if(!known.has(id)&&!old.has(id))current.push(id);
      }else current=ids.slice();
      folder=ids.slice();
      by('total').textContent=current.length;
      if(page==='library'&&!busy&&!draft.length){draft=current.slice();renderLibrary()}
      return current;
    },
    keys(e,k){
      wake();
      if(busy)return true;
      if(page){
        if(k==='escape'){e.preventDefault();close()}
        return true;
      }
      if((k==='h'&&!e.shiftKey)||(k==='escape'&&clean)){
        e.preventDefault();if(!e.repeat)hideUI(!clean);return true;
      }
      return false;
    },
    caption(show){
      const wish=by('dedication');
      const visible=show&&!!greeting;
      if(wish.hidden===visible)wish.hidden=!visible;
      return !!greeting;
    },
    notify,wake
  };
}
