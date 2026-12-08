class SessionExporter {
    constructor(bus, progressionManager, soundEngine, drumMachine = null) {
        this.bus = bus;
        this.progressionManager = progressionManager;
        this.soundEngine = soundEngine;
        this.drumMachine = drumMachine;
        this.initDOM();
    }

    initDOM() {
        const btnExportMidi = document.getElementById('btn-export-midi');
        if (btnExportMidi) {
            btnExportMidi.addEventListener('click', () => this.exportMidi());
        }

        const btnExportJson = document.getElementById('btn-export-json');
        if (btnExportJson) {
            btnExportJson.addEventListener('click', () => this.exportJson());
        }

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
            version: 2,
            name: document.getElementById('prog-name')?.textContent || 'Custom Session',
            goal: document.getElementById('session-goal')?.value || '',
            key: pm?.currentKey || 'C',
            mode: pm?.currentMode || 'ionian',
            bpm: this.getBpm(),
            activeSection: pm?.activeSection || 'A',
            voiceLeadingEnabled: !!pm?.voiceLeadingEnabled,
            sections: pm?.sections || null,
            numerals: [...(pm?.currentNumerals || [])],
            chords: (pm?.mappedChords || []).map(c => ({ roman: c.roman, chord: c.chord, modifiers: c.modifiers || [], inversion: c.inversion || 0 })),
            synth: this.soundEngine ? this.soundEngine.getState() : null,
            drums: this.drumMachine ? this.drumMachine.getState() : null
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

    exportMidi() {
        const pm = this.progressionManager;
        pm?.saveCurrentSectionState();

        const ticksPerQuarter = 480;
        const stepTicks = ticksPerQuarter / 4; // semicorchea = 120 ticks
        const drumSteps = this.drumMachine?.steps || 16;
        const barTicks = stepTicks * drumSteps;
        const chordTicks = ticksPerQuarter * 2;
        const bpm = this.getBpm();
        const mpqn = Math.round(60000000 / bpm);

        this.drumMachine?.saveCurrentSectionPattern?.();

        // Recopilar secciones a exportar (A y B con sus propios acordes y ritmos)
        const secA = pm?.sections?.A?.numerals?.length ? pm.sections.A : { numerals: pm?.currentNumerals || [], slotModifiers: pm?.slotModifiers || [], slotInversions: pm?.slotInversions || [] };
        const secB = pm?.sections?.B?.numerals?.length ? pm.sections.B : null;
        const sectionsToExport = secB ? [{ id: 'A', sec: secA }, { id: 'B', sec: secB }] : [{ id: 'A', sec: secA }];

        const chordEvents = [];
        const drumEvents = [];
        const drumMap = { kick: 36, snare: 38, hat: 42, perc: 37 };
        let cursorTick = 0;

        sectionsToExport.forEach(({ id, sec }) => {
            const numerals = sec.numerals || [];
            if (numerals.length === 0) return;
            const secDrumSnap = this.drumMachine?.sectionPatterns?.[id] || this.drumMachine?.snapshotCurrentPattern?.();
            const secSteps = secDrumSnap?.steps || drumSteps;
            const secBarTicks = stepTicks * secSteps;
            const chordTrackObj = secDrumSnap?.tracks?.[4];
            const chordTrackSteps = (!chordTrackObj?.muted && chordTrackObj?.steps) ? chordTrackObj.steps : [];
            const hasRhythmicChords = chordTrackSteps.some(v => v && typeof v === 'object');

            const chords = numerals.map((roman, idx) => ({
                roman,
                chord: pm.getChordNameForDegree(roman),
                modifiers: sec.slotModifiers?.[idx] || [],
                inversion: sec.slotInversions?.[idx] || 0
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
            if (hasRhythmicChords) {
                const activeSteps = [];
                for (let s = 0; s < secSteps; s++) {
                    if (chordTrackSteps[s] && typeof chordTrackSteps[s] === 'object') {
                        activeSteps.push({ step: s, slot: chordTrackSteps[s].slot, type: chordTrackSteps[s].type });
                    }
                }
                activeSteps.forEach((item, idx) => {
                    const startTick = cursorTick + item.step * stepTicks;
                    const nextStep = activeSteps[idx + 1]?.step ?? secSteps;
                    const durTicks = item.type === 2
                        ? Math.floor(stepTicks * 0.7)
                        : Math.max(stepTicks, (nextStep - item.step) * stepTicks - 10);
                    const notes = resolveSlotNotes(item.slot);
                    notes.forEach(midi => {
                        chordEvents.push({ tick: startTick, type: 0x90, note: midi, vel: item.type === 2 ? 78 : 85 });
                        chordEvents.push({ tick: startTick + durTicks, type: 0x80, note: midi, vel: 0 });
                    });
                });
                cursorTick += secBarTicks;
            } else {
                chords.forEach((_, idx) => {
                    const notes = resolveSlotNotes(idx);
                    notes.forEach(midi => {
                        chordEvents.push({ tick: cursorTick, type: 0x90, note: midi, vel: 85 });
                        chordEvents.push({ tick: cursorTick + chordTicks - 10, type: 0x80, note: midi, vel: 0 });
                    });
                    cursorTick += chordTicks;
                });
            }

            // Batería de esta sección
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

        chordEvents.sort((a, b) => a.tick - b.tick);
        const trackBytes = [0x00, 0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff];
        let lastChordTick = 0;
        chordEvents.forEach(ev => {
            const delta = Math.max(0, ev.tick - lastChordTick);
            trackBytes.push(...this.encodeVarLen(delta), ev.type, ev.note & 0x7f, ev.vel);
            lastChordTick = ev.tick;
        });
        trackBytes.push(0x00, 0xff, 0x2f, 0x00);

        const tracks = [trackBytes];

        // Pista 2: Caja de Ritmos (Kick, Snare, Hat, Perc) en Canal 10 GM
        if (drumEvents.length > 0) {
            drumEvents.sort((a, b) => a.tick - b.tick);
            const drumBytes = [];
            let lastTick = 0;
            drumEvents.forEach(ev => {
                const delta = Math.max(0, ev.tick - lastTick);
                drumBytes.push(...this.encodeVarLen(delta), ev.type, ev.note & 0x7f, ev.vel);
                lastTick = ev.tick;
            });
            drumBytes.push(0x00, 0xff, 0x2f, 0x00);
            tracks.push(drumBytes);
        }

        const header = [
            0x4d, 0x54, 0x68, 0x64, // MThd
            0x00, 0x00, 0x00, 0x06, // header length
            0x00, tracks.length > 1 ? 0x01 : 0x00, // format 1 si hay 2 pistas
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
