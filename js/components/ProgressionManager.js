class ProgressionManager {
    constructor(bus) {
        this.bus = bus;
        this.currentKey = 'C';
        this.currentMode = 'ionian';

        this.isPlaying = false;
        this.currentStep = 0;
        this.loopInterval = null;
        this.activeLoopNotes = [];
        this.lastVoicedNotes = null;
        this.mappedChords = [];
        this.currentNumerals = [];
        this.slotModifiers = [];
        this.slotInversions = [];
        this.selectedSlotIndex = null;
        this.voiceLeadingEnabled = false;
        this.activeSection = 'A';
        this.sections = {
            A: { numerals: [], slotModifiers: [], slotInversions: [], name: 'Selecciona una progresión' },
            B: { numerals: ['i', 'bVI', 'bIII', 'bVII'], slotModifiers: [[], [], [], []], slotInversions: [0, 0, 0, 0], name: 'Sección B' }
        };
        this.drumDrivesChords = false;

        this.presets = {
            // --- ATMOSFÉRICOS / MODALES / PULSO NOCTURNO ---
            cathedralDrift:  { name: "Catedral Fría / Etérea (i, bVI, bIII, bVII)", numerals: ['i', 'bVI', 'bIII', 'bVII'] },
            warmRefuge:      { name: "Refugio Íntimo (i, iv, bVI, v)",             numerals: ['i', 'iv', 'bVI', 'v'] },
            nostalgicMemory: { name: "Memoria Nostálgica (i, bVII, bVI, iv)",      numerals: ['i', 'bVII', 'bVI', 'iv'] },
            tensionBreak:    { name: "Tensión y Quiebre (i, bII, bVI, V)",         numerals: ['i', 'bII', 'bVI', 'V'] },
            dorianPulse:     { name: "Pulso Dórico Nocturno (i, IV, bIII, bVII)",  numerals: ['i', 'IV', 'bIII', 'bVII'] },
            drivingReturn:   { name: "Impulso y Regreso (bVI, bVII, i, bIII)",     numerals: ['bVI', 'bVII', 'i', 'bIII'] },

            // --- POP / ROCK FUNDAMENTAL ---
            popClassic1: { name: "I, V, vi, IV (Pop Classic 1)", numerals: ['I', 'V', 'VI', 'IV'] },
            popClassic2: { name: "vi, IV, I, V (Pop Classic 2)", numerals: ['VI', 'IV', 'I', 'V'] },
            popBallad50s: { name: "I, vi, IV, V (50s Progression)", numerals: ['I', 'VI', 'IV', 'V'] },

            // --- ROCK / CINEMATIC ---
            rockBallad: { name: "Rock Ballad Turnaround", numerals: ['i', 'VI', 'III', 'VII'] },
            cinematicSuspense: { name: "Cinematic Suspense (i, bVI)", numerals: ['i', 'bVI'] },
            epicHeroic: { name: "Epic Heroic (I, bVII, IV)", numerals: ['I', 'bVII', 'IV'] },

            // --- JAZZ / R&B / SOUL ---
            jazzStandard: { name: "ii, V, I (Jazz Standard)", numerals: ['ii', 'V', 'I'] },
            jazzMinor: { name: "iiø, V7, i (Minor ii-V-I)", numerals: ['ii°', 'V', 'i'] },
            neoSoul: { name: "Neo-Soul Movement (iii, VI, ii, V)", numerals: ['iii', 'VI', 'ii', 'V'] },

            // --- MOVIMIENTOS AVANZADOS ---
            pachelbel: { name: "Pachelbel's Canon", numerals: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'] },
            andalusianCadence: { name: "Andalusian Cadence", numerals: ['i', 'bVII', 'bVI', 'V'] },
            tritoneSub: { name: "Jazz Tritone Sub (ii, bII7, I)", numerals: ['ii', 'bII', 'I'] }
        };

        // Mapa extendido para transposición dinámica basado en la tonalidad y modo
        this.chordScaleMaps = {
            major: {
                'C': { 'I': 'C Maj', 'bII': 'Db Maj', 'ii': 'D Min', 'iii': 'E Min', 'IV': 'F Maj', 'V': 'G Maj', 'vi': 'A Min', 'bVII': 'Bb Maj', 'vii°': 'B Dim' },
                'G': { 'I': 'G Maj', 'bII': 'Ab Maj', 'ii': 'A Min', 'iii': 'B Min', 'IV': 'C Maj', 'V': 'D Maj', 'vi': 'E Min', 'bVII': 'F Maj', 'vii°': 'F# Dim' },
                'D': { 'I': 'D Maj', 'bII': 'Eb Maj', 'ii': 'E Min', 'iii': 'F# Min', 'IV': 'G Maj', 'V': 'A Maj', 'vi': 'B Min', 'bVII': 'C Maj', 'vii°': 'C# Dim' },
                'A': { 'I': 'A Maj', 'bII': 'Bb Maj', 'ii': 'B Min', 'iii': 'C# Min', 'IV': 'D Maj', 'V': 'E Maj', 'vi': 'F# Min', 'bVII': 'G Maj', 'vii°': 'G# Dim' },
                'E': { 'I': 'E Maj', 'bII': 'F Maj', 'ii': 'F# Min', 'iii': 'G# Min', 'IV': 'A Maj', 'V': 'B Maj', 'vi': 'C# Min', 'bVII': 'D Maj', 'vii°': 'D# Dim' },
                'B': { 'I': 'B Maj', 'bII': 'C Maj', 'ii': 'C# Min', 'iii': 'D# Min', 'IV': 'E Maj', 'V': 'F# Maj', 'vi': 'G# Min', 'bVII': 'A Maj', 'vii°': 'A# Dim' },
                'F#/Gb': { 'I': 'F# Maj', 'bII': 'G Maj', 'ii': 'G# Min', 'iii': 'A# Min', 'IV': 'B Maj', 'V': 'C# Maj', 'vi': 'D# Min', 'bVII': 'E Maj', 'vii°': 'F Dim' },
                'Db': { 'I': 'Db Maj', 'bII': 'D Maj', 'ii': 'Eb Min', 'iii': 'F Min', 'IV': 'Gb Maj', 'V': 'Ab Maj', 'vi': 'Bb Min', 'bVII': 'B Maj', 'vii°': 'C Dim' },
                'Ab': { 'I': 'Ab Maj', 'bII': 'A Maj', 'ii': 'Bb Min', 'iii': 'C Min', 'IV': 'Db Maj', 'V': 'Eb Maj', 'vi': 'F Min', 'bVII': 'Gb Maj', 'vii°': 'G Dim' },
                'Eb': { 'I': 'Eb Maj', 'bII': 'E Maj', 'ii': 'F Min', 'iii': 'G Min', 'IV': 'Ab Maj', 'V': 'Bb Maj', 'vi': 'C Min', 'bVII': 'Db Maj', 'vii°': 'D Dim' },
                'Bb': { 'I': 'Bb Maj', 'bII': 'B Maj', 'ii': 'C Min', 'iii': 'D Min', 'IV': 'Eb Maj', 'V': 'F Maj', 'vi': 'G Min', 'bVII': 'Ab Maj', 'vii°': 'A Dim' },
                'F': { 'I': 'F Maj', 'bII': 'Gb Maj', 'ii': 'G Min', 'iii': 'A Min', 'IV': 'Bb Maj', 'V': 'C Maj', 'vi': 'D Min', 'bVII': 'Eb Maj', 'vii°': 'E Dim' }
            },
            minor: {
                'C': { 'i': 'C Min', 'ii°': 'D Dim', 'ii': 'D Dim', 'III': 'Eb Maj', 'iv': 'F Min', 'v': 'G Min', 'V': 'G Maj', 'VI': 'Ab Maj', 'bVI': 'Ab Maj', 'VII': 'Bb Maj' },
                'G': { 'i': 'G Min', 'ii°': 'A Dim', 'ii': 'A Dim', 'III': 'Bb Maj', 'iv': 'C Min', 'v': 'D Min', 'V': 'D Maj', 'VI': 'Eb Maj', 'bVI': 'Eb Maj', 'VII': 'F Maj' },
                'D': { 'i': 'D Min', 'ii°': 'E Dim', 'ii': 'E Dim', 'III': 'F Maj', 'iv': 'G Min', 'v': 'A Min', 'V': 'A Maj', 'VI': 'Bb Maj', 'bVI': 'Bb Maj', 'VII': 'C Maj' },
                'A': { 'i': 'A Min', 'ii°': 'B Dim', 'ii': 'B Dim', 'III': 'C Maj', 'iv': 'D Min', 'v': 'E Min', 'V': 'E Maj', 'VI': 'F Maj', 'bVI': 'F Maj', 'VII': 'G Maj' },
                'E': { 'i': 'E Min', 'ii°': 'F# Dim', 'ii': 'F# Dim', 'III': 'G Maj', 'iv': 'A Min', 'v': 'B Min', 'V': 'B Maj', 'VI': 'C Maj', 'bVI': 'C Maj', 'VII': 'D Maj' },
                'B': { 'i': 'B Min', 'ii°': 'C# Dim', 'ii': 'C# Dim', 'III': 'D Maj', 'iv': 'E Min', 'v': 'F# Min', 'V': 'F# Maj', 'VI': 'G Maj', 'bVI': 'G Maj', 'VII': 'A Maj' },
                'F#/Gb': { 'i': 'F# Min', 'ii°': 'G# Dim', 'ii': 'G# Dim', 'III': 'A Maj', 'iv': 'B Min', 'v': 'C# Min', 'V': 'C# Maj', 'VI': 'D Maj', 'bVI': 'D Maj', 'VII': 'E Maj' },
                'Db': { 'i': 'C# Min', 'ii°': 'D# Dim', 'ii': 'D# Dim', 'III': 'E Maj', 'iv': 'F# Min', 'v': 'G# Min', 'V': 'G# Maj', 'VI': 'A Maj', 'bVI': 'A Maj', 'VII': 'B Maj' },
                'Ab': { 'i': 'G# Min', 'ii°': 'A# Dim', 'ii': 'A# Dim', 'III': 'B Maj', 'iv': 'C# Min', 'v': 'D# Min', 'V': 'D# Maj', 'VI': 'E Maj', 'bVI': 'E Maj', 'VII': 'F# Maj' },
                'Eb': { 'i': 'Eb Min', 'ii°': 'F Dim', 'ii': 'F Dim', 'III': 'Gb Maj', 'iv': 'Ab Min', 'v': 'Bb Min', 'V': 'Bb Maj', 'VI': 'Cb Maj', 'bVI': 'Cb Maj', 'VII': 'Db Maj' },
                'Bb': { 'i': 'Bb Min', 'ii°': 'C Dim', 'ii': 'C Dim', 'III': 'Db Maj', 'iv': 'Eb Min', 'v': 'F Min', 'V': 'F Maj', 'VI': 'Gb Maj', 'bVI': 'Gb Maj', 'VII': 'Ab Maj' },
                'F': { 'i': 'F Min', 'ii°': 'G Dim', 'ii': 'G Dim', 'III': 'Ab Maj', 'iv': 'Bb Min', 'v': 'C Min', 'V': 'C Maj', 'VI': 'Db Maj', 'bVI': 'Db Maj', 'VII': 'Eb Maj' }
            }
        };

        this.currentPresetKey = 'popClassic2';
        this.initDOM();
    }

    initDOM() {
        // Preset clicks (delegado para responder correctamente a los botones de la lista de presets)
        document.body.addEventListener('click', (e) => {
            const presetBtn = e.target.closest('.preset-btn');
            if (presetBtn) {
                this.currentPresetKey = presetBtn.dataset.preset;
                this.loadProgression(this.currentPresetKey);
            }
        });

        // Escuchar si el acorde actual pertenece a la progresión cargada en las cajas superiores
        this.lastDetectedChord = null;
        this.lastDetectedData = null;
        this.isCaptureArmed = false;

        this.bus.on('chordDetected', (chordData) => {
            const chordName = typeof chordData === 'object' ? chordData.name : chordData;
            this.lastDetectedChord = chordName;
            this.lastDetectedData = typeof chordData === 'object' ? chordData : null;
            this.updateProgressionStatus(chordName);
            if (this.isCaptureArmed && chordName) {
                this.captureChord(chordName, this.lastDetectedData);
                this.setCaptureArmed(false);
            }
        });
        this.bus.on('chordCleared', () => {
            this.lastDetectedChord = null;
            this.lastDetectedData = null;
        });
        this.bus.on('panic', () => this.stopLoop());
        this.bus.on('activeSlotTriggered', (slotIdx) => this.highlightActiveStep(slotIdx));

        const btnCapture = document.getElementById('btn-capture-chord');
        if (btnCapture) {
            btnCapture.addEventListener('click', () => {
                if (this.lastDetectedChord) {
                    this.captureChord(this.lastDetectedChord, this.lastDetectedData);
                    this.setCaptureArmed(false);
                } else {
                    this.setCaptureArmed(!this.isCaptureArmed);
                }
            });
        }
        this.octaveOffset = 0;
        this.activeModifiers = [];
        this.bus.on('octaveChanged', (offset) => {
            this.octaveOffset = offset;
        });
        this.bus.on('modifiersUpdated', (mods) => {
            const arr = Array.isArray(mods) ? [...mods] : [];
            if (this.selectedSlotIndex !== null && this.selectedSlotIndex < this.currentNumerals.length) {
                this.slotModifiers[this.selectedSlotIndex] = arr;
                this.renderSlots();
                this.bus.emit('progressionUpdated', {
                    key: this.currentKey,
                    mode: this.currentMode,
                    mappedChords: this.mappedChords
                });
            } else {
                this.activeModifiers = arr;
            }
        });
        this.bus.on('drumsUpdated', (drumState) => {
            const chordTrack = drumState?.tracks?.find(t => t.id === 'chords');
            this.drumDrivesChords = !!(drumState?.syncWithMusic && chordTrack?.steps?.some(Boolean));
        });

        document.querySelectorAll('.section-btn').forEach(btn => {
            btn.addEventListener('click', () => this.switchSection(btn.dataset.section));
        });
        document.getElementById('btn-copy-a-to-b')?.addEventListener('click', () => this.copyAToB());
        document.getElementById('btn-voice-leading')?.addEventListener('click', (e) => {
            this.voiceLeadingEnabled = !this.voiceLeadingEnabled;
            e.currentTarget.classList.toggle('active', this.voiceLeadingEnabled);
            this.bus.emit('progressionUpdated', {
                key: this.currentKey,
                mode: this.currentMode,
                mappedChords: this.mappedChords
            });
        });
        document.getElementById('select-inversion')?.addEventListener('change', (e) => {
            const inv = parseInt(e.target.value, 10) || 0;
            if (this.selectedSlotIndex !== null && this.selectedSlotIndex < this.currentNumerals.length) {
                this.slotInversions[this.selectedSlotIndex] = inv;
                this.renderSlots();
                this.bus.emit('progressionUpdated', {
                    key: this.currentKey,
                    mode: this.currentMode,
                    mappedChords: this.mappedChords
                });
            }
        });

        // Controles de Loop
        const btnToggleLoop = document.getElementById('btn-toggle-loop');
        if (btnToggleLoop) {
            btnToggleLoop.addEventListener('click', () => {
                if (this.isPlaying) {
                    this.stopLoop();
                } else {
                    this.startLoop();
                }
            });
        }

        const btnClearProgression = document.getElementById('btn-clear-progression');
        if (btnClearProgression) {
            btnClearProgression.addEventListener('click', () => {
                this.stopLoop();
                this.currentNumerals = [];
                this.applyCurrentNumerals("Personalizada (Editada)");
            });
        }

        const loopBpmInput = document.getElementById('loop-bpm');
        if (loopBpmInput) {
            loopBpmInput.addEventListener('input', (e) => {
                const val = e.target.value;
                const bpmValEl = document.getElementById('bpm-val');
                if (bpmValEl) bpmValEl.textContent = val;
                
                // Si está reproduciendo, reiniciar el intervalo con el nuevo tiempo
                if (this.isPlaying) {
                    this.restartLoopInterval();
                }
            });
        }

        // Navegación de Pestañas (Tabs)
        const tabs = document.querySelectorAll('.tab-btn');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');

                const targetTab = tab.dataset.tab;
                document.querySelectorAll('.tab-content').forEach(content => {
                    if (content.id === targetTab) {
                        content.classList.remove('hidden');
                        content.classList.add('active');
                    } else {
                        content.classList.add('hidden');
                        content.classList.remove('active');
                    }
                });

                // Si se activa el Tonnetz, avisamos para que se redibuje si es necesario
                if (targetTab === 'tab-tonnetz') {
                    this.bus.emit('viewChanged', 'tonnetz');
                } else {
                    this.bus.emit('viewChanged', 'editor');
                }
                if (targetTab === 'tab-strudel') {
                    this.bus.emit('requestStrudelSync');
                }
            });
        });
    }

    startLoop() {
        if (this.loopInterval) return;
        this.currentStep = 0;
        this.lastVoicedNotes = null;
        this.isPlaying = true;
        this.updatePlayButtonUI();
        this.bus.emit('transportStarted', { source: 'progression' });

        const tick = () => {
            if (!this.isPlaying) return;
            if (!this.mappedChords || this.mappedChords.length === 0) {
                this.currentStep = 0;
                return;
            }
            if (isNaN(this.currentStep) || this.currentStep < 0 || this.currentStep >= this.mappedChords.length) {
                this.currentStep = 0;
            }
            this.playStep(this.currentStep);
            this.currentStep = (this.currentStep + 1) % this.mappedChords.length;
        };

        tick(); // Ejecutar primer paso inmediatamente
        const bpm = parseInt(document.getElementById('loop-bpm')?.value || '90');
        const intervalMs = (60 / bpm) * 2000; // 2 tiempos por acorde

        this.loopInterval = setInterval(tick, intervalMs);
    }

    stopLoop() {
        this.isPlaying = false;
        if (this.loopInterval) {
            clearInterval(this.loopInterval);
            this.loopInterval = null;
        }
        this.releaseCurrentChord();
        this.currentStep = 0;
        this.lastVoicedNotes = null;
        this.updatePlayButtonUI();
        this.highlightActiveStep(-1);
        this.bus.emit('transportStopped', { source: 'progression' });
    }

    restartLoopInterval() {
        if (this.loopInterval) {
            clearInterval(this.loopInterval);
            this.loopInterval = null;
        }

        const tick = () => {
            if (!this.isPlaying) return;
            if (!this.mappedChords || this.mappedChords.length === 0) {
                this.currentStep = 0;
                return;
            }
            if (isNaN(this.currentStep) || this.currentStep < 0 || this.currentStep >= this.mappedChords.length) {
                this.currentStep = 0;
            }
            this.playStep(this.currentStep);
            this.currentStep = (this.currentStep + 1) % this.mappedChords.length;
        };

        const bpm = parseInt(document.getElementById('loop-bpm')?.value || '90');
        const intervalMs = (60 / bpm) * 2000;

        this.loopInterval = setInterval(tick, intervalMs);
    }

    releaseCurrentChord() {
        if (this.activeLoopNotes && this.activeLoopNotes.length > 0) {
            this.activeLoopNotes.forEach(midi => {
                this.bus.emit('noteOff', { midi: midi });
            });
            this.activeLoopNotes = [];
        }
    }

    playStep(stepIndex) {
        this.releaseCurrentChord();

        if (!this.mappedChords || this.mappedChords.length === 0) return;
        
        // Validar e inicializar el índice del paso si por cambios dinámicos quedó en NaN o fuera de rango
        if (isNaN(stepIndex) || stepIndex < 0 || stepIndex >= this.mappedChords.length) {
            stepIndex = 0;
            this.currentStep = 0;
        }

        const stepChord = this.mappedChords[stepIndex];
        if (!stepChord || stepChord.chord === '???') return;

        const prevNotes = this.voiceLeadingEnabled ? this.lastVoicedNotes : null;
        const notes = this.getChordMidiNotes(stepChord.chord, stepIndex, prevNotes);
        this.lastVoicedNotes = notes;

        this.activeLoopNotes = notes;
        this.activeLoopNotes.forEach(midi => {
            this.bus.emit('noteOn', { midi: midi, velocity: 85 });
        });

        this.highlightActiveStep(stepIndex);
    }

    highlightActiveStep(stepIndex) {
        const boxes = document.getElementById('progression-slots').querySelectorAll('.prog-box');
        boxes.forEach((box, i) => {
            if (i === stepIndex) {
                box.style.borderColor = '#ffd700'; // Iluminar dorado el acorde activo del loop
                box.style.backgroundColor = 'rgba(255, 215, 0, 0.25)';
            } else {
                box.style.borderColor = '#2b303a';
                box.style.backgroundColor = 'transparent';
            }
        });
    }

    updatePlayButtonUI() {
        const btn = document.getElementById('btn-toggle-loop');
        if (btn) {
            btn.innerHTML = this.isPlaying ? '⏹️ DETENER LOOP' : '▶️ REPRODUCIR LOOP';
            btn.style.background = this.isPlaying ? '#cc3333' : '#1a1d24';
            btn.style.borderColor = this.isPlaying ? '#dd4444' : '#2b303a';
        }
    }

    getChordMidiNotes(chordName, slotIndex = null, prevNotes = null) {
        // Ej: "C Min", "G Maj", "D Dim", "Am", "F"
        const parts = chordName.split(' ');
        let root = parts[0];
        let type = 'maj';
        if (parts.length > 1) {
            if (parts[1].toLowerCase().includes('min')) type = 'min';
            else if (parts[1].toLowerCase().includes('dim')) type = 'dim';
        } else {
            if (root.endsWith('m')) {
                root = root.slice(0, -1);
                type = 'min';
            } else if (root.endsWith('dim')) {
                root = root.slice(0, -3);
                type = 'dim';
            }
        }

        if (root.includes('/')) {
            root = root.split('/')[0];
        }

        const noteMap = {
            'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11
        };

        const rootPitch = noteMap[root] !== undefined ? noteMap[root] : 0;
        const baseMidi = 60 + rootPitch + ((this.octaveOffset || 0) * 12);

        const mods = (slotIndex !== null && Array.isArray(this.slotModifiers[slotIndex]) && this.slotModifiers[slotIndex].length > 0)
            ? this.slotModifiers[slotIndex]
            : this.activeModifiers;
        const inv = slotIndex !== null ? (this.slotInversions[slotIndex] || 0) : 0;

        let notes = MusicTheory.buildChordNotes(baseMidi, type, mods, inv);
        if (!mods.includes('-12') && !mods.includes('-24')) {
            notes.push(baseMidi - 12);
        }
        if (this.voiceLeadingEnabled && prevNotes) {
            notes = MusicTheory.voiceLeadChord(notes, prevNotes);
        }

        return notes;
    }

    saveCurrentSectionState() {
        this.sections[this.activeSection] = {
            numerals: [...this.currentNumerals],
            slotModifiers: this.slotModifiers.map(m => [...(m || [])]),
            slotInversions: [...this.slotInversions],
            name: document.getElementById('prog-name')?.textContent || `Sección ${this.activeSection}`
        };
    }

    switchSection(sectionId) {
        if (sectionId !== 'A' && sectionId !== 'B') return;
        if (sectionId === this.activeSection) return;
        this.saveCurrentSectionState();
        this.activeSection = sectionId;
        const target = this.sections[sectionId];
        this.currentNumerals = [...(target.numerals || [])];
        this.slotModifiers = (target.slotModifiers || []).map(m => [...(m || [])]);
        this.slotInversions = [...(target.slotInversions || [])];
        this.selectSlotForEdit(null);
        document.querySelectorAll('.section-btn').forEach(b => b.classList.toggle('active', b.dataset.section === sectionId));
        this.bus.emit('sectionChanged', { section: sectionId, copyFromA: false });
        this.applyCurrentNumerals(target.name || `Sección ${sectionId}`);
    }

    copyAToB() {
        this.saveCurrentSectionState();
        const src = this.sections.A;
        this.sections.B = {
            numerals: [...(src.numerals || [])],
            slotModifiers: (src.slotModifiers || []).map(m => [...(m || [])]),
            slotInversions: [...(src.slotInversions || [])],
            name: `${src.name || 'Semilla'} (Var B)`
        };
        if (this.activeSection !== 'B') {
            this.activeSection = 'B';
            document.querySelectorAll('.section-btn').forEach(b => b.classList.toggle('active', b.dataset.section === 'B'));
        }
        const target = this.sections.B;
        this.currentNumerals = [...target.numerals];
        this.slotModifiers = target.slotModifiers.map(m => [...m]);
        this.slotInversions = [...target.slotInversions];
        this.selectSlotForEdit(null);
        this.bus.emit('sectionChanged', { section: 'B', copyFromA: true });
        this.applyCurrentNumerals(target.name);
    }

    selectSlotForEdit(slotIndex) {
        if (slotIndex === null || this.selectedSlotIndex === slotIndex || slotIndex >= this.currentNumerals.length) {
            this.selectedSlotIndex = null;
            const label = document.getElementById('slot-edit-target');
            if (label) label.textContent = 'Global';
            const invSel = document.getElementById('select-inversion');
            if (invSel) invSel.value = '0';
            this.bus.emit('syncModifierUI', this.activeModifiers);
        } else {
            this.selectedSlotIndex = slotIndex;
            const chordLabel = this.mappedChords[slotIndex]?.roman || `#${slotIndex + 1}`;
            const label = document.getElementById('slot-edit-target');
            if (label) label.textContent = `Slot ${slotIndex + 1} (${chordLabel})`;
            const invSel = document.getElementById('select-inversion');
            if (invSel) invSel.value = String(this.slotInversions[slotIndex] || 0);
            this.bus.emit('syncModifierUI', this.slotModifiers[slotIndex] || []);
        }
        this.renderSlots();
    }

    refresh(newKey, newMode) {
        this.currentKey = newKey;
        this.currentMode = newMode;

        const progNameEl = document.getElementById('prog-name');
        if (this.currentNumerals && this.currentNumerals.length > 0) {
            this.applyCurrentNumerals(progNameEl?.textContent || `Sección ${this.activeSection}`);
        } else {
            this.loadProgression(this.currentPresetKey);
        }
    }

    updateProgressionStatus(chordData) {
        const chordName = typeof chordData === 'object' ? chordData.name : chordData;
        const boxes = document.getElementById('progression-slots').querySelectorAll('.prog-box');

        boxes.forEach(box => {
            const chordSpan = box.querySelector('.chord');
            if (chordSpan && chordSpan.textContent === chordName) {
                box.style.borderColor = '#4fa8ff'; // Iluminar azul
                box.style.backgroundColor = 'rgba(79, 168, 255, 0.2)';
            } else {
                // No alterar el color de fondo/borde del acorde activo si está en reproducción y es el paso activo
                const isHighlight = box.style.borderColor === 'rgb(255, 215, 0)' || box.style.borderColor === '#ffd700';
                if (!isHighlight) {
                    box.style.borderColor = '#2b303a'; // Apagar los demás
                    box.style.backgroundColor = 'transparent';
                }
            }
        });
    }

    setCaptureArmed(armed) {
        this.isCaptureArmed = armed;
        const btn = document.getElementById('btn-capture-chord');
        if (btn) {
            btn.classList.toggle('armed', armed);
            btn.textContent = armed ? '⏺ Esperando acorde...' : '⏺ Capturar acorde';
        }
    }

    captureChord(chordName, chordData = null) {
        if (!chordName) return;
        const degrees = this.getAvailableDegrees();
        const matchedRoman = degrees.find(deg => this.getChordNameForDegree(deg) === chordName);
        const token = matchedRoman || chordName;

        if (this.currentNumerals.length >= 8) {
            this.currentNumerals.shift();
            this.slotModifiers.shift();
            this.slotInversions.shift();
        }
        this.currentNumerals.push(token);
        this.slotModifiers.push(Array.isArray(chordData?.extensions) ? [...chordData.extensions] : []);
        this.slotInversions.push(chordData?.isInverted ? 1 : 0);
        this.applyCurrentNumerals('Personalizada (Capturada)');
    }

    loadProgression(presetKey) {
        const preset = this.presets[presetKey];
        if (!preset) return;
        this.currentPresetKey = presetKey;
        this.currentNumerals = [...preset.numerals];
        this.applyCurrentNumerals(preset.name);
    }

    getAvailableDegrees() {
        const modeDef = MusicTheory.MODES[this.currentMode] || MusicTheory.MODES.ionian;
        return [...modeDef.numerals];
    }

    getChromaticDegreeGroups() {
        return [
            { num: '1',       maj: 'I',    min: 'i',    dim: 'i°' },
            { num: '2b / 1#', maj: 'bII',  min: 'bii',  dim: 'bii°' },
            { num: '2',       maj: 'II',   min: 'ii',   dim: 'ii°' },
            { num: '3b / 2#', maj: 'bIII', min: 'biii', dim: 'biii°' },
            { num: '3',       maj: 'III',  min: 'iii',  dim: 'iii°' },
            { num: '4',       maj: 'IV',   min: 'iv',   dim: 'iv°' },
            { num: '5b / 4#', maj: 'bV',   min: '#iv',  dim: '#iv°' },
            { num: '5',       maj: 'V',    min: 'v',    dim: 'v°' },
            { num: '6b / 5#', maj: 'bVI',  min: 'bvi',  dim: 'bvi°' },
            { num: '6',       maj: 'VI',   min: 'vi',   dim: 'vi°' },
            { num: '7b / 6#', maj: 'bVII', min: 'bvii', dim: 'bvii°' },
            { num: '7',       maj: 'VII',  min: 'vii',  dim: 'vii°' }
        ];
    }

    getChordNameForDegree(roman) {
        if (typeof roman === 'string' && (roman.includes(' Maj') || roman.includes(' Min') || roman.includes(' Dim') || roman.includes(' Aug'))) {
            return roman;
        }
        return MusicTheory.getModalChord(this.currentKey, this.currentMode, roman);
    }

    applyCurrentNumerals(title = "Personalizada (Editada)") {
        this.currentNumerals.forEach((_, idx) => {
            if (!Array.isArray(this.slotModifiers[idx])) this.slotModifiers[idx] = [];
            if (typeof this.slotInversions[idx] !== 'number') this.slotInversions[idx] = 0;
        });
        this.slotModifiers.length = this.currentNumerals.length;
        this.slotInversions.length = this.currentNumerals.length;
        this.saveCurrentSectionState();

        const mappedChords = this.currentNumerals.map((roman, idx) => {
            return {
                roman: roman,
                chord: this.getChordNameForDegree(roman),
                modifiers: [...(this.slotModifiers[idx] || [])],
                inversion: this.slotInversions[idx] || 0
            };
        });

        this.mappedChords = mappedChords;

        document.getElementById('prog-name').textContent = title;
        document.getElementById('prog-roman').textContent = mappedChords.map(c => c.roman).join(' - ');
        document.getElementById('prog-chords').textContent = mappedChords.map(c => c.chord).join(' - ');

        this.renderSlots();

        // Si el loop está activo, reiniciar o refrescar notas del paso actual
        if (this.isPlaying) {
            this.playStep(this.currentStep);
        }

        // Notificar que la progresión ha sido actualizada/cargada
        this.bus.emit('progressionUpdated', {
            key: this.currentKey,
            mode: this.currentMode,
            mappedChords: mappedChords
        });
    }

    renderSlots() {
        const slotsContainer = document.getElementById('progression-slots');
        slotsContainer.innerHTML = '';

        for (let i = 0; i < 8; i++) {
            const box = document.createElement('div');
            box.className = 'prog-box';
            box.dataset.index = i;
            
            let isFilled = i < this.mappedChords.length;
            let isActiveEmpty = i === this.mappedChords.length;

            if (isFilled) {
                const mods = this.slotModifiers[i] || [];
                const inv = this.slotInversions[i] || 0;
                const badgeText = [mods.join(','), inv > 0 ? `${inv}ª` : ''].filter(Boolean).join('·');
                box.classList.toggle('slot-selected', this.selectedSlotIndex === i);
                box.innerHTML = `<span class="roman">${this.mappedChords[i].roman}</span><span class="chord">${this.mappedChords[i].chord}</span>${badgeText ? `<span class="slot-mod-badge">${badgeText}</span>` : ''}`;
            } else if (isActiveEmpty) {
                box.classList.add('empty');
                box.innerHTML = `<span class="roman">+</span><span class="chord">Añadir</span>`;
            } else {
                box.classList.add('empty');
                slotsContainer.appendChild(box);
                continue;
            }

            // Crear selector invisible que capta el click en el box
            const select = document.createElement('select');
            select.className = 'prog-select';
            select.dataset.index = i;

            // Opción por defecto (placeholder)
            const defaultOpt = document.createElement('option');
            defaultOpt.value = '';
            defaultOpt.textContent = isFilled ? `${this.mappedChords[i].roman} (${this.mappedChords[i].chord})` : '➕ Seleccionar Grado...';
            defaultOpt.selected = true;
            defaultOpt.disabled = true;
            select.appendChild(defaultOpt);

            // 1. Grados diatónicos del modo activo
            const diatonicGroup = document.createElement('optgroup');
            diatonicGroup.label = `Modo actual (${this.currentKey} ${this.currentMode})`;
            this.getAvailableDegrees().forEach(deg => {
                const opt = document.createElement('option');
                opt.value = deg;
                opt.textContent = `${deg} · ${this.getChordNameForDegree(deg)}`;
                diatonicGroup.appendChild(opt);
            });
            select.appendChild(diatonicGroup);

            // 2. Los 12 grados cromáticos desde 1 (con sus contrapartes b / # y cualidad Maj/Min/Dim)
            const chromaticGroup = document.createElement('optgroup');
            chromaticGroup.label = '12 Grados desde la tónica (1–12)';
            this.getChromaticDegreeGroups().forEach((grp, idx) => {
                [grp.maj, grp.min, grp.dim].forEach(deg => {
                    const opt = document.createElement('option');
                    opt.value = deg;
                    opt.textContent = `${idx + 1}. [${grp.num}] ${deg} · ${this.getChordNameForDegree(deg)}`;
                    chromaticGroup.appendChild(opt);
                });
            });
            select.appendChild(chromaticGroup);

            // Opción de borrado si el slot está lleno
            if (isFilled) {
                const deleteOpt = document.createElement('option');
                deleteOpt.value = 'DELETE';
                deleteOpt.textContent = '❌ (Vaciar slot)';
                select.appendChild(deleteOpt);
            }

            // Escuchar cambios para aplicar la edición
            select.addEventListener('change', (e) => {
                const val = e.target.value;
                if (!val) return;
                
                const idx = parseInt(e.target.dataset.index);
                if (val === 'DELETE') {
                    this.currentNumerals.splice(idx, 1);
                } else {
                    this.currentNumerals[idx] = val;
                }
                
                this.applyCurrentNumerals("Personalizada (Editada)");
            });

            box.appendChild(select);
            if (isFilled) {
                const editBtn = document.createElement('button');
                editBtn.type = 'button';
                editBtn.className = `slot-edit-btn ${this.selectedSlotIndex === i ? 'active' : ''}`;
                editBtn.title = 'Editar tensiones e inversión solo para este acorde';
                editBtn.textContent = '✎';
                editBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.selectSlotForEdit(i);
                });
                box.appendChild(editBtn);
            }
            slotsContainer.appendChild(box);
        }
    }
}
