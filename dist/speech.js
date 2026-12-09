const BUNNY = 'https://cdn.jsdelivr.net/npm/mediabunny@1.30.1/dist/bundles/mediabunny.min.mjs';
const RATE = 16000;

function check(signal) {
  if (signal?.aborted) throw new DOMException('Остановлено', 'AbortError');
}

// Downmix at the original presentation time. Average input samples over each
// output interval to avoid decimating 44.1/48 kHz tracks without filtering.
function copyMono(output, start, timestamp, buffer) {
  const first = Math.max(0, Math.ceil((timestamp - start) * RATE - 1e-7));
  const last = Math.min(output.length, Math.ceil((timestamp + buffer.duration - start) * RATE - 1e-7));
  const channels = Array.from({length: buffer.numberOfChannels}, (_, i) => buffer.getChannelData(i));
  const ratio = buffer.sampleRate / RATE;
  for (let i = first; i < last; i++) {
    const sourceAt = Math.max(0, (start - timestamp) * buffer.sampleRate + i * ratio);
    const sourceEnd = Math.min(buffer.length, sourceAt + ratio);
    let total = 0;
    for (let p = Math.floor(sourceAt); p < sourceEnd; p++) {
      const weight = Math.min(p + 1, sourceEnd) - Math.max(p, sourceAt);
      for (const channel of channels) total += channel[p] * weight;
    }
    if (sourceEnd > sourceAt) output[i] = total / ((sourceEnd - sourceAt) * channels.length);
  }
}

async function nativeWindow(bunny, track, config, start, end, output, signal) {
  const Context = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Context) throw Error('Браузер не может декодировать эту звуковую дорожку.');
  const format = [new bunny.Mp4OutputFormat(), new bunny.WebMOutputFormat(), new bunny.WavOutputFormat()]
    .find(candidate => candidate.getSupportedAudioCodecs().includes(track.codec));
  if (!format) throw Error('Аудиокодек этой записи недоступен в браузере.');
  const sink = new bunny.EncodedPacketSink(track);
  const first = await sink.getPacket(start) || await sink.getFirstPacket();
  if (!first || first.timestamp >= end) return;
  const target = new bunny.BufferTarget();
  const muxer = new bunny.Output({format, target});
  const source = new bunny.EncodedAudioPacketSource(track.codec);
  muxer.addAudioTrack(source);
  await muxer.start();
  try {
    for await (const packet of sink.packets(first)) {
      check(signal);
      if (packet.timestamp >= end) break;
      await source.add(packet.clone({timestamp: packet.timestamp - first.timestamp}), {decoderConfig: config});
    }
    await muxer.finalize();
  } catch (error) {
    if (muxer.state !== 'finalized') await muxer.cancel().catch(() => {});
    throw error;
  }
  check(signal);
  const decoded = await new Context(1, 1, RATE).decodeAudioData(target.buffer);
  copyMono(output, start, first.timestamp, decoded);
}

function quietBoundary(audio) {
  // Prefer a word break in the last 1.5 s. Keep a full window for continuous
  // speech when no low-energy region is present.
  const window = Math.round(RATE * 0.10);
  let best = audio.length;
  let smallest = 0.0001;
  for (let i = Math.max(0, audio.length - RATE * 1.5); i + window < audio.length; i += window / 2) {
    let energy = 0;
    for (let j = i; j < i + window; j++) energy += audio[j] * audio[j];
    if (energy / window <= smallest) {
      smallest = energy / window;
      best = i + window / 2;
    }
  }
  return best;
}

function openWorker(signal, onProgress) {
  const worker = new Worker(new URL('./speech-worker.js', import.meta.url), {type:'module'});
  let pending;
  let failure;
  function fail(error) {
    failure = error;
    if (pending) pending.reject(error);
    pending = undefined;
  }
  const abort = () => {
    worker.terminate();
    fail(new DOMException('Остановлено', 'AbortError'));
  };
  signal?.addEventListener('abort', abort, {once:true});
  worker.onerror = () => fail(Error('Не удалось запустить локальный Whisper. Проверьте подключение для загрузки модели и свободную память.'));
  worker.onmessage = ({data}) => {
    if (data.type === 'progress') return onProgress(data.message);
    if (!pending) return;
    const request = pending;
    pending = undefined;
    if (data.type === 'error') {
      const error = Error(data.message);
      error.resource = data.resource;
      request.reject(error);
    } else request.resolve(data.segments);
  };
  return {
    run(samples, language) {
      check(signal);
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        pending = {resolve, reject};
        worker.postMessage({samples, language}, [samples.buffer]);
      });
    },
    close() {
      signal?.removeEventListener('abort', abort);
      worker.terminate();
    },
  };
}

