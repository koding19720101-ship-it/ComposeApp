import {
  CacheStorage,
  DrumMachine,
  ElectricPiano,
  Soundfont,
  SplendidGrandPiano,
  renderOffline,
  type Smplr,
} from 'smplr';
import {
  DRUM_KIT_SAMPLE_MAP,
  getInstrumentDef,
  type GuitarAmpPreset,
  type InstrumentDefinition,
} from '../constants/instruments';
import { getAudioBuffer, getCachedAudioBuffer } from './audioFileStore';
import type { DawProject, DawTrack, DrumVoiceKey, InstrumentId, InstrumentLoadStatus } from '../types/daw';

interface GuitarAmpChain {
  input: AudioNode;
  output: AudioNode;
  nodes: AudioNode[];
}

interface TrackAudioChannel {
  trackId: string;
  instrumentId: InstrumentId;
  instrument: Smplr | null;
  ampChain: GuitarAmpChain | null;
  status: InstrumentLoadStatus;
  inputGain: GainNode;
  panNode: StereoPannerNode;
  reverbSendGain: GainNode;
  loadToken: number;
}

type StatusListener = (trackId: string, status: InstrumentLoadStatus) => void;

function createStudioReverbBuffer(context: BaseAudioContext, durationSec = 2.1, decay = 2.6): AudioBuffer {
  const sampleRate = context.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = context.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Exponentially decaying diffuse room tail
      const env = Math.pow(1 - t, decay);
      channelData[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return impulse;
}

function createDistortionCurve(preset: GuitarAmpPreset): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const driveMap: Record<GuitarAmpPreset, number> = {
    'muted-drive': 18,
    crunch: 24,
    'high-gain': 58,
    fuzz: 110,
    'harmonics-drive': 32,
  };
  const k = driveMap[preset];
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    if (preset === 'fuzz') {
      // Asymmetric vintage fuzz clipping for aggressive, woolly grit
      const biased = x + (x > 0 ? 0.08 : -0.02);
      curve[i] = Math.max(-0.92, Math.min(0.92, Math.tanh(biased * k * 0.16) * 1.12));
    } else if (preset === 'high-gain') {
      // Tight cascaded tube saturation for heavy metal edge
      const s1 = ((3 + k) * x * Math.PI) / (Math.PI + k * Math.abs(x));
      curve[i] = Math.tanh(s1 * 0.72);
    } else {
      // Warm asymmetric rock overdrive / crunch
      const asym = x >= 0 ? x * 1.15 : x * 0.92;
      curve[i] = ((3 + k) * asym * 0.25) / (Math.PI + k * Math.abs(asym) * 0.28);
    }
  }
  return curve;
}

function buildGuitarAmpChain(
  context: BaseAudioContext,
  preset: GuitarAmpPreset,
  destination: AudioNode
): GuitarAmpChain {
  // Pre-emphasis highpass removes muddy sub rumble before clipping
  const preHighpass = context.createBiquadFilter();
  preHighpass.type = 'highpass';
  preHighpass.frequency.value = preset === 'fuzz' ? 85 : preset === 'muted-drive' ? 140 : 110;

  const preBoost = context.createGain();
  preBoost.gain.value =
    preset === 'fuzz'
      ? 2.8
      : preset === 'high-gain'
        ? 2.35
        : preset === 'muted-drive'
          ? 1.9
          : preset === 'harmonics-drive'
            ? 1.75
            : 1.65;

  const shaper = context.createWaveShaper();
  shaper.curve = createDistortionCurve(preset);
  shaper.oversample = '4x';

  // Midrange bite & guitar presence shaping
  const midPresence = context.createBiquadFilter();
  midPresence.type = 'peaking';
  midPresence.frequency.value =
    preset === 'fuzz' ? 920 : preset === 'high-gain' ? 1850 : preset === 'muted-drive' ? 1400 : 1550;
  midPresence.Q.value = preset === 'fuzz' ? 1.1 : 1.3;
  midPresence.gain.value = preset === 'high-gain' ? 5.5 : preset === 'muted-drive' ? 4.5 : 3.5;

  // Speaker cabinet simulation (rolls off harsh fizz above 4-5kHz)
  const cabLowpass = context.createBiquadFilter();
  cabLowpass.type = 'lowpass';
  cabLowpass.frequency.value =
    preset === 'fuzz' ? 3600 : preset === 'high-gain' ? 4800 : preset === 'harmonics-drive' ? 5600 : 4400;
  cabLowpass.Q.value = 0.85;

  // Output makeup gain so gritty guitars balance cleanly alongside piano/drums
  const outputTrim = context.createGain();
  outputTrim.gain.value =
    preset === 'fuzz'
      ? 0.42
      : preset === 'high-gain'
        ? 0.48
        : preset === 'muted-drive'
          ? 0.72
          : 0.62;

  preHighpass.connect(preBoost);
  preBoost.connect(shaper);
  shaper.connect(midPresence);
  midPresence.connect(cabLowpass);
  cabLowpass.connect(outputTrim);
  outputTrim.connect(destination);

  return {
    input: preHighpass,
    output: outputTrim,
    nodes: [preHighpass, preBoost, shaper, midPresence, cabLowpass, outputTrim],
  };
}

