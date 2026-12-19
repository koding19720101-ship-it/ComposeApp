import jsPDF from 'jspdf';
import {
  Accidental,
  Beam,
  Dot,
  Formatter,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  StaveTempo,
  StaveTie,
  Voice,
} from 'vexflow/bravura';
import { getInstrumentDef } from '../constants/instruments';
import type { DawProject, DawTrack, DrumVoiceKey } from '../types/daw';

interface AbsNote {
  pitch: number | DrumVoiceKey;
  startBeat: number;
  durationBeats: number;
}

interface MeasureRenderSlot {
  keys: string[];
  accidentals: Array<string | null>;
  durationSteps: number; // in 16th-note units (1 = 0.25 beat)
  isRest: boolean;
}

const SHARP_NOTE_NAMES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];

function midiToVexKey(midi: number): { key: string; accidental: string | null } {
  const clamped = Math.max(21, Math.min(108, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const pc = ((clamped % 12) + 12) % 12;
  const raw = SHARP_NOTE_NAMES[pc];
  const hasSharp = raw.includes('#');
  return {
    key: `${raw}/${octave}`,
    accidental: hasSharp ? '#' : null,
  };
}

function drumVoiceToVexKey(voice: DrumVoiceKey): string {
  switch (voice) {
    case 'kick':
      return 'f/4';
    case 'snare':
      return 'c/5';
    case 'clap':
      return 'd/5';
    case 'tom':
      return 'e/5';
    case 'rim':
      return 'c/5/x2';
    case 'chh':
      return 'g/5/x2';
    case 'ohh':
      return 'g/5/x2';
    case 'crash':
      return 'a/5/x2';
    default:
      return 'c/5';
  }
}

const RHYTHM_TABLE: Array<{ steps: number; dur: string; dots: number }> = [
  { steps: 16, dur: 'w', dots: 0 },
  { steps: 12, dur: 'h', dots: 1 },
  { steps: 8, dur: 'h', dots: 0 },
  { steps: 6, dur: 'q', dots: 1 },
  { steps: 4, dur: 'q', dots: 0 },
  { steps: 3, dur: '8', dots: 1 },
  { steps: 2, dur: '8', dots: 0 },
  { steps: 1, dur: '16', dots: 0 },
];

const REST_TABLE: Array<{ steps: number; dur: string; dots: number }> = [
  { steps: 16, dur: 'w', dots: 0 },
  { steps: 8, dur: 'h', dots: 0 },
  { steps: 4, dur: 'q', dots: 0 },
  { steps: 2, dur: '8', dots: 0 },
  { steps: 1, dur: '16', dots: 0 },
];

function decomposeSteps(
  totalSteps: number,
  isRest: boolean
): Array<{ dur: string; dots: number }> {
  const table = isRest ? REST_TABLE : RHYTHM_TABLE;
  const out: Array<{ dur: string; dots: number }> = [];
  let rem = Math.max(0, Math.round(totalSteps));
  while (rem > 0) {
    const match = table.find((r) => r.steps <= rem) ?? table[table.length - 1];
    out.push({ dur: match.dur, dots: match.dots });
    rem -= match.steps;
  }
  return out;
}

function buildMeasureSlots(
  notes: AbsNote[],
  barIndex: number,
  beatsPerBar: number,
  isDrum: boolean,
  clef: 'treble' | 'bass' | 'percussion'
): MeasureRenderSlot[] {
  const barStartBeat = barIndex * beatsPerBar;
  const stepsPerBar = beatsPerBar * 4;

  // Group notes falling inside this measure by quantized 16th slot
  const slotMap = new Map<number, AbsNote[]>();
  for (const n of notes) {
    const rel = n.startBeat - barStartBeat;
    if (rel < -0.125 || rel >= beatsPerBar - 0.05) continue;
    const slot = Math.max(0, Math.min(stepsPerBar - 1, Math.round(rel * 4)));
    const arr = slotMap.get(slot);
    if (arr) {
      arr.push(n);
    } else {
      slotMap.set(slot, [n]);
    }
  }

  const slots = Array.from(slotMap.keys()).sort((a, b) => a - b);
  const restKey = clef === 'bass' ? 'd/3' : 'b/4';

  if (slots.length === 0) {
    return [{ keys: [restKey], accidentals: [null], durationSteps: stepsPerBar, isRest: true }];
  }

  const out: MeasureRenderSlot[] = [];
  let cursor = 0;

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (slot > cursor) {
      out.push({
        keys: [restKey],
        accidentals: [null],
        durationSteps: slot - cursor,
        isRest: true,
      });
      cursor = slot;
    }

    const nextSlot = i + 1 < slots.length ? slots[i + 1] : stepsPerBar;
    const maxAvail = Math.max(1, nextSlot - cursor);
    const group = slotMap.get(slot) ?? [];

    const maxDesiredSteps = Math.max(
      1,
      Math.round(Math.max(...group.map((g) => g.durationBeats)) * 4)
    );
    const durSteps = Math.min(maxAvail, maxDesiredSteps);

    if (isDrum) {
      const seen = new Set<string>();
      const keys: string[] = [];
      for (const g of group) {
        const k = drumVoiceToVexKey(g.pitch as DrumVoiceKey);
        if (!seen.has(k)) {
          seen.add(k);
          keys.push(k);
        }
      }
      out.push({
        keys: keys.length > 0 ? keys : ['c/5'],
        accidentals: keys.map(() => null),
        durationSteps: durSteps,
        isRest: false,
      });
    } else {
      // Deduplicate & sort ascending MIDI pitches (required by VexFlow)
      const uniqueMidis = Array.from(
        new Set(group.map((g) => Math.max(21, Math.min(108, Math.round(Number(g.pitch) || 60)))))
      ).sort((a, b) => a - b);

      const mapped = uniqueMidis.map(midiToVexKey);
      out.push({
        keys: mapped.map((m) => m.key),
        accidentals: mapped.map((m) => m.accidental),
        durationSteps: durSteps,
        isRest: false,
      });
    }

    cursor += durSteps;
  }

  if (cursor < stepsPerBar) {
    out.push({
      keys: [restKey],
      accidentals: [null],
      durationSteps: stepsPerBar - cursor,
      isRest: true,
    });
  }

  return out;
}

function buildVexNotesForMeasure(
  slots: MeasureRenderSlot[],
  clef: 'treble' | 'bass' | 'percussion',
  beatsPerBar: number
): { notes: StaveNote[]; ties: StaveTie[]; voice: Voice } {
  const staveNotes: StaveNote[] = [];
  const ties: StaveTie[] = [];
  const stepsPerBar = beatsPerBar * 4;

  for (const slot of slots) {
    // Whole-bar rest shorthand when measure is completely empty
    if (slot.isRest && slot.durationSteps === stepsPerBar && beatsPerBar === 4) {
      staveNotes.push(
        new StaveNote({
          keys: slot.keys,
          duration: 'wr',
          clef,
          alignCenter: true,
        })
      );
      continue;
    }

    const chunks = decomposeSteps(slot.durationSteps, slot.isRest);
    const chunkNotes: StaveNote[] = [];

    for (const chunk of chunks) {
      const note = new StaveNote({
        keys: slot.keys,
        duration: slot.isRest ? `${chunk.dur}r` : chunk.dur,
        dots: chunk.dots,
        clef,
        autoStem: !slot.isRest,
      });

      if (chunk.dots > 0) {
        Dot.buildAndAttach([note], { all: true });
      }

      if (!slot.isRest) {
        slot.accidentals.forEach((acc, keyIdx) => {
          if (acc) {
            note.addModifier(new Accidental(acc), keyIdx);
          }
        });
      }

      staveNotes.push(note);
      chunkNotes.push(note);
    }

    if (!slot.isRest && chunkNotes.length > 1) {
      for (let c = 0; c < chunkNotes.length - 1; c++) {
        ties.push(
          new StaveTie({
            firstNote: chunkNotes[c],
            lastNote: chunkNotes[c + 1],
            firstIndexes: chunkNotes[c].keys.map((_, idx) => idx),
            lastIndexes: chunkNotes[c + 1].keys.map((_, idx) => idx),
          })
        );
      }
    }
  }

  const voice = new Voice({ numBeats: beatsPerBar, beatValue: 4 });
  voice.setMode(Voice.Mode.SOFT);
  voice.addTickables(staveNotes);

  return { notes: staveNotes, ties, voice };
}

function collectTrackNotes(track: DawTrack): AbsNote[] {
  const all: AbsNote[] = [];
  for (const clip of track.clips) {
    for (const n of clip.notes) {
      if (n.startBeat >= clip.lengthBeats) continue;
      all.push({
        pitch: n.pitch,
        startBeat: clip.startBeat + n.startBeat,
        durationBeats: Math.max(0.25, n.durationBeats),
      });
    }
  }
  return all.sort((a, b) => a.startBeat - b.startBeat);
}

function detectTrackStaffMode(
  track: DawTrack,
  notes: AbsNote[]
): 'percussion' | 'treble' | 'bass' | 'grand' {
  if (track.type === 'drum') return 'percussion';
  if (notes.length === 0) return 'treble';
  const midis = notes.map((n) => Number(n.pitch)).filter((p) => !Number.isNaN(p));
  if (midis.length === 0) return 'treble';
  const minP = Math.min(...midis);
  const maxP = Math.max(...midis);
  const avgP = midis.reduce((s, p) => s + p, 0) / midis.length;
  if (minP < 57 && maxP >= 64) return 'grand';
  if (avgP < 57) return 'bass';
  return 'treble';
}

export async function exportProjectToPdf(project: DawProject) {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  // A4 Landscape logical canvas (2x Retina scale for crisp print & Korean typography)
  const PAGE_W = 1400;
  const PAGE_H = 990;
  const SCALE = 2;
  const MARGIN_X = 56;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const BARS_PER_LINE = 4;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  const pdfW = doc.internal.pageSize.getWidth();
  const pdfH = doc.internal.pageSize.getHeight();

  const pages: HTMLCanvasElement[] = [];

  const createPageCanvas = (isFirstPage: boolean): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; y: number } => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W * SCALE;
    canvas.height = PAGE_H * SCALE;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(SCALE, SCALE);

    // Paper white background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    if (isFirstPage) {
      // Elegant sheet music header
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 28px "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(project.name || '무제 악보', PAGE_W / 2, 54);

      ctx.fillStyle = '#475569';
      ctx.font = '500 14px "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      ctx.fillText(
        `Tempo: ♩ = ${project.bpm} BPM   |   박자: ${project.beatsPerBar}/4   |   StudioNote Score`,
        PAGE_W / 2,
        80
      );

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, 96);
      ctx.lineTo(PAGE_W - MARGIN_X, 96);
      ctx.stroke();

      return { canvas, ctx, y: 118 };
    }

    ctx.fillStyle = '#64748b';
    ctx.font = '500 12px "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${project.name} · ♩ = ${project.bpm}`, MARGIN_X, 34);
    return { canvas, ctx, y: 54 };
  };

  let currentPage = createPageCanvas(true);
  pages.push(currentPage.canvas);

  const ensureSpace = (neededHeight: number) => {
    if (currentPage.y + neededHeight > PAGE_H - 52) {
      currentPage = createPageCanvas(false);
      pages.push(currentPage.canvas);
    }
  };

  const renderVexStavesOnCurrentPage = (
    drawFn: (vfCtx: ReturnType<Renderer['getContext']>) => void
  ) => {
    const renderer = new Renderer(currentPage.canvas, Renderer.Backends.CANVAS);
    const vfCtx = renderer.getContext();
    // Match physical SCALE transform because Renderer does not auto-scale existing context
    currentPage.ctx.save();
    try {
      drawFn(vfCtx);
    } finally {
      currentPage.ctx.restore();
    }
  };

  const notationTracks = project.tracks.filter((t) => t.type !== 'audio');
  const audibleTracks = notationTracks.filter((t) =>
    t.clips.some((c) => c.notes.length > 0)
  );
  const tracksToExport =
    audibleTracks.length > 0 ? audibleTracks : notationTracks.slice(0, 1);

  for (let tIdx = 0; tIdx < tracksToExport.length; tIdx++) {
    const track = tracksToExport[tIdx];
    const absNotes = collectTrackNotes(track);
    const instDef = getInstrumentDef(track.instrumentId);
    const staffMode = detectTrackStaffMode(track, absNotes);

    const maxNoteEnd = absNotes.reduce(
      (m, n) => Math.max(m, n.startBeat + n.durationBeats),
      0
    );
    const activeBars = Math.max(
      BARS_PER_LINE,
      Math.min(
        project.totalBars,
        Math.ceil(Math.max(maxNoteEnd, project.beatsPerBar) / project.beatsPerBar)
      )
    );
    const lineCount = Math.ceil(activeBars / BARS_PER_LINE);

    const systemHeight = staffMode === 'grand' ? 215 : 122;

    // Ensure at least Track Header + first system fit together
    ensureSpace(34 + systemHeight);

    // Track Heading Strip
    currentPage.ctx.fillStyle = '#f1f5f9';
    currentPage.ctx.fillRect(MARGIN_X, currentPage.y, CONTENT_W, 26);
    currentPage.ctx.fillStyle = '#d97706';
    currentPage.ctx.fillRect(MARGIN_X, currentPage.y, 5, 26);

    currentPage.ctx.fillStyle = '#0f172a';
    currentPage.ctx.font = 'bold 14px "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    currentPage.ctx.textAlign = 'left';
    currentPage.ctx.fillText(
      `Track ${tIdx + 1}. ${track.name}  (${instDef.name})`,
      MARGIN_X + 14,
      currentPage.y + 18
    );
    currentPage.y += 34;

    for (let lineIdx = 0; lineIdx < lineCount; lineIdx++) {
      ensureSpace(systemHeight + 16);

      const startBar = lineIdx * BARS_PER_LINE;
      const barsOnLine = Math.min(BARS_PER_LINE, activeBars - startBar);
      const firstMeasureW = Math.floor(CONTENT_W * 0.285);
      const regularMeasureW = Math.floor((CONTENT_W - firstMeasureW) / Math.max(1, BARS_PER_LINE - 1));

      const topStaveY = currentPage.y + 16;
      const bassStaveY = topStaveY + 92;

      renderVexStavesOnCurrentPage((vfCtx) => {
        let curX = MARGIN_X;
        const trebleStaves: Stave[] = [];
        const bassStaves: Stave[] = [];

        for (let bOffset = 0; bOffset < barsOnLine; bOffset++) {
          const barIndex = startBar + bOffset;
          const measureW = bOffset === 0 ? firstMeasureW : regularMeasureW;

          if (staffMode === 'grand') {
            const trebleStave = new Stave(curX, topStaveY, measureW);
            const bassStave = new Stave(curX, bassStaveY, measureW);

            trebleStave.setMeasure(barIndex + 1);
            if (bOffset === 0) {
              trebleStave.addClef('treble').addTimeSignature(`${project.beatsPerBar}/4`);
              bassStave.addClef('bass').addTimeSignature(`${project.beatsPerBar}/4`);
              if (lineIdx === 0 && tIdx === 0) {
                trebleStave.setTempo({ duration: 'q', bpm: project.bpm }, -22);
              }
            }
            if (barIndex === activeBars - 1) {
              trebleStave.setEndBarType(3); // END barline
              bassStave.setEndBarType(3);
            }

            trebleStave.setContext(vfCtx).draw();
            bassStave.setContext(vfCtx).draw();
            trebleStaves.push(trebleStave);
            bassStaves.push(bassStave);

            // Split notes >= 60 (C4) to treble, < 60 to bass
            const trebleNotes = absNotes.filter((n) => Number(n.pitch) >= 60);
            const bassNotes = absNotes.filter((n) => Number(n.pitch) < 60);

            const trebleSlots = buildMeasureSlots(trebleNotes, barIndex, project.beatsPerBar, false, 'treble');
            const bassSlots = buildMeasureSlots(bassNotes, barIndex, project.beatsPerBar, false, 'bass');

            const tBuilt = buildVexNotesForMeasure(trebleSlots, 'treble', project.beatsPerBar);
            const bBuilt = buildVexNotesForMeasure(bassSlots, 'bass', project.beatsPerBar);

            const tBeams = Beam.generateBeams(tBuilt.notes);
            const bBeams = Beam.generateBeams(bBuilt.notes);

            const formatter = new Formatter();
            formatter.joinVoices([tBuilt.voice]).joinVoices([bBuilt.voice]);
            const availW = Math.max(80, measureW - (bOffset === 0 ? 78 : 22));
            formatter.format([tBuilt.voice, bBuilt.voice], availW);

            tBuilt.voice.draw(vfCtx, trebleStave);
            bBuilt.voice.draw(vfCtx, bassStave);
            tBeams.forEach((bm) => bm.setContext(vfCtx).draw());
            bBeams.forEach((bm) => bm.setContext(vfCtx).draw());
            tBuilt.ties.forEach((tie) => tie.setContext(vfCtx).draw());
            bBuilt.ties.forEach((tie) => tie.setContext(vfCtx).draw());
          } else {
            const clef = staffMode;
            const stave = new Stave(curX, topStaveY, measureW);
            stave.setMeasure(barIndex + 1);

            if (bOffset === 0) {
              stave.addClef(clef).addTimeSignature(`${project.beatsPerBar}/4`);
              if (lineIdx === 0 && tIdx === 0) {
                stave.setTempo({ duration: 'q', bpm: project.bpm }, -22);
              }
            }
            if (barIndex === activeBars - 1) {
              stave.setEndBarType(3);
            }

            stave.setContext(vfCtx).draw();

            const slots = buildMeasureSlots(
              absNotes,
              barIndex,
              project.beatsPerBar,
              track.type === 'drum',
              clef
            );
            const built = buildVexNotesForMeasure(slots, clef, project.beatsPerBar);
            const beams = Beam.generateBeams(built.notes);

            const availW = Math.max(80, measureW - (bOffset === 0 ? 78 : 22));
            new Formatter().joinVoices([built.voice]).format([built.voice], availW);

            built.voice.draw(vfCtx, stave);
            beams.forEach((bm) => bm.setContext(vfCtx).draw());
            built.ties.forEach((tie) => tie.setContext(vfCtx).draw());
          }

          curX += measureW;
        }

        // Draw Grand Staff Brace & Connectors
        if (staffMode === 'grand' && trebleStaves.length > 0 && bassStaves.length > 0) {
          new StaveConnector(trebleStaves[0], bassStaves[0])
            .setType('brace')
            .setContext(vfCtx)
            .draw();
          new StaveConnector(trebleStaves[0], bassStaves[0])
            .setType('singleLeft')
            .setContext(vfCtx)
            .draw();
          const lastIdx = trebleStaves.length - 1;
          new StaveConnector(trebleStaves[lastIdx], bassStaves[lastIdx])
            .setType('singleRight')
            .setContext(vfCtx)
            .draw();
        }
      });

      currentPage.y += systemHeight + 10;
    }

    currentPage.y += 14;
  }

  // Stamp page numbers & write every rendered canvas into A4 PDF pages
  const totalPages = pages.length;
  pages.forEach((pageCanvas, idx) => {
    const ctx = pageCanvas.getContext('2d')!;
    ctx.fillStyle = '#64748b';
    ctx.font = '500 11px "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`StudioNote DAW · ${idx + 1} / ${totalPages}`, PAGE_W / 2, PAGE_H - 22);

    if (idx > 0) doc.addPage();
    const imgData = pageCanvas.toDataURL('image/png');
    doc.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH);
  });

  // Unused import guard for StaveTempo if tree-shaker checks
  void StaveTempo;

  const safeName = project.name.replace(/[^\w가-힣\-_ ]+/g, '').trim() || 'studionote-score';
  doc.save(`${safeName}-악보.pdf`);
}
