const gestureMessages = {"request": "正在请求摄像头权限", "connected": "摄像头已连接，等待画面", "loading": "正在加载手势模型", "ready": "手势模型已就绪，正在检查画面", "streaming": "已收到摄像头画面，手势识别中", "black": "摄像头已连接，收到的画面全黑", "unchecked": "已收到视频帧，画面检测不可用", "waiting": "摄像头已连接，正在等待新画面", "paused": "手势取帧已暂停", "off": "摄像头已关闭", "ended": "摄像头已断开", "local_required": "请用支持摄像头访问的浏览器，通过 HTTPS 打开试玩页。", "permission": "摄像头访问未获许可", "not_found": "未找到可用摄像头", "not_readable": "无法读取摄像头，请检查是否被占用", "camera_error": "摄像头启动或取帧失败", "model_error": "手势模型加载或推理失败", "model_timeout": "手势模型初始化超时", "open": "识别到张掌", "fist": "识别到握拳", "pinch": "识别到捏合", "heart": "识别到比心", "left": "向左挥手，向左环绕换片", "right": "向右挥手，向右环绕换片", "slow": "已收到画面，手势识别暂时偏慢"};
const handPaths = [
  [0,1,2,3,4], [5,6,7,8], [9,10,11,12], [13,14,15,16], [17,18,19,20],
  [0,5,9,13,17,0],
];
const poseNames = {open:'张掌', fist:'握拳', pinch:'捏合', heart:'比心', left:'向左挥动', right:'向右挥动'};

