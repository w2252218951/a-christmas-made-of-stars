// A classic worker is required by this MediaPipe build's WASM loader.
let recognizer;
self.onmessage = async ({data}) => {
  const image = data.image;
  try {
    if (!image) {
      const {GestureRecognizer, FilesetResolver} = await import('../vendor/mediapipe/vision_bundle.mjs');
      const assets = new URL('../vendor/mediapipe/', self.location.href).href;
      const files = await FilesetResolver.forVisionTasks(assets+'wasm');
      recognizer = await GestureRecognizer.createFromOptions(files, {
        baseOptions:{modelAssetPath:assets+'gesture_recognizer.task', delegate:'CPU'},
        runningMode:'VIDEO', numHands:2, minHandDetectionConfidence:.53,
        minHandPresenceConfidence:.49, minTrackingConfidence:.48
      });
      self.postMessage({ready:true});
      return;
    }
    const {landmarks, gestures} = recognizer.recognizeForVideo(image,data.time);
    const ratio=image.width/image.height;
    const hands=landmarks.map((points,i)=>{
      const result=gestures[i]?.[0];
      return {points:points.map(p=>[(1-p.x)*ratio,p.y]),x:1-points[9].x,
              label:result?.categoryName||'None',score:result?.score||0};
    });
    self.postMessage({hands,time:data.time});
  } catch (e) {
    self.postMessage({error:String(e.message||e)});
  } finally {
    image?.close();
  }
};
