const assets = new URL('../vendor/mediapipe/', import.meta.url).href;

export async function createHandRecognizer(canvas, download = new AbortController()) {
  // Start fetching the model while MediaPipe loads and initializes its WASM runtime.
  const modelAssetBuffer = new ReadableStream({
    async start(stream) {
      const response = await fetch(assets+'gesture_recognizer.task', {signal:download.signal});
      if(!response.ok)throw Error(`Failed to fetch gesture model (${response.status})`);
      stream.enqueue(new Uint8Array(await response.arrayBuffer()));
      stream.close();
    },
  }).getReader();
  try {
    const {GestureRecognizer, FilesetResolver} = await import('../vendor/mediapipe/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks(assets+'wasm');
    return await GestureRecognizer.createFromOptions(files, {
      canvas, baseOptions:{modelAssetBuffer, delegate:'CPU'},
      runningMode:'VIDEO', numHands:2, minHandDetectionConfidence:.53,
      minHandPresenceConfidence:.49, minTrackingConfidence:.48
    });
  } finally {
    download.abort();
  }
}

export function readHands(recognizer, image, time) {
  const {landmarks, gestures} = recognizer.recognizeForVideo(image,time);
  const ratio=image.width/image.height;
  return landmarks.map((points,i)=>{
    const result=gestures[i]?.[0];
    return {points:points.map(p=>[(1-p.x)*ratio,p.y]),x:1-points[9].x,
            label:result?.categoryName||'None',score:result?.score||0};
  });
}