function createSmplrInstance(
  ctx: BaseAudioContext,
  def: InstrumentDefinition,
  destination: AudioNode,
  storage?: ReturnType<typeof CacheStorage>,
  kitOverride?: 'MusyngKite' | 'FluidR3_GM'
): Smplr {
  const common = {
    destination,
    volume: 112,
    ...(storage ? { storage } : {}),
  };

  switch (def.sourceEngine) {
    case 'splendid-piano':
      return SplendidGrandPiano(ctx, {
        ...common,
        notesToLoad: {
          // Load 16 sampled notes across the keyboard with nearest pitch-shifting and full velocity range
          notes: [35, 38, 41, 45, 48, 52, 55, 59, 62, 65, 69, 72, 76, 79, 83, 86],
          velocityRange: [1, 127],
          fallback: 'nearest',
        },
      });
    case 'electric-piano':
      return ElectricPiano(ctx, {
        ...common,
        instrument: def.smplrName,
      });
    case 'drum-machine':
      return DrumMachine(ctx, {
        ...common,
        instrument: def.smplrName,
      });
    case 'soundfont':
    default:
      return Soundfont(ctx, {
        ...common,
        kit: kitOverride ?? 'MusyngKite',
        instrument: def.smplrName,
      });
  }
}

export class DawAudioEngine {
  private ctx: AudioContext | null = null;
  private storage: ReturnType<typeof CacheStorage> | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturnGain: GainNode | null = null;
  private metronomeInstrument: Smplr | null = null;
  private metronomeGain: GainNode | null = null;
  private channels = new Map<string, TrackAudioChannel>();
  private statusListeners = new Set<StatusListener>();
  private trackStates = new Map<string, DawTrack>();
  private activeAudioSources = new Set<AudioBufferSourceNode>();
  private activeAudioClipGains = new Set<GainNode>();
  private audioPlaybackGeneration = 0;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      try {
        this.storage = CacheStorage('studionote-real-samples-v1');
      } catch {
        this.storage = null;
      }

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.2;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.9;

      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = createStudioReverbBuffer(this.ctx);

      this.reverbReturnGain = this.ctx.createGain();
      this.reverbReturnGain.gain.value = 0.45;

