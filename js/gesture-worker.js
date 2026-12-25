// A classic worker is required by this MediaPipe build's WASM loader.
let recognizer,readHands;
self.onmessage = async ({data}) => {
  const image = data.image;
  try {
    if (!image) {
      const model = await import('./gesture-recognizer.mjs?v=bed93bf');
      recognizer = await model.createHandRecognizer();
      readHands = model.readHands;
      self.postMessage({ready:true});
      return;
    }
    self.postMessage({hands:readHands(recognizer,image,data.time),time:data.time});
  } catch (e) {
    self.postMessage({error:String(e.message||e)});
  } finally {
    image?.close();
  }
};
