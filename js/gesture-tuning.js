function handTuning() {
  const fields = [
    {key:'start', label:'挥手距离', min:8, max:27, step:.5, initial:19.5, unit:'%'},
    {key:'noise', label:'微动过滤', min:1, max:3.5, step:.1, initial:3.5, unit:'%'},
    {key:'confidence', label:'张掌和握拳置信度', min:45, max:85, step:1, initial:58, unit:'%'},
    {key:'openMs', label:'张掌确认时间', min:240, max:700, step:10, initial:450, unit:' ms'},
    {key:'stillMs', label:'停稳等待', min:150, max:450, step:10, initial:280, unit:' ms'},
    {key:'pinchGap', label:'捏合指距阈值', min:18, max:34, step:1, initial:28, unit:'%'},
    {key:'pinchMs', label:'捏合保持', min:180, max:500, step:10, initial:230, unit:' ms'},
    {key:'fistMs', label:'握拳确认时间', min:340, max:800, step:20, initial:580, unit:' ms'},
  ];
  const storageKey = 'christmas-tree-v13-hand-tuning';
  // Keep the old browser settings intact and start this preset at its defaults.
  const profileKey = storageKey + ':swipe-pinch';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(profileKey)) || {}; } catch {}
  const settings = Object.fromEntries(fields.map(({key,min,max,initial}) => [
    key, Number.isFinite(saved[key]) ? Math.max(min,Math.min(max,saved[key])) : initial,
  ]));
  function save() {
    try { localStorage.setItem(profileKey,JSON.stringify(settings)); } catch {}
  }

  const panel = document.createElement('aside');
  panel.id = 'hand-tuning';
  panel.hidden = !new URLSearchParams(location.search).has('tune');
  panel.setAttribute('aria-label','手势调试');
  const css = document.createElement('style');
  css.textContent = [
    '#hand-tuning{position:fixed;right:14px;top:14px;z-index:3;width:min(340px,calc(100vw - 28px));max-height:calc(100dvh - 28px);overflow:auto;box-sizing:border-box;padding:13px 15px;border:1px solid #61513b;border-radius:9px;background:#0a121bf5;color:#ffedcc;font:14px/1.45 system-ui;}',
    '#hand-tuning header,#hand-tuning label{display:flex;align-items:center;justify-content:space-between;gap:10px;}',
    '#hand-tuning h2{font:600 16px/1.3 system-ui;margin:0;}',
    '#hand-tuning p{margin:6px 0;color:#d6c9ad;font-size:13px;}',
    '#hand-tuning label{margin-top:7px;}',
    '#hand-tuning input[type=range]{width:100%;height:17px;margin:1px 0 2px;accent-color:#e2b166;}',
    '#hand-tuning button{padding:4px 8px;border:1px solid #61513b;border-radius:5px;background:#18212a;color:#ffedcc;font:inherit;cursor:pointer;}',
    '#hand-tuning footer{margin-top:9px;}',
    '#hand-tuning .hand-position{height:5px;position:relative;border-radius:3px;background:#37424b;margin:9px 0 11px;}',
    '#hand-tuning .hand-position span{position:absolute;top:-2px;width:9px;height:9px;border-radius:50%;background:#e2b166;transform:translateX(-50%);}',
  ].join('');
  document.head.append(css);

  const heading = document.createElement('header');
  const title = document.createElement('h2');
  title.textContent = '手势调试';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '关闭';
  close.addEventListener('click',() => { panel.hidden = true; });
  heading.append(title,close);

  const reading = document.createElement('p');
  reading.textContent = '按 G 开启摄像头，查看指距和手势判定。';
  const position = document.createElement('div');
  position.className = 'hand-position';
  position.setAttribute('aria-hidden','true');
  const marker = document.createElement('span');
  marker.hidden = true;
  position.append(marker);
  panel.append(heading,reading,position);

  const controls = fields.map(field => {
    const label = document.createElement('label');
    label.htmlFor = 'tune-' + field.key;
    const name = document.createElement('span');
    name.textContent = field.label;
    const value = document.createElement('span');
    label.append(name,value);
    const input = document.createElement('input');
    input.id = label.htmlFor;
    input.type = 'range';
    input.min = field.min;input.max = field.max;input.step = field.step;
    const show = () => {
      input.value = settings[field.key];
      value.textContent = input.value + field.unit;
      input.setAttribute('aria-valuetext',value.textContent);
    };
    input.addEventListener('input',() => {
      settings[field.key] = input.valueAsNumber;
      show();
      save();
    });
    panel.append(label,input);
    show();
    return show;
  });

  const footer = document.createElement('footer');
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = '恢复默认';
  reset.addEventListener('click',() => {
    for(const {key,initial} of fields)settings[key] = initial;
    controls.forEach(show=>show());
    save();
  });
  footer.append(reset);
  panel.append(footer);
  document.body.append(panel);

  const names = {Open_Palm:'张掌',Closed_Fist:'握拳',Victory:'比耶',Pointing_Up:'食指朝上',
    Thumb_Up:'竖拇指',Thumb_Down:'拇指朝下',ILoveYou:'比手语爱心'};
  return {
    settings,
    toggle() { panel.hidden = !panel.hidden; },
    hide() { panel.hidden = true; },
    report(hand, moving, gap, pose) {
      if(panel.hidden)return;
      marker.hidden = !hand;
      if(!hand){
        reading.textContent = '等待手掌进入画面';
        return;
      }
      const label = names[hand.label];
      const positionPercent = Math.round(hand.x*100);
      marker.style.left = positionPercent + '%';
      const score = Math.round(hand.score*100);
      const candidate = label ? '候选 ' + label + ' ' + score + '%' +
        (hand.score*100<settings.confidence ? '（低于阈值）' : '') : '检测到手';
      const result = moving ? (poseNames[pose] || '挥动') + '，请停稳' : poseNames[pose] || '观察中';
      reading.textContent = candidate + ' · 指距 ' + Math.round(gap*100) + '% · 判定 ' + result;
    },
  };
}
