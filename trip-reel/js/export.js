// Draws every frame, encodes it and packs an MP4, all on the device.
const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.append(s); });
let encoderReady;
async function exportFilm(F, sound, onProgress, stopped) {
  await (encoderReady ||= loadScript('vendor/mediabunny.min.js')); const M = window.Mediabunny, size = { width: FW, height: FH };
  if (!window.VideoEncoder) throw new Error('This browser can’t make videos. On iPhone, update to iOS 16.4 or later. On a computer, use a current Chrome, Edge or Safari.');
  const video = (await M.canEncodeVideo('avc', { ...size, bitrate: 12e6 })) ? 'avc' : (await M.canEncodeVideo('vp9', { ...size, bitrate: 12e6 })) ? 'vp9' : null; if (!video) throw new Error('This browser can’t encode video at this size. Try a current Safari, Chrome or Edge.');
  if (sound && !(await M.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 44100, bitrate: 192e3 }))) { if (!window.MediabunnyAacEncoder) await loadScript('vendor/mediabunny-aac-encoder.min.js'); window.MediabunnyAacEncoder.registerAacEncoder(); }
  const cv = document.createElement('canvas'); cv.width = FW; cv.height = FH; const g = cv.getContext('2d', { alpha: false }), fps = 30, rate = F.T > 60 ? 8e6 : 12e6, n = Math.round(F.T * fps);
  const out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() }), vs = new M.CanvasSource(cv, { codec: video, bitrate: rate, keyFrameInterval: 2 }); out.addVideoTrack(vs, { frameRate: fps }); let as = null; if (sound) { as = new M.AudioBufferSource({ codec: 'aac', bitrate: 192e3 }); out.addAudioTrack(as); }
  let lock = null; try { lock = await navigator.wakeLock.request('screen'); } catch {}
  try { await out.start(); if (as) { await as.add(sound); as.close(); } let last = performance.now();
    for (let i = 0; i < n; i++) { if (stopped()) { await out.cancel(); return null; } drawFrame(g, F, i / fps); await vs.add(i / fps, 1 / fps); if (performance.now() - last > 60) { onProgress(i / n); await new Promise(r => setTimeout(r)); last = performance.now(); } }
    vs.close(); await out.finalize(); onProgress(1); return new Blob([out.target.buffer], { type: 'video/mp4' }); } finally { lock && lock.release().catch(() => {}); cv.width = cv.height = 0; } }
