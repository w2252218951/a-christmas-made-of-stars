import {GestureRecognizer, FilesetResolver} from '../vendor/mediapipe/vision_bundle.mjs';

const assets = new URL('../vendor/mediapipe/', import.meta.url).href;

export async function createHandRecognizer(canvas) {
  const files = await FilesetResolver.forVisionTasks(assets+'wasm');
  return GestureRecognizer.createFromOptions(files, {
    canvas, baseOptions:{modelAssetPath:assets+'gesture_recognizer.task', delegate:'CPU'},
    runningMode:'VIDEO', numHands:2, minHandDetectionConfidence:.53,
    minHandPresenceConfidence:.49, minTrackingConfidence:.48
  });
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
