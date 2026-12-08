class SessionExporter {
    constructor(bus, progressionManager, soundEngine, drumMachine = null, melodyLooper = null, transportEngine = null) {
        this.bus = bus;
        this.progressionManager = progressionManager;
        this.soundEngine = soundEngine;
        this.drumMachine = drumMachine;
        this.melodyLooper = melodyLooper;
        this.transportEngine = transportEngine;
        this.initDOM();
    }

    initDOM() {
        document.getElementById('btn-export-midi')?.addEventListener('click', () => this.exportMidi());
        document.getElementById('btn-export-json')?.addEventListener('click', () => this.exportJson());

        const btnImportJson = document.getElementById('btn-import-json');
        const fileInput = document.getElementById('import-session-file');
        if (btnImportJson && fileInput) {
            btnImportJson.addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                this.importJson(file);
                fileInput.value = '';
            });
        }
    }

    getBpm() {
        const val = parseInt(document.getElementById('loop-bpm')?.value || '90', 10);
        return Number.isFinite(val) ? Math.max(40, Math.min(200, val)) : 90;
    }

    getBaseFilename() {
        const key = (this.progressionManager?.currentKey || 'C').replace('/', '-');
        const mode = this.progressionManager?.currentMode || 'ionian';
        const bpm = this.getBpm();
        return `harmony-${key}-${mode}-${bpm}bpm`;
    }

    buildSessionPayload() {
        const pm = this.progressionManager;
        pm?.saveCurrentSectionState();
        return {
            version: 3,
            name: document.getElementById('prog-name')?.textContent || 'Custom Session',
            goal: document.getElementById('session-goal')?.value || '',
            key: pm?.currentKey || 'C',
            mode: pm?.currentMode || 'ionian',
            bpm: this.getBpm(),
            articulation: pm?.articulation || 'strum',
            transport: this.transportEngine ? this.transportEngine.getState() : null,
            activeSection: pm?.activeSection || 'A',
            voiceLeadingEnabled: !!pm?.voiceLeadingEnabled,
            sections: pm?.sections || null,
            numerals: [...(pm?.currentNumerals || [])],
            chords: (pm?.mappedChords || []).map(c => ({ roman: c.roman, chord: c.chord, modifiers: c.modifiers || [], inversion: c.inversion || 0, beats: c.beats || 4 })),
            synth: this.soundEngine ? this.soundEngine.getState() : null,
            drums: this.drumMachine ? this.drumMachine.getState() : null,
            melody: this.melodyLooper ? this.melodyLooper.getState() : null
        };
    }

    exportJson() {
        const payload = this.buildSessionPayload();
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        this.triggerDownload(blob, `${this.getBaseFilename()}.json`);
    }

    importJson(file) {
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const data = JSON.parse(reader.result);
                if (!data || typeof data !== 'object') return;
                this.bus.emit('sessionLoaded', data);
            } catch (err) {
                console.error('Error al importar sesión JSON:', err);
            }
        };
        reader.readAsText(file);
    }

    encodeVarLen(value) {
        const bytes = [value & 0x7f];
        let v = value >> 7;
        while (v > 0) {
            bytes.unshift((v & 0x7f) | 0x80);
            v >>= 7;
        }
        return bytes;
    }

    eventsToTrackBytes(events, includeTempoBpm = null) {
        events.sort((a, b) => a.tick - b.tick);
        const bytes = [];
        if (includeTempoBpm !== null) {
            const mpqn = Math.round(60000000 / includeTempoBpm);
            bytes.push(0x00, 0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff);
        }
        let lastTick = 0;
        events.forEach(ev => {
            const delta = Math.max(0, ev.tick - lastTick);
            bytes.push(...this.encodeVarLen(delta), ev.type, ev.note & 0x7f, ev.vel);
            lastTick = ev.tick;
        });
        bytes.push(0x00, 0xff, 0x2f, 0x00);
        return bytes;
    }

    exportMidi() {
        const pm = this.progressionManager;
        pm?.saveCurrentSectionState();
        this.drumMachine?.saveCurrentSectionPattern?.();

        const ticksPerQuarter = 480;
        const stepTicks = ticksPerQuarter / 4; // 120 ticks por semicorchea
        const bpm = this.getBpm();
        const articulation = pm?.articulation || 'strum';

        const secA = pm?.sections?.A?.numerals?.length ? pm.sections.A : { numerals: pm?.currentNumerals || [], slotModifiers: pm?.slotModifiers || [], slotInversions: pm?.slotInversions || [], slotBeats: pm?.slotBeats || [] };
        const secB = pm?.sections?.B?.numerals?.length ? pm.sections.B : null;
        const sectionsToExport = secB ? [{ id: 'A', sec: secA }, { id: 'B', sec: secB }] : [{ id: 'A', sec: secA }];

        const chordEvents = [];
        const bassEvents = [];
        const drumEvents = [];
        const drumMap = { kick: 36, snare: 38, hat: 42, perc: 37 };
        let cursorTick = 0;

        sectionsToExport.forEach(({ id, sec }) => {
            const numerals = sec.numerals || [];
            if (numerals.length === 0) return;

            const chords = numerals.map((roman, idx) => ({
                roman,
                chord: pm.getChordNameForDegree(roman),
                modifiers: sec.slotModifiers?.[idx] || [],
                inversion: sec.slotInversions?.[idx] || 0,
                beats: sec.slotBeats?.[idx] || 4
            }));

            let prevNotes = null;
            const resolveSlotNotes = (slotIdx) => {
                const entry = chords[slotIdx % chords.length];
                if (!entry || entry.chord === '???') return [];
                const origMods = pm.slotModifiers;
                const origInvs = pm.slotInversions;
                pm.slotModifiers = sec.slotModifiers || [];
                pm.slotInversions = sec.slotInversions || [];
                const notes = pm.getChordMidiNotes(entry.chord, slotIdx % chords.length, prevNotes);
                pm.slotModifiers = origMods;
                pm.slotInversions = origInvs;
                if (pm.voiceLeadingEnabled) prevNotes = notes;
                return notes;
            };

            const sectionStartTick = cursorTick;
            chords.forEach((c, idx) => {
                const durTicks = (c.beats || 4) * ticksPerQuarter;
                const allNotes = resolveSlotNotes(idx).sort((a, b) => a - b);
                if (allNotes.length > 0) {
                    const bassNote = allNotes[0];
                    const upper = allNotes.length > 1 ? allNotes.slice(1) : allNotes;
                    bassEvents.push({ tick: cursorTick, type: 0x91, note: bassNote, vel: 95 });
                    bassEvents.push({ tick: cursorTick + durTicks - 10, type: 0x81, note: bassNote, vel: 0 });

                    upper.forEach((midi, nIdx) => {
                        const stagger = articulation === 'strum' ? nIdx * 16 : 0;
                        chordEvents.push({ tick: cursorTick + stagger, type: 0x90, note: midi, vel: 84 });
                        chordEvents.push({ tick: cursorTick + durTicks - 10, type: 0x80, note: midi, vel: 0 });
                    });
                }
                cursorTick += durTicks;
            });

            const secDrumSnap = this.drumMachine?.sectionPatterns?.[id] || this.drumMachine?.snapshotCurrentPattern?.();
            const secSteps = secDrumSnap?.steps || this.drumMachine?.steps || 16;
            if (secDrumSnap?.tracks) {
                const secLenTicks = cursorTick - sectionStartTick;
                for (let relTick = 0; relTick < secLenTicks; relTick += stepTicks) {
                    const stepIdx = Math.floor(relTick / stepTicks) % secSteps;
                    secDrumSnap.tracks.slice(0, 4).forEach(track => {
                        if (!track.muted && track.steps[stepIdx]) {
                            const note = drumMap[track.id] || 36;
                            const absTick = sectionStartTick + relTick;
                            drumEvents.push({ tick: absTick, type: 0x99, note, vel: 95 });
                            drumEvents.push({ tick: absTick + Math.floor(stepTicks * 0.6), type: 0x89, note, vel: 0 });
                        }
                    });
                }
            }
        });

        if (chordEvents.length === 0) return;

        const tracks = [this.eventsToTrackBytes(chordEvents, bpm)];
        if (bassEvents.length > 0) tracks.push(this.eventsToTrackBytes(bassEvents));

        const melodyEvents = [];
        if (this.melodyLooper?.events?.length && !this.melodyLooper.isMuted) {
            this.melodyLooper.events.forEach(ev => {
                const startTick = ev.step16 * stepTicks;
                const durTicks = Math.max(stepTicks, (ev.durSteps || 2) * stepTicks - 10);
                melodyEvents.push({ tick: startTick, type: 0x92, note: ev.midi, vel: ev.velocity || 95 });
                melodyEvents.push({ tick: startTick + durTicks, type: 0x82, note: ev.midi, vel: 0 });
            });
            tracks.push(this.eventsToTrackBytes(melodyEvents));
        }

        if (drumEvents.length > 0) tracks.push(this.eventsToTrackBytes(drumEvents));

        const header = [
            0x4d, 0x54, 0x68, 0x64,
            0x00, 0x00, 0x00, 0x06,
            0x00, tracks.length > 1 ? 0x01 : 0x00,
            0x00, tracks.length,
            (ticksPerQuarter >> 8) & 0xff, ticksPerQuarter & 0xff
        ];

        const fullBytes = [...header];
        tracks.forEach(tb => {
            const len = tb.length;
            fullBytes.push(
                0x4d, 0x54, 0x72, 0x6b,
                (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff,
                ...tb
            );
        });

        const midiBytes = new Uint8Array(fullBytes);
        const blob = new Blob([midiBytes], { type: 'audio/midi' });
        this.triggerDownload(blob, `${this.getBaseFilename()}.mid`);
    }

    triggerDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
}
