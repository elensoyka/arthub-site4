const TRANSFORMERS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
const MODEL = 'onnx-community/whisper-tiny';
const REVISION = 'ff4177021cc41f7db950912b73ea4fdf7d01d8e7';
let recognizer;
let backend;
let library;
let lastMessage = 0;
const progress = message => postMessage({type:'progress', message});
const resourceError = error => /memory|allocation|out of bounds|device lost|out of resources/i.test(error?.message || String(error));

async function load(backendName) {
  backend = backendName;
  if (!library) {
    library = await import(TRANSFORMERS);
    library.env.allowLocalModels = false;
    library.env.backends.onnx.wasm.numThreads = 1;
    library.env.backends.onnx.wasm.proxy = false;
  }
  const name = backend === 'webgpu' ? 'WebGPU' : 'WASM';
  progress('Загрузка Whisper Tiny · ' + name);
  recognizer = await library.pipeline('automatic-speech-recognition', MODEL, {
    device:backend, dtype:'q8', revision:REVISION,
    progress_callback(info) {
      if (info.status !== 'progress' || Date.now() - lastMessage < 500) return;
      lastMessage = Date.now();
      const file = info.file?.split('/').pop() || 'модель';
      const amount = Number.isFinite(info.progress) ? ' · ' + Math.round(info.progress) + '%' : '';
      progress('Загрузка ' + file + amount);
    },
  });
}

async function recognize(samples, language) {
  progress('Распознаю речь на устройстве · ' + (backend === 'webgpu' ? 'WebGPU' : 'WASM'));
  return recognizer(samples, {
    language: language === 'ru' ? 'russian' : 'english',
    task:'transcribe', return_timestamps:true, do_sample:false, temperature:0,
  });
}

self.onmessage = async ({data:{samples, language}}) => {
  try {
    if (!recognizer) {
      let gpu = false;
      try { gpu = Boolean(await self.navigator.gpu?.requestAdapter()); } catch {}
      try { await load(gpu ? 'webgpu' : 'wasm'); }
      catch (error) {
        if (!gpu) throw error;
        await load('wasm');
      }
    }
    let result;
    try { result = await recognize(samples, language); }
    catch (error) {
      if (backend !== 'webgpu') throw error;
      await recognizer.dispose().catch(() => {});
      recognizer = undefined;
      await load('wasm');
      result = await recognize(samples, language);
    }
    const length = samples.length / 16000;
    const rows = result.chunks?.length ? result.chunks : [{timestamp:[0,length], text:result.text || ''}];
    const segments = rows.map(row => ({
      start:Math.max(0, Math.min(length, row.timestamp?.[0] ?? 0)),
      end:Math.max(0, Math.min(length, row.timestamp?.[1] ?? length)), text:row.text.trim(),
    })).filter(row => row.text && row.end > row.start);
    postMessage({type:'done', segments});
  } catch (error) {
    const message = error?.message || String(error);
    const resource = resourceError(error);
    const network = /fetch|load model|network|403|401|404|dynamically imported/i.test(message);
    const detail = network ? 'Для первой загрузки Whisper нужны Hugging Face и jsDelivr.' : message.slice(0,220);
    postMessage({type:'error', resource, message:'Локальная расшифровка недоступна. ' + detail});
  }
};
