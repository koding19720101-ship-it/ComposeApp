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
  type InstrumentDefinition,
} from '../constants/instruments';
import type { DawNote, DawProject, DawTrack, DrumVoiceKey, InstrumentId, InstrumentLoadStatus } from '../types/daw';

interface TrackAudioChannel {
  trackId: string;
  instrumentId: InstrumentId;
  instrument: Smplr | null;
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
          status: 'loading',
          inputGain,
          panNode,
          reverbSendGain,
          loadToken: 1,
        };
        this.channels.set(track.id, channel);
        void this.loadChannelInstrument(channel, track.instrumentId);
      } else {
        existing.inputGain.gain.setTargetAtTime(effectiveGain, ctx.currentTime, 0.015);
        existing.panNode.pan.setTargetAtTime(track.pan, ctx.currentTime, 0.015);
        existing.reverbSendGain.gain.setTargetAtTime(
          isAudible ? track.reverbSend * track.volume : 0,
          ctx.currentTime,
          0.015
        );

        if (existing.instrumentId !== track.instrumentId) {
          existing.instrumentId = track.instrumentId;
          existing.loadToken += 1;
          try {
            existing.instrument?.dispose();
          } catch {
            // ignore dispose errors
          }
          existing.instrument = null;
          void this.loadChannelInstrument(existing, track.instrumentId);
        }
      }
    }
  }

  private async loadChannelInstrument(channel: TrackAudioChannel, instrumentId: InstrumentId) {
    const ctx = this.ensureContext();
    const token = channel.loadToken;
    const def = getInstrumentDef(instrumentId);

    channel.status = 'loading';
    this.emitStatus(channel.trackId, 'loading');

    try {
      const instance = createSmplrInstance(ctx, def, channel.inputGain, this.storage ?? undefined);
      await instance.ready;
      if (channel.loadToken !== token) {
        instance.dispose();
        return;
      }
      channel.instrument = instance;
      channel.status = 'ready';
      this.emitStatus(channel.trackId, 'ready');
    } catch {
      if (channel.loadToken !== token) return;
      // Fallback to FluidR3_GM for soundfont instruments if MusyngKite fails
      if (def.sourceEngine === 'soundfont') {
        try {
          const fallback = createSmplrInstance(
            ctx,
            def,
            channel.inputGain,
            this.storage ?? undefined,
            'FluidR3_GM'
          );
          await fallback.ready;
          if (channel.loadToken !== token) {
            fallback.dispose();
            return;
          }
          channel.instrument = fallback;
          channel.status = 'ready';
          this.emitStatus(channel.trackId, 'ready');
          return;
        } catch {
          // fall through to error
        }
      }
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

  public stopAllVoices() {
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
            const def = getInstrumentDef(track.instrumentId);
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

            let inst: Smplr;
            try {
              inst = createSmplrInstance(offlineCtx, def, gain, this.storage ?? undefined);
              await inst.ready;
            } catch {
              if (def.sourceEngine === 'soundfont') {
                inst = createSmplrInstance(offlineCtx, def, gain, this.storage ?? undefined, 'FluidR3_GM');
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
