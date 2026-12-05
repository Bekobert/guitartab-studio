export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export interface RecordingResult {
  wavBlob: Blob;
  durationSeconds: number;
  sampleRate: number;
}

export interface StartRecordingOptions {
  deviceId?: string;
  bpm: number;
  onCountInBeat?: (beat: number, totalBeats: number) => void;
  onRecordingStarted?: () => void;
  onLevel?: (level: number) => void;
  onElapsed?: (seconds: number) => void;
}

function writeAsciiString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Merges an array of mono Float32Array chunks into a single contiguous Float32Array.
 */
export function mergeFloat32Chunks(chunks: readonly Float32Array[]): Float32Array {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

/**
 * Encodes mono Float32 PCM samples [-1, 1] into a standard 44-byte header
 * 16-bit signed little-endian PCM WAV ArrayBuffer.
 */
export function buildWavBuffer(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeAsciiString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAsciiString(view, 8, 'WAVE');

  // fmt sub-chunk
  writeAsciiString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM sub-chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data sub-chunk
  writeAsciiString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return buffer;
}

/**
 * Encodes mono Float32 PCM samples into a `audio/wav` Blob.
 */
export function encodeWavPcm16(samples: Float32Array, sampleRate: number): Blob {
  return new Blob([buildWavBuffer(samples, sampleRate)], { type: 'audio/wav' });
}

/**
 * Lists available audio input devices (microphones / USB audio interfaces).
 */
export async function listAudioInputDevices(): Promise<AudioInputDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  const inputs = devices.filter((d) => d.kind === 'audioinput');
  return inputs.map((d, idx) => ({
    deviceId: d.deviceId,
    label: d.label || `Audio Input ${idx + 1}`,
  }));
}

function playMetronomeClick(audioCtx: AudioContext, accent: boolean): void {
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(accent ? 1120 : 780, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(accent ? 0.35 : 0.22, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start(now);
  osc.stop(now + 0.06);
}

/**
 * Plays a 4-beat Web Audio count-in at the specified BPM.
 */
export async function runCountIn(
  audioCtx: AudioContext,
  bpm: number,
  onBeat?: (beat: number, total: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const totalBeats = 4;
  const beatMs = (60 / Math.max(40, Math.min(240, bpm))) * 1000;

  for (let beat = 1; beat <= totalBeats; beat += 1) {
    if (signal?.aborted) {
      throw new DOMException('Count-in aborted', 'AbortError');
    }
    onBeat?.(beat, totalBeats);
    playMetronomeClick(audioCtx, beat === 1);

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, beatMs);

      const onAbort = () => {
        window.clearTimeout(timer);
        reject(new DOMException('Count-in aborted', 'AbortError'));
      };

      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }
}

/**
 * Web Audio mono 16-bit PCM WAV recorder with 4-beat count-in, live input metering,
 * and clean guitar capture (disables voice AGC/noise suppression).
 */
export class GuitarAudioRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentGainNode: GainNode | null = null;

  private chunks: Float32Array[] = [];
  private isCapturing = false;
  private startedAt = 0;
  private sampleRate = 44100;
  private rafId: number | null = null;
  private abortController: AbortController | null = null;

  async start(options: StartRecordingOptions): Promise<void> {
    this.cleanup();
    this.chunks = [];
    this.isCapturing = false;
    this.abortController = new AbortController();

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Audio input capture is unavailable in this environment.');
    }

    const audioConstraints: MediaTrackConstraints = {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      ...(options.deviceId ? { deviceId: { exact: options.deviceId } } : {}),
    };

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });
    this.stream = stream;

    const audioCtx = new AudioContext();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }
    this.audioCtx = audioCtx;
    this.sampleRate = audioCtx.sampleRate;

    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;

    const processor = audioCtx.createScriptProcessor(4096, 1, 1);
    const silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;

    processor.onaudioprocess = (event) => {
      if (!this.isCapturing) return;
      const inputData = event.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(inputData));
    };

    source.connect(analyser);
    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(audioCtx.destination);

    this.sourceNode = source;
    this.analyserNode = analyser;
    this.processorNode = processor;
    this.silentGainNode = silentGain;

    // Start live volume meter & elapsed timer loop
    const timeDomain = new Float32Array(analyser.fftSize);
    const tickMeter = () => {
      if (!this.analyserNode) return;
      this.analyserNode.getFloatTimeDomainData(timeDomain);
      let sumSquares = 0;
      for (let i = 0; i < timeDomain.length; i += 1) {
        sumSquares += timeDomain[i] * timeDomain[i];
      }
      const rms = Math.sqrt(sumSquares / timeDomain.length);
      // Scale RMS gently for responsive guitar meter visibility
      const normalized = Math.min(1, rms * 4.5);
      options.onLevel?.(normalized);

      if (this.isCapturing && this.startedAt > 0) {
        options.onElapsed?.((performance.now() - this.startedAt) / 1000);
      }

      this.rafId = window.requestAnimationFrame(tickMeter);
    };
    this.rafId = window.requestAnimationFrame(tickMeter);

    // 4-beat count-in before recording begins
    try {
      await runCountIn(
        audioCtx,
        options.bpm,
        options.onCountInBeat,
        this.abortController.signal,
      );
    } catch (err) {
      this.cleanup();
      throw err;
    }

    this.isCapturing = true;
    this.startedAt = performance.now();
    options.onRecordingStarted?.();
  }

  stop(): RecordingResult {
    this.isCapturing = false;
    const merged = mergeFloat32Chunks(this.chunks);
    const durationSeconds = merged.length / Math.max(1, this.sampleRate);
    const wavBlob = encodeWavPcm16(merged, this.sampleRate);
    const sr = this.sampleRate;
    this.cleanup();
    return {
      wavBlob,
      durationSeconds,
      sampleRate: sr,
    };
  }

  cancel(): void {
    this.abortController?.abort();
    this.cleanup();
  }

  private cleanup(): void {
    this.isCapturing = false;
    this.startedAt = 0;

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    try {
      this.processorNode?.disconnect();
      this.analyserNode?.disconnect();
      this.sourceNode?.disconnect();
      this.silentGainNode?.disconnect();
    } catch {
      // ignore disconnect errors during teardown
    }

    this.processorNode = null;
    this.analyserNode = null;
    this.sourceNode = null;
    this.silentGainNode = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