export async function transcribe(file, {language='en', onProgress=()=>{}, onSegment=()=>{},
  onCheckpoint=()=>{}, signal, startTime=0} = {}) {
  check(signal);
  onProgress('Открываю звуковую дорожку…');
  let bunny;
  try { bunny = await import(BUNNY); }
  catch { throw Error('Для первого запуска речи нужен доступ к cdn.jsdelivr.net. Подключитесь к интернету и повторите.'); }
  check(signal);
  const input = new bunny.Input({formats:bunny.ALL_FORMATS, source:new bunny.BlobSource(file, {maxCacheSize:2 * 1024 * 1024})});
  const cancelRead = () => input.dispose();
  signal?.addEventListener('abort', cancelRead, {once:true});
  let worker;
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw Error('В этой записи нет звуковой дорожки. Текст в кадре доступен через OCR.');
    const [duration, config] = await Promise.all([track.computeDuration(), track.getDecoderConfig()]);
    if (!Number.isFinite(duration) || duration <= 0) throw Error('Не удалось определить длительность звуковой дорожки.');
    if (!config) throw Error('Аудиокодек этой записи не поддерживается.');
    let useWebCodecs = await track.canDecode().catch(() => false);
    let at = Math.max(startTime || 0, await track.getFirstTimestamp(), 0);
    let seconds = (navigator.deviceMemory || 4) <= 4 ? 12 : 20;
    while (at < duration - 1 / RATE) {
      check(signal);
      const end = Math.min(duration, at + seconds);
      const began = performance.now();
      const samples = new Float32Array(Math.max(1, Math.round((end - at) * RATE)));
      let used = samples.length;
      let segments = [];
      onProgress('Обработка звука · ' + Math.floor(at) + ' из ' + Math.ceil(duration) + ' с');
      try {
        if (useWebCodecs) {
          try {
            const sink = new bunny.AudioBufferSink(track);
            for await (const {buffer, timestamp} of sink.buffers(at, end)) {
              check(signal);
              copyMono(samples, at, timestamp, buffer);
            }
          } catch {
            check(signal);
            useWebCodecs = false;
            samples.fill(0);
          }
        }
        if (!useWebCodecs) await nativeWindow(bunny, track, config, at, end, samples, signal);
        if (end < duration) used = quietBoundary(samples);
        const hasSignal = samples.subarray(0, used).some(value => Math.abs(value) > 0.00005);
        if (hasSignal) {
          worker ??= openWorker(signal, onProgress);
          const pcm = used === samples.length ? samples : samples.slice(0, used);
          segments = await worker.run(pcm, language);
        }
      } catch (error) {
        check(signal);
        if (seconds <= 4 || !(error.resource || /memory|allocation|quota|out of bounds/i.test(error.message))) throw error;
        seconds = Math.max(4, Math.floor(seconds / 2));
        worker?.close();
        worker = undefined;
        onProgress('Мало памяти. Повторяю отрезок по ' + seconds + ' с.');
        continue;
      }
      check(signal);
      for (const segment of segments) {
        await onSegment({start:at + segment.start, end:Math.min(end, at + segment.end), text:segment.text});
      }
      at = Math.min(end, at + used / RATE);
      if (end === duration && Math.abs(duration - at) < 1 / RATE) at = duration;
      await onCheckpoint(at);
      if (performance.now() - began > 25000) seconds = Math.max(4, Math.floor(seconds / 2));
    }
  } finally {
    worker?.close();
    signal?.removeEventListener('abort', cancelRead);
    if (!input.disposed) input.dispose();
  }
}
