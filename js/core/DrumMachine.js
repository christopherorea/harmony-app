class DrumMachine {
    constructor(bus) {
        this.bus = bus;
        this.container = document.getElementById('drum-machine-container');
        this.steps = 16;
        this.currentStep = 0;
        this.isPlaying = false;
        this.loopInterval = null;
        this.bpm = 90;
        this.muted = false;
        this.audioReady = false;
        this.syncWithMusic = true;

        this.tracks = [
            { id: 'kick',   label: 'Kick',    steps: new Array(16).fill(0) },
            { id: 'snare',  label: 'Snare',   steps: new Array(16).fill(0) },
            { id: 'hat',    label: 'Hi-Hat',  steps: new Array(16).fill(0) },
            { id: 'perc',   label: 'Perc',    steps: new Array(16).fill(0) },
            { id: 'chords', label: 'Acordes', steps: new Array(16).fill(0) }
        ];

        this.currentProgression = [];
        this.activeModifiers = [];
        this.octaveOffset = 0;
        this.voiceLeadingEnabled = false;
        this.selectedChordBrush = 0; // Índice del acorde de la progresión seleccionado para pintar
        this.activeChordNotes = [];
        this.staccatoTimer = null;
        this.activeSection = 'A';
        this.sectionPatterns = { A: null, B: null };

        // En 'chords', cada paso guarda null o { slot: 0..7, type: 1 (sustain) | 2 (staccato) }
        this.presets = {
            neosoul: {
                kick:   [1,0,0,1, 0,0,1,0, 0,0,1,0, 0,0,0,0],
                snare:  [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
                hat:    [1,0,1,0, 1,0,1,1, 1,0,1,0, 1,0,1,0],
                perc:   [0,0,0,0, 0,0,0,0, 0,1,0,0, 0,0,1,0],
                chords: [
                    { slot: 0, type: 1 }, null, null, { slot: 0, type: 2 },
                    null, null, { slot: 1, type: 1 }, null,
                    null, null, { slot: 2, type: 2 }, null,
                    { slot: 3, type: 1 }, null, { slot: 3, type: 2 }, null
                ]
            },
            dembow: {
                kick:   [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0],
                snare:  [0,0,0,1, 0,0,1,0, 0,0,0,1, 0,0,1,0],
                hat:    [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0],
                perc:   [0,0,1,0, 0,0,0,0, 0,0,1,0, 0,1,0,0],
                chords: [
                    { slot: 0, type: 1 }, null, null, { slot: 0, type: 2 },
                    null, null, { slot: 1, type: 1 }, null,
                    { slot: 2, type: 1 }, null, null, { slot: 2, type: 2 },
                    null, null, { slot: 3, type: 1 }, null
                ]
            },
            catedral: {
                kick:   [1,0,0,0, 0,0,0,0, 0,0,1,0, 0,0,0,0],
                snare:  [0,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0],
                hat:    [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0],
                perc:   [0,0,0,0, 0,1,0,0, 0,0,0,0, 0,0,0,1],
                chords: [
                    { slot: 0, type: 1 }, null, null, null,
                    null, null, null, null,
                    { slot: 1, type: 1 }, null, null, null,
                    null, null, null, null
                ]
            }
        };

        this.initAudio();
        this.render();
        this.loadPreset('neosoul');
        this.attachEvents();
    }

    initAudio() {
        this.masterGain = new Tone.Gain(0.65).toDestination();

        this.kick = new Tone.MembraneSynth({
            pitchDecay: 0.045,
            octaves: 5,
            oscillator: { type: 'sine' },
            envelope: { attack: 0.001, decay: 0.25, sustain: 0.01, release: 0.15 }
        }).connect(this.masterGain);

        this.snareFilter = new Tone.Filter(1600, 'highpass').connect(this.masterGain);
        this.snare = new Tone.NoiseSynth({
            volume: -6,
            noise: { type: 'white' },
            envelope: { attack: 0.001, decay: 0.14, sustain: 0, release: 0.04 }
        }).connect(this.snareFilter);

        this.hatFilter = new Tone.Filter(6500, 'highpass').connect(this.masterGain);
        this.hat = new Tone.NoiseSynth({
            volume: -14,
            noise: { type: 'white' },
            envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.02 }
        }).connect(this.hatFilter);

        this.perc = new Tone.Synth({
            volume: -10,
            oscillator: { type: 'triangle' },
            envelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.03 }
        }).connect(this.masterGain);
    }

    attachEvents() {
        this.bus.on('audioMuted', (isMuted) => {
            this.muted = isMuted;
            if (isMuted) this.stop();
        });

        this.bus.on('panic', () => this.stop());

        this.bus.on('transportTick', ({ step16, time }) => {
            if (!this.isPlaying || this.muted) return;
            this.tickAt(step16 % this.steps, time);
        });

        this.bus.on('transportStateChanged', ({ isPlaying }) => {
            if (!isPlaying && this.isPlaying) {
                this.isPlaying = false;
                this.currentStep = 0;
                this.chordCursor = 0;
                this.releaseChordNotes();
                Tone.Draw.schedule(() => {
                    this.updateToggleBtn();
                    this.highlightPlayhead(-1);
                }, Tone.now());
            }
        });

        this.bus.on('progressionUpdated', (data) => {
            this.currentProgression = data?.mappedChords || [];
            this.renderChordBrush();
            this.syncPads();
        });

        this.bus.on('modifiersUpdated', (mods) => {
            this.activeModifiers = Array.isArray(mods) ? mods : [];
        });
        this.bus.on('octaveChanged', (offset) => {
            this.octaveOffset = offset || 0;
        });

        this.bus.on('sectionChanged', ({ section, copyFromA }) => {
            this.saveCurrentSectionPattern();
            if (copyFromA) {
                this.sectionPatterns.B = this.clonePattern(this.sectionPatterns.A);
            }
            this.activeSection = section || 'A';
            const target = this.sectionPatterns[this.activeSection];
            if (target) {
                this.applyPatternSnapshot(target);
            } else {
                this.saveCurrentSectionPattern();
            }
        });

        this.bus.on('transportStarted', (info) => {
            if (this.syncWithMusic) {
                this.skipChordsInSync = info?.source === 'progression';
                this.stop();
                this.start();
            }
        });

        this.bus.on('transportStopped', () => {
            if (this.syncWithMusic) {
                this.skipChordsInSync = false;
                this.stop();
            }
        });

        const bpmInput = document.getElementById('loop-bpm');
        if (bpmInput) {
            bpmInput.addEventListener('input', (e) => {
                this.bpm = parseInt(e.target.value, 10) || 90;
                if (this.isPlaying) {
                    this.restartInterval();
                }
            });
        }
    }

    render() {
        if (!this.container) return;

        this.container.innerHTML = `
            <div class="drum-card">
                <div class="drum-toolbar">
                    <div class="drum-toolbar-left">
                        <button id="btn-drum-toggle" class="btn btn-primary">▶️ Reproducir Ritmo</button>
                        <select id="drum-preset-select" class="ctrl-select">
                            <option value="neosoul">✨ Neo-Soul</option>
                            <option value="dembow">🔥 Dembow / Pulso</option>
                            <option value="catedral">🏛️ Catedral Minimal</option>
                        </select>
                        <select id="drum-steps-select" class="ctrl-select" title="Cantidad de pasos (boxes) por patrón">
                            <option value="8">8 pasos</option>
                            <option value="12">12 pasos</option>
                            <option value="16" selected>16 pasos</option>
                            <option value="24">24 pasos</option>
                            <option value="32">32 pasos</option>
                        </select>
                        <button id="btn-drum-sync" class="btn active" title="Arranca y se detiene automáticamente con el Loop o Ritmo Circular">🔗 Sync</button>
                        <button id="btn-drum-strudel" class="btn" title="Enviar este ritmo al editor de Strudel">🍩 → Strudel</button>
                        <button id="btn-drum-clear" class="btn">🧹 Limpiar</button>
                    </div>
                    <span class="drum-hint">Elige un acorde abajo y píntalo en la fila Acordes (clic: Sustain → Staccato · → Borrar)</span>
                </div>
                <div class="drum-chord-brush" id="drum-chord-brush"></div>
                <div class="drum-grid" id="drum-grid"></div>
            </div>
        `;

        document.getElementById('btn-drum-toggle')?.addEventListener('click', () => {
            if (this.isPlaying) {
                this.stop();
            } else {
                this.skipChordsInSync = false;
                this.start();
            }
        });

        document.getElementById('drum-preset-select')?.addEventListener('change', (e) => {
            this.loadPreset(e.target.value);
        });

        document.getElementById('drum-steps-select')?.addEventListener('change', (e) => {
            this.setSteps(parseInt(e.target.value, 10) || 16);
        });

        const btnSync = document.getElementById('btn-drum-sync');
        if (btnSync) {
            btnSync.addEventListener('click', () => {
                this.syncWithMusic = !this.syncWithMusic;
                btnSync.classList.toggle('active', this.syncWithMusic);
                this.bus.emit('drumsUpdated', this.getState());
            });
        }

        document.getElementById('btn-drum-strudel')?.addEventListener('click', () => {
            this.exportToStrudel();
        });

        document.getElementById('btn-drum-clear')?.addEventListener('click', () => {
            this.tracks.forEach((t, idx) => t.steps.fill(idx === 4 ? null : 0));
            this.syncPads();
            this.bus.emit('drumsUpdated', this.getState());
        });

        this.renderGrid();
        this.renderChordBrush();
    }

    renderGrid() {
        const grid = document.getElementById('drum-grid');
        if (!grid) return;
        grid.innerHTML = '';
        grid.style.setProperty('--drum-steps', String(this.steps));

        this.tracks.forEach((track, tIdx) => {
            const row = document.createElement('div');
            row.className = `drum-row ${track.id === 'chords' ? 'drum-row-chords' : ''} ${track.muted ? 'track-muted' : ''}`;

            const label = document.createElement('button');
            label.type = 'button';
            label.className = 'drum-track-label';
            label.title = 'Clic para silenciar / activar esta pista';
            label.textContent = track.muted ? `🔇 ${track.label}` : track.label;
            label.addEventListener('click', () => {
                track.muted = !track.muted;
                row.classList.toggle('track-muted', track.muted);
                label.textContent = track.muted ? `🔇 ${track.label}` : track.label;
                if (track.id === 'chords' && track.muted) this.releaseChordNotes();
                this.bus.emit('drumsUpdated', this.getState());
            });
            row.appendChild(label);

            const stepsWrap = document.createElement('div');
            stepsWrap.className = 'drum-steps';

            for (let s = 0; s < this.steps; s++) {
                const pad = document.createElement('button');
                pad.type = 'button';
                pad.className = `drum-pad ${s % 4 === 0 ? 'beat-start' : ''}`;
                pad.dataset.track = tIdx;
                pad.dataset.step = s;
                pad.addEventListener('click', () => {
                    if (track.id === 'chords') {
                        const cur = track.steps[s];
                        if (!cur || cur.slot !== this.selectedChordBrush) {
                            track.steps[s] = { slot: this.selectedChordBrush, type: 1 };
                        } else if (cur.type === 1) {
                            track.steps[s] = { slot: this.selectedChordBrush, type: 2 };
                        } else {
                            track.steps[s] = null;
                        }
                    } else {
                        track.steps[s] = track.steps[s] ? 0 : 1;
                    }
                    this.updatePadVisual(pad, track.steps[s], track.id === 'chords');
                    this.bus.emit('drumsUpdated', this.getState());
                });
                stepsWrap.appendChild(pad);
            }

            row.appendChild(stepsWrap);
            grid.appendChild(row);
        });
        this.syncPads();
    }

    setSteps(newSteps) {
        const count = Math.max(4, Math.min(32, parseInt(newSteps, 10) || 16));
        if (count === this.steps) return;
        this.steps = count;
        this.tracks.forEach(track => {
            const fillVal = track.id === 'chords' ? null : 0;
            while (track.steps.length < count) track.steps.push(fillVal);
            if (track.steps.length > count) track.steps.length = count;
        });
        if (this.currentStep >= count) this.currentStep = 0;
        const sel = document.getElementById('drum-steps-select');
        if (sel) sel.value = String(count);
        this.renderGrid();
        this.bus.emit('drumsUpdated', this.getState());
    }

    renderChordBrush() {
        const wrap = document.getElementById('drum-chord-brush');
        if (!wrap) return;
        if (!this.currentProgression || this.currentProgression.length === 0) {
            wrap.innerHTML = '<span class="drum-hint">Añade acordes arriba para poder pintarlos en el ritmo.</span>';
            return;
        }
        if (this.selectedChordBrush >= this.currentProgression.length) {
            this.selectedChordBrush = 0;
        }
        wrap.innerHTML = `<span class="field-label">Pincel de Acorde:</span>` + this.currentProgression.map((c, i) => `
            <button type="button" class="btn btn-xs brush-pill ${this.selectedChordBrush === i ? 'active' : ''}" data-slot="${i}">
                ${i + 1}. ${c.roman} (${c.chord})
            </button>
        `).join('');
        wrap.querySelectorAll('.brush-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                this.selectedChordBrush = parseInt(btn.dataset.slot, 10) || 0;
                wrap.querySelectorAll('.brush-pill').forEach(b => b.classList.toggle('active', b === btn));
            });
        });
    }

    updatePadVisual(pad, val, isChordRow = false) {
        if (isChordRow) {
            const hasChord = val && typeof val === 'object';
            pad.classList.toggle('on', !!hasChord);
            pad.classList.toggle('staccato', !!(hasChord && val.type === 2));
            if (hasChord && this.currentProgression.length > 0) {
                const chordObj = this.currentProgression[val.slot % this.currentProgression.length];
                pad.textContent = `${chordObj?.roman || (val.slot + 1)}${val.type === 2 ? '·' : ''}`;
            } else {
                pad.textContent = '';
            }
            return;
        }
        pad.classList.toggle('on', val > 0);
        pad.classList.remove('staccato');
        pad.textContent = '';
    }

    clonePattern(snap) {
        if (!snap) return null;
        return {
            steps: snap.steps,
            tracks: snap.tracks.map(t => ({
                id: t.id,
                muted: !!t.muted,
                steps: t.steps.map(v => (v && typeof v === 'object') ? { ...v } : v)
            }))
        };
    }

    snapshotCurrentPattern() {
        return {
            steps: this.steps,
            tracks: this.tracks.map(t => ({
                id: t.id,
                muted: !!t.muted,
                steps: t.steps.map(v => (v && typeof v === 'object') ? { ...v } : v)
            }))
        };
    }

    saveCurrentSectionPattern() {
        this.sectionPatterns[this.activeSection] = this.snapshotCurrentPattern();
    }

    applyPatternSnapshot(snap) {
        if (!snap) return;
        if (typeof snap.steps === 'number' && snap.steps !== this.steps) {
            this.setSteps(snap.steps);
        }
        snap.tracks.forEach(savedTrack => {
            const target = this.tracks.find(t => t.id === savedTrack.id);
            if (target && Array.isArray(savedTrack.steps)) {
                target.muted = !!savedTrack.muted;
                target.steps = savedTrack.steps.slice(0, this.steps).map(v =>
                    target.id === 'chords'
                        ? ((v && typeof v === 'object') ? { ...v } : null)
                        : (Number(v) || 0)
                );
            }
        });
        this.renderGrid();
        this.bus.emit('drumsUpdated', this.getState());
    }

    getState() {
        this.saveCurrentSectionPattern();
        return {
            steps: this.steps,
            syncWithMusic: this.syncWithMusic,
            activeSection: this.activeSection,
            sectionPatterns: this.sectionPatterns,
            tracks: this.tracks.map(t => ({ id: t.id, muted: !!t.muted, steps: [...t.steps] }))
        };
    }

    setState(state) {
        if (!state) return;
        if (state.sectionPatterns) {
            this.sectionPatterns = state.sectionPatterns;
        }
        if (state.activeSection) {
            this.activeSection = state.activeSection;
        }
        if (typeof state.steps === 'number' && state.steps !== this.steps) {
            this.setSteps(state.steps);
        }
        if (typeof state.syncWithMusic === 'boolean') {
            this.syncWithMusic = state.syncWithMusic;
            document.getElementById('btn-drum-sync')?.classList.toggle('active', this.syncWithMusic);
        }
        if (Array.isArray(state.tracks)) {
            state.tracks.forEach(savedTrack => {
                const target = this.tracks.find(t => t.id === savedTrack.id);
                if (target && Array.isArray(savedTrack.steps)) {
                    target.muted = !!savedTrack.muted;
                    if (target.id === 'chords') {
                        target.steps = savedTrack.steps.slice(0, this.steps).map(v => {
                            if (v && typeof v === 'object') return { slot: Number(v.slot) || 0, type: Number(v.type) || 1 };
                            return null;
                        });
                    } else {
                        target.steps = savedTrack.steps.slice(0, this.steps).map(v => Number(v) || 0);
                    }
                }
            });
            this.renderGrid();
        }
        this.saveCurrentSectionPattern();
        this.bus.emit('drumsUpdated', this.getState());
    }

    exportToStrudel() {
        this.bus.emit('requestStrudelSync');
        document.querySelector('.tab-btn[data-tab="tab-strudel"]')?.click();
    }

    loadPreset(presetId) {
        const preset = this.presets[presetId];
        if (!preset) return;
        this.tracks.forEach(track => {
            const pattern = preset[track.id];
            if (pattern) {
                const next = [];
                for (let i = 0; i < this.steps; i++) {
                    const v = pattern[i % pattern.length];
                    next.push(track.id === 'chords' ? ((v && typeof v === 'object') ? { ...v } : null) : (Number(v) || 0));
                }
                track.steps = next;
            }
        });
        this.syncPads();
        this.bus.emit('drumsUpdated', this.getState());
    }

    syncPads() {
        if (!this.container) return;
        this.container.querySelectorAll('.drum-pad').forEach(pad => {
            const tIdx = parseInt(pad.dataset.track, 10);
            const step = parseInt(pad.dataset.step, 10);
            this.updatePadVisual(pad, this.tracks[tIdx]?.steps[step], tIdx === 4);
        });
    }

    async start() {
        if (this.muted || this.isPlaying) return;
        this.isPlaying = true;
        this.currentStep = 0;
        this.chordCursor = 0;
        this.updateToggleBtn();
        this.bus.emit('requestTransportStart', { source: 'drums' });
    }

    restartInterval() {
        // Sincronizado al reloj maestro Tone.Transport
    }

    stop() {
        const wasOwnSolo = this.isPlaying && !this.skipChordsInSync;
        this.isPlaying = false;
        this.currentStep = 0;
        this.chordCursor = 0;
        this.releaseChordNotes();
        this.bus.emit('activeSlotTriggered', -1);
        this.updateToggleBtn();
        this.highlightPlayhead(-1);
        if (wasOwnSolo) {
            this.bus.emit('requestTransportStop');
        }
    }

    updateToggleBtn() {
        const btn = document.getElementById('btn-drum-toggle');
        if (!btn) return;
        btn.textContent = this.isPlaying ? '⏹️ Detener Ritmo' : '▶️ Reproducir Ritmo';
        btn.classList.toggle('btn-danger', this.isPlaying);
        btn.classList.toggle('btn-primary', !this.isPlaying);
    }

    releaseChordNotes() {
        if (this.staccatoTimer) {
            clearTimeout(this.staccatoTimer);
            this.staccatoTimer = null;
        }
        if (this.activeChordNotes.length > 0) {
            this.activeChordNotes.forEach(midi => this.bus.emit('noteOff', { midi }));
            this.activeChordNotes = [];
        }
    }

    getChordMidiNotes(chordObj, prevNotes = null) {
        if (!chordObj || !chordObj.chord || chordObj.chord === '???') return [];
        const parts = chordObj.chord.split(' ');
        let root = parts[0].split('/')[0];
        let type = 'maj';
        if (parts[1]?.toLowerCase().includes('min')) type = 'min';
        else if (parts[1]?.toLowerCase().includes('dim')) type = 'dim';
        const noteMap = { 'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11 };
        const baseMidi = 60 + (noteMap[root] ?? 0) + ((this.octaveOffset || 0) * 12);
        const mods = (Array.isArray(chordObj.modifiers) && chordObj.modifiers.length > 0)
            ? chordObj.modifiers
            : this.activeModifiers;
        const inv = chordObj.inversion || 0;
        let notes = MusicTheory.buildChordNotes(baseMidi, type, mods, inv);
        if (!mods.includes('-12') && !mods.includes('-24')) {
            notes.push(baseMidi - 12);
        }
        if (this.voiceLeadingEnabled && prevNotes) {
            notes = MusicTheory.voiceLeadChord(notes, prevNotes);
        }
        return notes;
    }

    tickAt(step, now) {
        if (!this.isPlaying || this.muted) return;

        if (!this.tracks[0].muted && this.tracks[0].steps[step]) this.kick.triggerAttackRelease('C1', '8n', now);
        if (!this.tracks[1].muted && this.tracks[1].steps[step]) this.snare.triggerAttackRelease('16n', now);
        if (!this.tracks[2].muted && this.tracks[2].steps[step]) this.hat.triggerAttackRelease('32n', now);
        if (!this.tracks[3].muted && this.tracks[3].steps[step]) this.perc.triggerAttackRelease('G5', '32n', now);

        const chordStep = this.tracks[4]?.steps[step];
        if (!this.tracks[4]?.muted && !this.skipChordsInSync && chordStep && typeof chordStep === 'object' && this.currentProgression.length > 0) {
            const prevNotes = this.voiceLeadingEnabled ? [...this.activeChordNotes] : null;
            this.releaseChordNotes();
            const slotIdx = chordStep.slot % this.currentProgression.length;
            const chordObj = this.currentProgression[slotIdx];
            Tone.Draw.schedule(() => this.bus.emit('activeSlotTriggered', slotIdx), now);
            const notes = this.getChordMidiNotes(chordObj, prevNotes);
            this.activeChordNotes = notes;
            notes.forEach(midi => this.bus.emit('noteOn', { midi, velocity: chordStep.type === 2 ? 78 : 85, time: now }));
            if (chordStep.type === 2) {
                const staccatoMs = Math.max(80, ((60 / this.bpm) * 1000) / 4 * 0.65);
                this.staccatoTimer = setTimeout(() => this.releaseChordNotes(), staccatoMs);
            }
        }

        Tone.Draw.schedule(() => this.highlightPlayhead(step), now);
    }

    highlightPlayhead(activeStep) {
        if (!this.container) return;
        this.container.querySelectorAll('.drum-pad').forEach(pad => {
            pad.classList.toggle('playing', parseInt(pad.dataset.step, 10) === activeStep);
        });
    }
}