function handStatus(closePreview) {
  const messages = typeof gestureMessages === 'undefined'
    ? {local_required: '请用本机启动器打开手势功能'}
    : gestureMessages;
  const panel = document.createElement('aside');
  panel.id = 'hand-status';
  panel.hidden = true;
  panel.setAttribute('aria-label', '摄像头预览');
  const frame = document.createElement('div');
  frame.className = 'camera-preview';
  frame.hidden = true;
  const view = document.createElement('canvas');
  view.width = 256;
  view.height = 192;
  view.setAttribute('aria-hidden', 'true');
  const ink = view.getContext('2d', {alpha:false});
  const close = document.createElement('button');
  close.className = 'camera-close';
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', '关闭手势和摄像头');
  close.addEventListener('click', closePreview);
  frame.append(view, close);

  const caption = document.createElement('div');
  caption.className = 'camera-status';
  caption.setAttribute('role', 'status');
  const message = document.createElement('div');
  const details = document.createElement('small');
  caption.append(message, details);
  const guide = document.createElement('details');
  guide.className = 'hand-help';
  guide.hidden = true;
  const heading = document.createElement('summary');
  heading.textContent = '手势操作';
  const instructions = document.createElement('dl');
  for (const [gesture, action] of [
    ['张掌', '散开星河'],
    ['左右挥动', '换一张照片'],
    ['捏合保持', '放大或收起'],
    ['握拳保持', '回树点灯'],
    ['双手比心', '切换爱心'],
  ]) {
    const term = document.createElement('dt');
    term.textContent = gesture;
    const description = document.createElement('dd');
    description.textContent = action;
    instructions.append(term, description);
  }
  guide.append(heading, instructions);
  panel.append(frame, caption, guide);
  document.getElementById('control-dock').prepend(panel);

  let state = '';
  let input = '';
  let lastGesture = '';
  let preview = false;
  let noticeTimer = 0;
  let handCount = 0;
  let candidate = '';
  let hint = '';

  function clearView() {
    ink.fillStyle = '#070d17';
    ink.fillRect(0, 0, view.width, view.height);
  }

  function draw(image, hands = []) {
    if (!preview) return;
    const scale = Math.min(view.width / image.width, view.height / image.height);
    const w = image.width * scale, h = image.height * scale;
    const x = (view.width - w) / 2, y = (view.height - h) / 2;
    clearView();
    ink.save();
    ink.translate(x + w, y);
    ink.scale(-1, 1);
    ink.drawImage(image, 0, 0, w, h);
    ink.restore();
    for (const {points} of hands) {
      ink.beginPath();
      for (const path of handPaths) {
        const first = points[path[0]];
        ink.moveTo(x + first[0]*h, y + first[1]*h);
        for (let i=1; i<path.length; i++) {
          const p = points[path[i]];
          ink.lineTo(x + p[0]*h, y + p[1]*h);
        }
      }
      ink.lineCap = 'round';
      ink.lineJoin = 'round';
      ink.strokeStyle = '#081c26';
      ink.lineWidth = 3.6;
      ink.stroke();
      ink.strokeStyle = '#7ff4d2';
      ink.lineWidth = 1.8;
      ink.stroke();
      ink.beginPath();
      for (const [px,py] of points) {
        ink.moveTo(x + px*h + 1.65, y + py*h);
        ink.arc(x + px*h, y + py*h, 1.65, 0, Math.PI*2);
      }
      ink.fillStyle = '#d4fff2';
      ink.fill();
    }
  }

  function renderMessage() {
    if (state !== 'streaming') {
      message.textContent = messages[state];
      return;
    }
    const tracked = handCount === 1 ? '已检测到手' : '已检测到双手';
    message.textContent = handCount
      ? [tracked, poseNames[candidate]].filter(Boolean).join(' · ')
      : '等待手掌入镜';
  }

  function updateDetails() {
    details.textContent = hint || lastGesture || input;
    details.title = input;
  }

  function log(code) {
    console.info('[手势]', messages[code]);
  }

  return {
    draw,
    clearView,
    detection(count) {
      if (count === handCount) return;
      handCount = count;
      panel.dataset.hands = String(count);
      if (!count) this.candidate('');
      if (state === 'streaming') renderMessage();
    },
    candidate(value, nextHint = '') {
      if (candidate === value && hint === nextHint) return;
      candidate = value;
      hint = nextHint;
      panel.dataset.pose = value;
      if (state === 'streaming') renderMessage();
      updateDetails();
    },
    preview(enabled) {
      clearTimeout(noticeTimer);
      preview = enabled;
      handCount = 0;
      panel.dataset.hands = '0';
      this.candidate('');
      clearView();
      frame.hidden = !enabled;
      guide.hidden = !enabled;
      guide.open = enabled;
      panel.hidden = !enabled;
    },
    show(code) {
      if (code === state && !panel.hidden) return;
      const changed = code !== state;
      state = code;
      panel.dataset.state = code;
      renderMessage();
      panel.hidden = !preview && code === 'off';
      if (!preview && code !== 'off') {
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => { panel.hidden = true; }, 6500);
      }
      if (changed) log(code);
    },
    source(name) {
      input = name;
      lastGesture = '';
      updateDetails();
    },
    action(code) {
      lastGesture = messages[code];
      updateDetails();
      log(code);
    },
  };
}

// Use a recent, coherent stretch of palm motion. A resting hand and the
// return stroke after a swipe should never contribute to the next gesture.
function swipeTracker(settings) {
  const samples=[];
  let last=null,rest=null,lastMove=-Infinity,rearmAt=-Infinity,locked=false;

  function clear(){
    last=rest=null;locked=false;
    samples.length=0;
  }
  function sample(x,y,t,allowed,aspect=1){
    if(!last||t-last.t>960||Math.abs(x-last.x)>.36||Math.abs(y-last.y)>.4){
      clear();
      last=rest={x,y,t};lastMove=t;
      if(allowed)samples.push(last);
      return 0;
    }
    last={x:last.x+(x-last.x)*.78,y:last.y+(y-last.y)*.78,t};
    if(Math.hypot(last.x-rest.x,last.y-rest.y)>=settings.noise*.01){
      rest=last;lastMove=t;
    }
    if(locked){
      if(t>=rearmAt&&t-lastMove>=settings.stillMs){
        locked=false;samples.length=0;
        if(allowed)samples.push(last);
      }
      return 0;
    }
    if(!allowed){samples.length=0;return 0}
    samples.push(last);
    const windowMs=samples.length>=3?Math.min(1150,Math.max(620,t-samples.at(-3).t)):1150;
    while(samples.length>1&&t-samples[0].t>windowMs)samples.shift();
    let travel=0,steps=0;
    const threshold=settings.start*.01;
    for(let i=samples.length-2;i>=0;i--){
      const start=samples[i],delta=Math.abs(samples[i+1].x-start.x);
      travel+=delta;
      if(delta>settings.noise*.005)steps++;
      const span=t-start.t,dx=last.x-start.x,run=Math.abs(dx);
      if(steps<2||span<80||run<Math.max(threshold,span*.00020))continue;
      if(run<.78*travel||Math.abs(last.y-start.y)>.78*run*aspect)continue;
      locked=true;rearmAt=t+420;
      return dx<0?-1:1;
    }
    return 0;
  }
  return {
    sample,clear,
    settled:t=>!locked&&t-lastMove>=settings.stillMs,
    waiting:()=>locked,
  };
}

