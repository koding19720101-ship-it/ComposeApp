/**
 * Client-side persistent store for uploaded audio files using IndexedDB,
 * paired with an in-memory AudioBuffer cache for low-latency playback and WAV export.
 */

const DB_NAME = 'studionote-audio-files-v1';
const DB_VERSION = 1;
const STORE_NAME = 'files';

interface StoredAudioRecord {
  id: string;
  name: string;
  type: string;
  data: ArrayBuffer;
  durationSec: number;
  waveformPeaks: number[];
  createdAt: number;
}

export interface UploadedAudioResult {
  audioFileId: string;
  audioFileName: string;
  audioDurationSec: number;
  waveformPeaks: number[];
  buffer: AudioBuffer;
}

const memoryBufferCache = new Map<string, AudioBuffer>();
const memoryRawCache = new Map<string, ArrayBuffer>();
let dbPromise: Promise<IDBDatabase> | null = null;

function openAudioDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

export function computeWaveformPeaks(buffer: AudioBuffer, bucketCount = 160): number[] {
  const numChannels = buffer.numberOfChannels;
  const totalSamples = buffer.length;
  if (totalSamples === 0 || numChannels === 0) {
    return Array.from({ length: bucketCount }, () => 0);
  }

  const blockSize = Math.max(1, Math.floor(totalSamples / bucketCount));
  const rawPeaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < bucketCount; i++) {
    const start = i * blockSize;
    const end = Math.min(totalSamples, start + blockSize);
    // Stride inside large blocks for fast decoding on long songs
    const stride = Math.max(1, Math.floor((end - start) / 128));
    let peak = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const channelData = buffer.getChannelData(ch);
      for (let s = start; s < end; s += stride) {
        const amp = Math.abs(channelData[s]);
        if (amp > peak) peak = amp;
      }
    }
    rawPeaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return rawPeaks.map((p) => Math.round((p / maxPeak) * 100) / 100);
}

function generateAudioFileId(): string {
  return `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function saveUploadedAudioFile(
  file: File,
  ctx: BaseAudioContext
): Promise<UploadedAudioResult> {
  const arrayBuffer = await file.arrayBuffer();
  // Clone before decodeAudioData since decodeAudioData detaches the passed buffer in some browsers
  const bufferForDecode = arrayBuffer.slice(0);
  const decoded = await ctx.decodeAudioData(bufferForDecode);
  const waveformPeaks = computeWaveformPeaks(decoded, 160);
  const audioFileId = generateAudioFileId();

  memoryBufferCache.set(audioFileId, decoded);
  memoryRawCache.set(audioFileId, arrayBuffer);

  const record: StoredAudioRecord = {
    id: audioFileId,
    name: file.name,
    type: file.type || 'audio/mpeg',
    data: arrayBuffer,
    durationSec: decoded.duration,
    waveformPeaks,
    createdAt: Date.now(),
  };

  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Keep playing from memory cache even if IndexedDB is restricted (e.g., private browsing)
  }

  return {
    audioFileId,
    audioFileName: file.name,
    audioDurationSec: decoded.duration,
    waveformPeaks,
    buffer: decoded,
  };
}

export async function getAudioBuffer(
  audioFileId: string,
  ctx: BaseAudioContext
): Promise<AudioBuffer | null> {
  const cached = memoryBufferCache.get(audioFileId);
  if (cached) return cached;

  let raw = memoryRawCache.get(audioFileId) ?? null;
  if (!raw) {
    try {
      const db = await openAudioDb();
      const record = await new Promise<StoredAudioRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(audioFileId);
        req.onsuccess = () => resolve(req.result as StoredAudioRecord | undefined);
        req.onerror = () => reject(req.error);
      });
      if (record?.data) {
        raw = record.data;
        memoryRawCache.set(audioFileId, raw);
      }
    } catch {
      return null;
    }
  }

  if (!raw) return null;

  try {
    const decoded = await ctx.decodeAudioData(raw.slice(0));
    memoryBufferCache.set(audioFileId, decoded);
    return decoded;
  } catch {
    return null;
  }
}

export function getCachedAudioBuffer(audioFileId: string): AudioBuffer | null {
  return memoryBufferCache.get(audioFileId) ?? null;
}

export function isSupportedAudioFile(file: File): boolean {
  if (file.type && file.type.startsWith('audio/')) return true;
  return /\.(mp3|wav|ogg|m4a|aac|flac|webm|aiff|opus)$/i.test(file.name);
}