      this.reverbNode.connect(this.reverbReturnGain);
      this.reverbReturnGain.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Load real sampled woodblock from Soundfont for the metronome (zero oscillator synthesis)
      this.metronomeGain = this.ctx.createGain();
      this.metronomeGain.gain.value = 0.55;
      this.metronomeGain.connect(this.masterGain);
      try {
        this.metronomeInstrument = Soundfont(this.ctx, {
          instrument: 'woodblock',
          kit: 'FluidR3_GM',
          destination: this.metronomeGain,
          ...(this.storage ? { storage: this.storage } : {}),
        });
      } catch {
        this.metronomeInstrument = null;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  public get currentTime(): number {
    return this.ensureContext().currentTime;
  }

  public onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  private emitStatus(trackId: string, status: InstrumentLoadStatus) {
    for (const listener of this.statusListeners) {
      listener(trackId, status);
    }
  }

  public getTrackStatus(trackId: string): InstrumentLoadStatus {
    return this.channels.get(trackId)?.status ?? 'idle';
  }

  public setMasterVolume(volume: number) {
    const ctx = this.ensureContext();
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1.2, volume)), ctx.currentTime, 0.015);
    }
  }

  public syncTracks(tracks: DawTrack[]) {
    const ctx = this.ensureContext();
    const anySolo = tracks.some((t) => t.soloed);
    const activeIds = new Set(tracks.map((t) => t.id));

    // Remove deleted tracks
    for (const [trackId, channel] of this.channels.entries()) {
      if (!activeIds.has(trackId)) {
        try {
          channel.instrument?.dispose();
          channel.ampChain?.nodes.forEach((n) => n.disconnect());
          channel.inputGain.disconnect();
          channel.panNode.disconnect();
          channel.reverbSendGain.disconnect();
        } catch {
          // ignore cleanup errors
        }
        this.channels.delete(trackId);
        this.trackStates.delete(trackId);
      }
    }

    for (const track of tracks) {
      this.trackStates.set(track.id, track);
      const isAudible = !track.muted && (!anySolo || track.soloed);
      const effectiveGain = isAudible ? track.volume : 0;

      const existing = this.channels.get(track.id);
      if (!existing) {
        const inputGain = ctx.createGain();
        const panNode = ctx.createStereoPanner();
        const reverbSendGain = ctx.createGain();

        inputGain.gain.value = effectiveGain;
        panNode.pan.value = track.pan;
        reverbSendGain.gain.value = isAudible ? track.reverbSend * track.volume : 0;

        inputGain.connect(panNode);
        if (this.compressor) panNode.connect(this.compressor);
        inputGain.connect(reverbSendGain);
        if (this.reverbNode) reverbSendGain.connect(this.reverbNode);

        const channel: TrackAudioChannel = {
          trackId: track.id,
          instrumentId: track.instrumentId,
          instrument: null,
          ampChain: null,
          status: track.type === 'audio' ? 'ready' : 'loading',
          inputGain,
          panNode,
          reverbSendGain,
          loadToken: 1,
        };
        this.channels.set(track.id, channel);
        if (track.type === 'audio') {
          this.emitStatus(track.id, 'ready');
          this.preloadTrackAudioClips(track);
        } else {
          void this.loadChannelInstrument(channel, track.instrumentId);
        }
      } else {
        existing.inputGain.gain.setTargetAtTime(effectiveGain, ctx.currentTime, 0.015);
        existing.panNode.pan.setTargetAtTime(track.pan, ctx.currentTime, 0.015);
        existing.reverbSendGain.gain.setTargetAtTime(
          isAudible ? track.reverbSend * track.volume : 0,
          ctx.currentTime,
          0.015
        );

        if (track.type === 'audio') {
          existing.status = 'ready';
          this.preloadTrackAudioClips(track);
        } else if (existing.instrumentId !== track.instrumentId) {
          existing.instrumentId = track.instrumentId;
          existing.loadToken += 1;
          try {
            existing.instrument?.dispose();
            existing.ampChain?.nodes.forEach((n) => n.disconnect());
          } catch {
            // ignore dispose errors
          }
          existing.instrument = null;
          existing.ampChain = null;
          void this.loadChannelInstrument(existing, track.instrumentId);
        }
      }
    }
  }

  private preloadTrackAudioClips(track: DawTrack) {
    const ctx = this.ensureContext();
    for (const clip of track.clips) {
      if (clip.audioFileId && !getCachedAudioBuffer(clip.audioFileId)) {
        void getAudioBuffer(clip.audioFileId, ctx);
      }
    }
  }

  private async loadChannelInstrument(channel: TrackAudioChannel, instrumentId: InstrumentId) {
    const ctx = this.ensureContext();
    const token = channel.loadToken;
    const def = getInstrumentDef(instrumentId);

    if (def.sourceEngine === 'audio') {
      channel.status = 'ready';
      this.emitStatus(channel.trackId, 'ready');
      return;
    }

    channel.status = 'loading';
    this.emitStatus(channel.trackId, 'loading');

    const ampChain = def.ampPreset
      ? buildGuitarAmpChain(ctx, def.ampPreset, channel.inputGain)
      : null;
    const instDestination = ampChain ? ampChain.input : channel.inputGain;

    try {
      const instance = createSmplrInstance(ctx, def, instDestination, this.storage ?? undefined);
      await instance.ready;
      if (channel.loadToken !== token) {
        instance.dispose();
        ampChain?.nodes.forEach((n) => n.disconnect());
        return;
      }
      channel.ampChain = ampChain;
      channel.instrument = instance;
      channel.status = 'ready';
      this.emitStatus(channel.trackId, 'ready');
    } catch {
      if (channel.loadToken !== token) {
        ampChain?.nodes.forEach((n) => n.disconnect());
        return;
      }
      // Fallback to FluidR3_GM for soundfont instruments if MusyngKite fails
      if (def.sourceEngine === 'soundfont') {
        try {
          const fallback = createSmplrInstance(
            ctx,
            def,
            instDestination,
            this.storage ?? undefined,
            'FluidR3_GM'
          );
          await fallback.ready;
          if (channel.loadToken !== token) {
            fallback.dispose();
            ampChain?.nodes.forEach((n) => n.disconnect());
            return;
          }
          channel.ampChain = ampChain;
          channel.instrument = fallback;
          channel.status = 'ready';
          this.emitStatus(channel.trackId, 'ready');
          return;
        } catch {
          // fall through to error
        }
      }
      ampChain?.nodes.forEach((n) => n.disconnect());
      channel.ampChain = null;
      channel.status = 'error';
      this.emitStatus(channel.trackId, 'error');
    }
  }

  public async preloadTrack(track: DawTrack): Promise<void> {
    this.ensureContext();
    const ch = this.channels.get(track.id);
    if (ch?.instrument) {
      await ch.instrument.ready;
    }
  }

  public triggerNote(
    trackId: string,
    pitch: number | DrumVoiceKey,
    velocity = 100,
    durationSec?: number,
    timeSec?: number
  ) {
    const ctx = this.ensureContext();
    const channel = this.channels.get(trackId);
    const track = this.trackStates.get(trackId);
    if (!channel || !channel.instrument || channel.status !== 'ready' || !track) return;

    const when = timeSec ?? ctx.currentTime;
    const def = getInstrumentDef(track.instrumentId);

    if (def.type === 'drum') {
      const kitMap = DRUM_KIT_SAMPLE_MAP[def.smplrName] ?? DRUM_KIT_SAMPLE_MAP['TR-808'];
      const sampleKey = kitMap[pitch as DrumVoiceKey] ?? 'kick';
      channel.instrument.start({
        note: sampleKey,
        velocity,
        time: when,
      });
    } else {
      channel.instrument.start({
        note: pitch as number,
        velocity,
        time: when,
        duration: durationSec ?? 0.55,
      });
    }
  }

  public triggerChord(
    trackId: string,
    pitches: number[],
    velocity = 95,
    durationSec = 0.7,
    timeSec?: number
  ) {
    const baseTime = timeSec ?? this.ensureContext().currentTime;
    pitches.forEach((p, idx) => {
      // Subtle 10ms human strum spread for natural acoustic/piano feel
      this.triggerNote(trackId, p, velocity, durationSec, baseTime + idx * 0.01);
    });
  }

  public triggerMetronome(isDownbeat: boolean, timeSec?: number) {
    if (!this.metronomeInstrument) return;
    const when = timeSec ?? this.ensureContext().currentTime;
    try {
      this.metronomeInstrument.start({
        note: isDownbeat ? 76 : 72,
        velocity: isDownbeat ? 115 : 75,
        time: when,
        duration: 0.08,
      });
    } catch {
      // Ignore if woodblock is still loading
    }
  }

  public stopAudioSources() {
    this.audioPlaybackGeneration += 1;
    for (const src of this.activeAudioSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore already stopped sources
      }
    }
    this.activeAudioSources.clear();
    for (const g of this.activeAudioClipGains) {
      try {
        g.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeAudioClipGains.clear();
  }

  public syncAudioClipsForPlayhead(project: DawProject, startBeat: number) {
    this.stopAudioSources();
    const generation = this.audioPlaybackGeneration;
    const ctx = this.ensureContext();
    const ctxNow = ctx.currentTime;
    const secPerBeat = 60 / project.bpm;
    const totalBeats = project.totalBars * project.beatsPerBar;
    const rangeEndBeat = project.loopEnabled
      ? Math.min(totalBeats, project.loopRange[1] * project.beatsPerBar)
      : totalBeats;

    for (const track of project.tracks) {
      if (track.type !== 'audio') continue;
      const channel = this.channels.get(track.id);
      if (!channel) continue;

      for (const clip of track.clips) {
        if (!clip.audioFileId) continue;
        const clipStart = clip.startBeat;
        const clipEnd = Math.min(rangeEndBeat, clip.startBeat + clip.lengthBeats);
        if (clipEnd <= startBeat || clipStart >= rangeEndBeat) continue;

        const playbackRate = Math.max(0.25, Math.min(4, clip.playbackRate ?? 1));
        const baseOffsetSec = Math.max(0, clip.audioOffsetSec ?? 0);
        const clipGainVal = Math.max(0, Math.min(2, clip.audioGain ?? 1));

        const scheduleBuffer = (buffer: AudioBuffer) => {
          // Make sure we don't fire stale async loads after stop/restart
          if (baseOffsetSec >= buffer.duration) return;
          const isFuture = clipStart > startBeat;
          const delaySec = isFuture ? (clipStart - startBeat) * secPerBeat : 0;
          const elapsedBeats = isFuture ? 0 : startBeat - clipStart;
          const offsetInBuffer = baseOffsetSec + elapsedBeats * secPerBeat * playbackRate;
          if (offsetInBuffer >= buffer.duration) return;

          const windowDurationSec = (clipEnd - Math.max(clipStart, startBeat)) * secPerBeat;
          const remainingBufferRealSec = (buffer.duration - offsetInBuffer) / playbackRate;
          const playDurationSec = Math.max(0.01, Math.min(windowDurationSec, remainingBufferRealSec));

          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.playbackRate.value = playbackRate;

          const clipGainNode = ctx.createGain();
          clipGainNode.gain.value = clipGainVal;

          src.connect(clipGainNode);
          clipGainNode.connect(channel.inputGain);

          this.activeAudioSources.add(src);
          this.activeAudioClipGains.add(clipGainNode);

          src.onended = () => {
            this.activeAudioSources.delete(src);
            this.activeAudioClipGains.delete(clipGainNode);
            try {
              src.disconnect();
              clipGainNode.disconnect();
            } catch {
              // ignore
            }
          };

          try {
            src.start(ctxNow + delaySec, offsetInBuffer, playDurationSec * playbackRate);
          } catch {
            this.activeAudioSources.delete(src);
            this.activeAudioClipGains.delete(clipGainNode);
          }
        };

        const cached = getCachedAudioBuffer(clip.audioFileId);
        if (cached) {
          scheduleBuffer(cached);
        } else {
          void getAudioBuffer(clip.audioFileId, ctx).then((buf) => {
            if (buf && generation === this.audioPlaybackGeneration && this.channels.has(track.id)) {
              scheduleBuffer(buf);
            }
          });
        }
      }
    }
  }

  public stopAllVoices() {
    this.stopAudioSources();
    for (const channel of this.channels.values()) {
      try {
        channel.instrument?.stop();
      } catch {
        // ignore
      }
    }
  }

  public async exportProjectToWav(project: DawProject): Promise<void> {
    const secPerBeat = 60 / project.bpm;
    const maxClipBeat = project.tracks.reduce((maxB, track) => {
      const trackEnd = track.clips.reduce((m, c) => {
        const noteTail = c.notes.reduce((nm, n) => Math.max(nm, c.startBeat + n.startBeat + n.durationBeats), 0);
        return Math.max(m, c.startBeat + c.lengthBeats, noteTail);
      }, 0);
      return Math.max(maxB, trackEnd);
    }, project.totalBars * project.beatsPerBar);

    const totalBeats = Math.max(project.beatsPerBar * 4, maxClipBeat);
    // Add 2.5 seconds tail for natural reverb & instrument decay
    const totalDurationSec = totalBeats * secPerBeat + 2.5;
    const anySolo = project.tracks.some((t) => t.soloed);

    const result = await renderOffline(
      async (offlineCtx) => {
        const compressor = offlineCtx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.ratio.value = 4;
        compressor.connect(offlineCtx.destination);

        const reverb = offlineCtx.createConvolver();
        reverb.buffer = createStudioReverbBuffer(offlineCtx);
        const reverbReturn = offlineCtx.createGain();
        reverbReturn.gain.value = 0.45;
        reverb.connect(reverbReturn);
        reverbReturn.connect(compressor);

        const audibleTracks = project.tracks.filter((t) => !t.muted && (!anySolo || t.soloed));

        await Promise.all(
          audibleTracks.map(async (track) => {
            const gain = offlineCtx.createGain();
            gain.gain.value = track.volume;
            const pan = offlineCtx.createStereoPanner();
            pan.pan.value = track.pan;
            const send = offlineCtx.createGain();
            send.gain.value = track.reverbSend * track.volume;

            gain.connect(pan);
            pan.connect(compressor);
            gain.connect(send);
            send.connect(reverb);

            if (track.type === 'audio') {
              for (const clip of track.clips) {
                if (!clip.audioFileId) continue;
                const buffer = await getAudioBuffer(clip.audioFileId, offlineCtx);
                if (!buffer) continue;
                const playbackRate = Math.max(0.25, Math.min(4, clip.playbackRate ?? 1));
                const offsetSec = Math.max(0, clip.audioOffsetSec ?? 0);
                if (offsetSec >= buffer.duration) continue;

                const clipDurSec = clip.lengthBeats * secPerBeat;
                const remainingSourceSec = buffer.duration - offsetSec;
                const playSourceDur = Math.min(remainingSourceSec, clipDurSec * playbackRate);
                if (playSourceDur <= 0.01) continue;

                const src = offlineCtx.createBufferSource();
                src.buffer = buffer;
                src.playbackRate.value = playbackRate;

                const clipGain = offlineCtx.createGain();
                clipGain.gain.value = Math.max(0, Math.min(2, clip.audioGain ?? 1));
                src.connect(clipGain);
                clipGain.connect(gain);
                src.start(clip.startBeat * secPerBeat, offsetSec, playSourceDur);
              }
              return;
            }

            const def = getInstrumentDef(track.instrumentId);
            const ampChain = def.ampPreset
              ? buildGuitarAmpChain(offlineCtx, def.ampPreset, gain)
              : null;
            const instDest = ampChain ? ampChain.input : gain;

            let inst: Smplr;
            try {
              inst = createSmplrInstance(offlineCtx, def, instDest, this.storage ?? undefined);
              await inst.ready;
            } catch {
              if (def.sourceEngine === 'soundfont') {
                inst = createSmplrInstance(offlineCtx, def, instDest, this.storage ?? undefined, 'FluidR3_GM');
                await inst.ready;
              } else {
                return;
              }
            }

            const kitMap = DRUM_KIT_SAMPLE_MAP[def.smplrName] ?? DRUM_KIT_SAMPLE_MAP['TR-808'];

            for (const clip of track.clips) {
              for (const note of clip.notes) {
                if (note.startBeat >= clip.lengthBeats) continue;
                const absBeat = clip.startBeat + note.startBeat;
                const time = absBeat * secPerBeat;
                const dur = note.durationBeats * secPerBeat;

                if (def.type === 'drum') {
                  const sampleKey = kitMap[note.pitch as DrumVoiceKey] ?? 'kick';
                  inst.start({ note: sampleKey, velocity: note.velocity, time });
                } else {
                  inst.start({
                    note: note.pitch as number,
                    velocity: note.velocity,
                    time,
                    duration: Math.max(0.02, dur),
                  });
                }
              }
            }
          })
        );
      },
      {
        duration: totalDurationSec,
        sampleRate: 44100,
        channels: 2,
      }
    );

    const safeName = project.name.replace(/[^\w가-힣\-_ ]+/g, '').trim() || 'studionote-mix';
    result.downloadWav16(`${safeName}.wav`);
  }
}

export const dawAudioEngine = new DawAudioEngine();