const handDistance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const palmSize = p => Math.max(.02,handDistance(p[0],p[9]),handDistance(p[5],p[17]));

function fingerShape(points, palm) {
  let straight=0,curled=0;
  for (const base of [5,9,13,17]) {
    const knuckle=points[base],middle=points[base+1],end=points[base+2],tip=points[base+3];
    const length=handDistance(knuckle,middle)+handDistance(middle,end)+handDistance(end,tip);
    if (length<palm*.16) continue;
    const reach=handDistance(knuckle,tip);
    const awayFromWrist=handDistance(tip,points[0])-handDistance(middle,points[0]);
    if (reach>=length*.84&&awayFromWrist>palm*.10) straight++;
    else if (reach<=length*.75||(reach<palm*.58&&awayFromWrist<palm*.05)) curled++;
  }
  return {straight,curled};
}

// Camera frames remain in the browser. The local server receives status codes.
function memoryHands(onGesture, running, canOpen, onEnabled) {
  const video=document.createElement('video');
  video.muted=true; video.playsInline=true;
  const status=handStatus(()=>{
    stop();
    document.getElementById('camera-toggle').focus({preventScroll:true});
  });
  const tuning=handTuning(),settings=tuning.settings;
  const captured=document.createElement('canvas');
  const capture=captured.getContext('2d',{alpha:false});
  const sample=document.createElement('canvas');
  sample.width=sample.height=8;
  const pixels=sample.getContext('2d',{willReadFrequently:true});
  let serial=0,worker=null,pageRecognizer=null,enabled=false,timer=0,stream=null;
  let pageModelDownload=null;
  let pose='',swipePose='',since=0,lastAction=-Infinity,latched=false,pinchNeedsRelease=false;
  let palmUsed=false,noHandSince=null,lastHandAt=-Infinity;
  let guardFistUntil=-Infinity,fistX=0,fistY=0,pinchX=0,pinchY=0;
  const sweep=swipeTracker(settings);
  let releaseAt=0,lastVideoTime=-1,initializing=0;
  let frameTimeout=0,motionEpoch=0;
  let frameStatus='ready',lastFrameAt=0,lastSampleAt=-Infinity,blackSamples=0;
  const sampleInterval=68;
  const maxReplyAge=960;
  const modelInitTimeout=120000;
  const pinchReleaseGap=.39;
  const dist=handDistance;

  function captureFrame(){
    const scale=Math.min(1,384/Math.max(video.videoWidth,video.videoHeight));
    const w=Math.max(1,Math.round(video.videoWidth*scale));
    const h=Math.max(1,Math.round(video.videoHeight*scale));
    if(captured.width!==w||captured.height!==h){
      captured.width=w;captured.height=h;
    }
    capture.drawImage(video,0,0,w,h);
    lastVideoTime=video.currentTime;
    lastFrameAt=performance.now();
  }

  function reportFrame(image, now){
    if(now-lastSampleAt>=700){
      lastSampleAt=now;
      try{
        pixels.drawImage(image,0,0,8,8);
        const rgba=pixels.getImageData(0,0,8,8).data;
        const black=rgba.every((value,index)=>index%4===3||value<=3);
        if(black){
          blackSamples++;
          if(blackSamples>=3)frameStatus='black';
        }else{
          blackSamples=0;
          frameStatus='streaming';
        }
      }catch{
        frameStatus='unchecked';
      }
    }
    status.show(frameStatus);
  }

  function classify(hands,span,gap){
    const {points:p,label,score}=hands[0];
    if(hands.length===2){
      const b=hands[1].points,ref=(span+palmSize(b))*.5;
      // Index tips form the upper arch, thumbs meet below. Reject two adjacent palms.
      if(dist(p[8],b[8])<ref*.62 && dist(p[4],b[4])<ref*.61 &&
          (p[4][1]+b[4][1]-p[8][1]-b[8][1])>ref*.51 &&
          dist(p[9],b[9])>ref*.92)return 'heart';
      return 'move';
    }
    const confident=score>=settings.confidence*.01;
    const {straight,curled}=fingerShape(p,span);
    const tucked=Math.min(dist(p[4],p[5]),dist(p[4],p[9]),dist(p[4],p[13]))<span*.71;
    const modelPalm=confident&&label==='Open_Palm';
    const thumbSign=confident&&(label==='Thumb_Up'||label==='Thumb_Down');
    // A fist can also bring tips 4 and 8 together. Check whether the tip of
    // the index finger is still clear of the palm, before trusting the label.
    const indexReach=dist(p[8],p[5])/span;
    const extension=(dist(p[8],p[0])-dist(p[5],p[0]))/span;
    const pinching=pose==='pinch';
    const free=extension>(pinching?.03:.09)||(indexReach>.49&&extension>-.09);
    if(gap<(pinching?pinchReleaseGap:settings.pinchGap*.01)&&free)return 'pinch';
    const compact=!free&&curled>=3&&straight===0&&tucked;
    if(compact&&!modelPalm&&!thumbSign&&(curled===4||confident&&label==='Closed_Fist'))return 'fist';
    if(gap>.33&&((modelPalm&&curled<2)||
                (straight>=3&&curled===0)))return 'open';
    return 'move';
  }

  function interpret(hands,t,frameAspect=1){
    if(!running()){clearMotion();return}
    if(!hands.length){
      if(noHandSince===null)noHandSince=t;
      if(t-noHandSince>=300)palmUsed=false;
      if(t-noHandSince>=160)clearMotion();
      tuning.report();return;
    }
    // One dropped frame may bridge a swipe. A slow but continuous feed can
    // still accumulate an open palm or a fist across consecutive replies.
    if(t-lastHandAt>maxReplyAge||(noHandSince!==null&&t-noHandSince>=160))clearMotion();
    lastHandAt=t;noHandSince=null;
    const hand=hands[0],{points:p,x}=hand;
    const span=palmSize(p),gap=dist(p[4],p[8])/span;
    const value=classify(hands,span,gap);
    const tree=canOpen();
    const centerX=x+((p[0][0]+p[5][0]+p[13][0]+p[17][0])*.25-p[9][0])*.65/frameAspect;
    const centerY=p[9][1]*.35+(p[0][1]+p[5][1]+p[13][1]+p[17][1])*.1625;
    const canSwipe=!tree&&hands.length===1&&(value==='open'||value==='move');
    const direction=sweep.sample(centerX,centerY,t,canSwipe,frameAspect);
    const waiting=sweep.waiting(),settled=sweep.settled(t);
    if(value!==pose){
      pose=value;since=t;latched=false;
      fistX=centerX;fistY=centerY;
      pinchX=centerX;pinchY=centerY;
    }
    if(pose==='pinch')guardFistUntil=t+520;
    if(hands.length===1&&gap>=pinchReleaseGap)pinchNeedsRelease=false;
    if(direction){
      const action=direction<0?'left':'right';
      if(onGesture(action)!==false){
        swipePose=action;
        lastAction=t;status.candidate(action);status.action(action);
      }
      tuning.report(hand,true,gap,action);
      return;
    }
    // Only a confirmed swipe can hand off directly to a pinch. Measure the
    // hold from fingertip contact, restarting it if the palm is still moving.
    if(hands.length!==1)swipePose='';
    const followPinch=!!swipePose&&pose==='pinch';
    if(pose==='pinch'&&Math.hypot(centerX-pinchX,centerY-pinchY)>.068){
      pinchX=centerX;pinchY=centerY;since=t;
    }
    if(!waiting)swipePose='';
    const shown=swipePose&&!followPinch?swipePose:value;
    const hint=swipePose&&!followPinch?'可直接捏合放大':
               tree&&value==='fist'?'当前为树态，张掌可散开':
               !tree&&shown==='open'?'左右挥动可换片':
               !tree&&shown==='pinch'&&!latched
                 ?(pinchNeedsRelease?'先分开拇指和食指再捏合':'停稳并保持捏合'):'';
    status.candidate(shown,hint);
    tuning.report(hand,waiting&&!followPinch,gap,shown);

    if((pose==='pinch'||pose==='heart')&&!settled&&!followPinch)return;
    if(pose==='open'&&(palmUsed||!tree))return;
    if(pose==='pinch'&&(pinchNeedsRelease||t<releaseAt))return;
    if(pose==='fist'){
      if(waiting||t<guardFistUntil||Math.hypot(centerX-fistX,centerY-fistY)>.12){
        since=t;fistX=centerX;fistY=centerY;return;
      }
    }
    if(pose==='move'||latched||(!followPinch&&t-lastAction<380))return;
    const delay=pose==='pinch'?settings.pinchMs:pose==='heart'?330:pose==='open'?settings.openMs:settings.fistMs;
    if(t-since<delay)return;
    if(onGesture(pose)===false)return;
    latched=true;
    palmUsed=pose==='open';
    if(pose==='pinch'){pinchNeedsRelease=true;swipePose='';releaseAt=t+520}
    lastAction=t;
    status.action(pose);
  }
  function clearMotion(){
    motionEpoch++;
    pose=swipePose='';latched=false;
    sweep.clear();
  }
  function stop(code='off', error){
    serial++; enabled=false; clearTimeout(timer); clearTimeout(initializing);
    clearTimeout(frameTimeout);
    status.preview(false);
    onEnabled(false);
    worker?.terminate();worker=null;
    if(stream)stream.getTracks().forEach(t=>t.stop());
    stream=null;video.pause();video.srcObject=null;
    clearMotion();lastVideoTime=-1;
    status.source('');
    status.show(code);
    tuning.report();
    pageModelDownload?.abort();pageModelDownload=null;
    pageRecognizer?.close();pageRecognizer=null;
    if(error)console.warn('[手势]',String(error));
  }
  async function toggle(){
    if(enabled){stop();return}
    if(!navigator.mediaDevices?.getUserMedia||location.protocol==='file:'){
      status.show('local_required');return;
    }
    const id=++serial;
    enabled=true;onEnabled(true);
    status.preview(true);
    palmUsed=pinchNeedsRelease=false;noHandSince=null;
    frameStatus='ready';lastSampleAt=-Infinity;blackSamples=0;
    status.show('request');
    try {
      const source=await navigator.mediaDevices.getUserMedia({
        audio:false,video:{width:{ideal:480},height:{ideal:360},frameRate:{ideal:18},facingMode:'user'}
      });
      if(id!==serial){source.getTracks().forEach(t=>t.stop());return}
      stream=source;video.srcObject=source;
      const track=source.getVideoTracks()[0];
      status.source(track.label);
      status.show('connected');
      track.onended=()=>{if(serial===id)stop('ended')};
      await video.play();
    }catch(e){
      const cameraErrors={NotAllowedError:'permission',NotFoundError:'not_found',NotReadableError:'not_readable'};
      if(id===serial)stop(cameraErrors[e.name]||'camera_error',e);
      return;
    }
    if(id!==serial)return;
    status.show('loading');
    let modelReady=false,issuedEpoch=-1,readOnPage;
    const modelTimeout=()=>{if(serial===id)stop('model_timeout')};
    initializing=setTimeout(()=>usePageModel('后台模型初始化超时'),modelInitTimeout);
    lastFrameAt=performance.now();

    function ready(){
      modelReady=true;clearTimeout(initializing);status.show('ready');
    }

    function receive(hands,time){
      const elapsed=performance.now()-time;
      const current=issuedEpoch===motionEpoch&&running()&&!document.hidden;
      if(current&&elapsed<=maxReplyAge){
        status.draw(captured,hands);
        status.detection(hands.length);
        reportFrame(captured,lastFrameAt);
        interpret(hands,time,captured.width/captured.height);
      }else if(!document.hidden){
        status.draw(captured);
        status.detection(0);
        status.show(current?'slow':'paused');
      }
      timer=setTimeout(pump,readOnPage?100:Math.max(7,sampleInterval-elapsed));
    }

    async function usePageModel(error){
      if(serial!==id)return;
      worker?.terminate();worker=null;
      clearTimeout(timer);clearTimeout(frameTimeout);clearTimeout(initializing);
      clearMotion();modelReady=false;
      status.detection(0);status.show('loading');
      console.warn('[手势] 后台模型失败，改用页面识别',String(error));
      initializing=setTimeout(modelTimeout,modelInitTimeout);
      const download=new AbortController();
      pageModelDownload=download;
      try{
        const model=await import('./gesture-recognizer.mjs?v=bed93bf');
        if(serial!==id)return;
        // A page canvas also works where a Worker cannot create a WebGL canvas.
        const recognizer=await model.createHandRecognizer(document.createElement('canvas'),download);
        if(serial!==id){recognizer.close();return}
        pageRecognizer=recognizer;readOnPage=model.readHands;
        ready();
        pump();
      }catch(e){if(serial===id)stop('model_error',e)}
      finally{if(pageModelDownload===download)pageModelDownload=null}
    }

    async function pump(){
      if(serial!==id)return;
      if(document.hidden){
        clearMotion();status.detection(0);status.show('paused');
        timer=setTimeout(pump,160);return;
      }
      if(video.readyState<2||!video.videoWidth||!video.videoHeight||video.currentTime===lastVideoTime){
        if(performance.now()-lastFrameAt>1600){
          status.clearView();status.detection(0);status.show('waiting');
        }
        timer=setTimeout(pump,video.readyState>=2?24:64);return;
      }
      try{captureFrame()}catch(e){stop('camera_error',e);return}
      if(!modelReady||!running()){
        if(modelReady){clearMotion();status.detection(0);status.show('paused')}
        status.draw(captured);
        timer=setTimeout(pump,modelReady?140:95);
        return;
      }
      issuedEpoch=motionEpoch;
      if(readOnPage){
        try{receive(readOnPage(pageRecognizer,captured,lastFrameAt),lastFrameAt)}
        catch(e){stop('model_error',e)}
        return;
      }
      const activeWorker=worker;
      let image;
      try{
        image=await createImageBitmap(captured);
        if(serial!==id||worker!==activeWorker){image.close();return}
        if(issuedEpoch!==motionEpoch||!running()||document.hidden){
          image.close();timer=setTimeout(pump,85);return;
        }
        activeWorker.postMessage({image,time:lastFrameAt},[image]);
        frameTimeout=setTimeout(modelTimeout,3500);
      }catch(e){
        image?.close();
        if(worker===activeWorker)usePageModel(e);
      }
    }

    try{
      const activeWorker=new Worker('js/gesture-worker.js?v=bed93bf');
      worker=activeWorker;
      activeWorker.onerror=e=>{if(worker===activeWorker)usePageModel(e.message)};
      activeWorker.onmessage=({data})=>{
        if(worker!==activeWorker)return;
        if(data.error){usePageModel(data.error);return}
        if(data.ready){ready();return}
        clearTimeout(frameTimeout);
        receive(data.hands,data.time);
      };
      activeWorker.postMessage({init:true});
      pump();
    }catch(e){usePageModel(e)}
  }
  window.addEventListener('pagehide',()=>{if(enabled)stop()});
  return {toggle,clearMotion,toggleTuning:tuning.toggle,hideTuning:tuning.hide};
}
