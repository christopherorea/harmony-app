document.addEventListener('DOMContentLoaded', () => {
    //console.log("Iniciando Harmony Tool...");

    // 1. Motores Core
    const midiManager = new MidiManager(appBus);
    const soundEngine = new SoundEngine(appBus); 
    const musicTheory = new MusicTheory(appBus); // ¡Agregamos el cerebro aquí!
    const strudelCoder = new StrudelLiveCoder(appBus);
    const drumMachine = new DrumMachine(appBus);

    // 2. Instanciación de la Interfaz
    const circle = new CircleOfFifths(appBus, 'circle-container');
    const modifierEditor = new ModifierEditor(appBus);
    const progressionManager = new ProgressionManager(appBus);
    const interactiveTonnetz = new InteractiveTonnetz(appBus);
    const keyboard = new Keyboard(appBus, 'keyboard');
    const sessionExporter = new SessionExporter(appBus, progressionManager, soundEngine, drumMachine);
    strudelCoder.setEnvironmentSources({ progressionManager, soundEngine, drumMachine });

    const STORAGE_KEY = 'harmony_tool_state_v1';
    const MAX_UNDO = 10;
    const undoStack = [];
    let currentSnapshotStr = null;
    let isRestoringState = true;
    let saveTimer = null;

    // Estado global de la aplicación (Director de Estado)
    const appState = {
        currentKey: 'C',
        currentMode: 'ionian',
        currentProgression: 'popClassic2',
        activeView: 'editor'
    };

    function captureSnapshotObj() {
        progressionManager.saveCurrentSectionState();
        return {
            key: appState.currentKey,
            mode: appState.currentMode,
            bpm: parseInt(document.getElementById('loop-bpm')?.value || '90', 10),
            presetKey: progressionManager.currentPresetKey,
            progName: document.getElementById('prog-name')?.textContent || '',
            numerals: [...(progressionManager.currentNumerals || [])],
            activeSection: progressionManager.activeSection,
            voiceLeadingEnabled: !!progressionManager.voiceLeadingEnabled,
            sections: progressionManager.sections,
            octaveOffset: keyboard.octaveOffset || 0,
            kbdMode: document.getElementById('select-kbd-mode')?.value || 'scale',
            modifiers: Array.from(modifierEditor.activeModifiers || []),
            multiSelect: !!modifierEditor.isMultiSelect,
            synth: soundEngine.getState(),
            drums: drumMachine.getState()
        };
    }

    function updateUndoButton() {
        const btnUndo = document.getElementById('btn-undo');
        if (!btnUndo) return;
        btnUndo.disabled = undoStack.length === 0;
        btnUndo.textContent = undoStack.length > 0 ? `↶ Deshacer (${undoStack.length})` : '↶ Deshacer';
    }

    function savePersistentState() {
        if (isRestoringState || typeof storage === 'undefined') return;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            const state = captureSnapshotObj();
            const serialized = JSON.stringify(state);
            if (currentSnapshotStr && serialized !== currentSnapshotStr) {
                undoStack.push(currentSnapshotStr);
                if (undoStack.length > MAX_UNDO) undoStack.shift();
                updateUndoButton();
            }
            currentSnapshotStr = serialized;
            storage.set(STORAGE_KEY, serialized);
        }, 120);
    }

    // Función global para actualizar el contexto armónico entre todos los módulos
    function updateContext(newKey, newMode) {
        appState.currentKey = newKey;
        appState.currentMode = newMode;

        const selectMode = document.getElementById('select-mode');
        if (selectMode) selectMode.value = newMode;
        const selectKey = document.getElementById('select-key');
        if (selectKey) selectKey.value = newKey;
        appBus.emit('contextUpdated', { key: newKey, mode: newMode });

        const minorModes = ['dorian', 'phrygian', 'aeolian', 'locrian'];
        const circleMode = minorModes.includes(newMode) ? 'aeolian' : 'ionian';
        
        // 1. Propagar al Círculo de Quintas
        const targetArray = circleMode === 'aeolian' ? circle.nodes.min : circle.nodes.maj;
        if (targetArray) {
            const rootIndex = targetArray.findIndex(n => {
                // Limpiamos la nota del array (ej. 'Am' -> 'A') para comparar con newKey
                const cleanNode = n.replace('m', '').replace('dim', '');
                return cleanNode.startsWith(newKey) || cleanNode.split('/').some(v => v.startsWith(newKey));
            });

            if (rootIndex !== -1) {
                circle.highlightKeyGroup(rootIndex, circleMode);
            }
        }

        // 2. Propagar y transponer el ProgressionManager modalmente
        progressionManager.refresh(newKey, newMode);
    }

    const selectMode = document.getElementById('select-mode');
    if (selectMode) {
        selectMode.addEventListener('change', (e) => {
            updateContext(appState.currentKey, e.target.value);
        });
    }
    const selectKey = document.getElementById('select-key');
    if (selectKey) {
        selectKey.addEventListener('change', (e) => {
            updateContext(e.target.value, appState.currentMode);
        });
    }

    // Registrar el clic en un nodo del Círculo para cambiar el contexto global
    appBus.on('keyChanged', (data) => {
        const mode = data.type === 'min' ? 'aeolian' : 'ionian';
        const cleanNote = data.note.split('/')[0]; // Limpiar notas dobles como F#/Gb -> F#
        updateContext(cleanNote, mode);
    });

    // Escuchar cambios de la progresión para sincronizar el Círculo de Quintas
    appBus.on('progressionUpdated', (data) => {
        if (!circle.isInteracting) {
            circle.highlightProgressionChords(data.mappedChords);
        }
        drumMachine.voiceLeadingEnabled = !!progressionManager.voiceLeadingEnabled;
        savePersistentState();
    });

    appBus.on('synthTypeChanged', () => savePersistentState());
    appBus.on('synthParamsChanged', () => savePersistentState());
    appBus.on('octaveChanged', () => savePersistentState());
    appBus.on('modifiersUpdated', () => savePersistentState());
    appBus.on('drumsUpdated', () => savePersistentState());
    document.getElementById('loop-bpm')?.addEventListener('input', savePersistentState);
    document.getElementById('select-kbd-mode')?.addEventListener('change', savePersistentState);

    function restorePersistentState() {
        let saved = null;
        try {
            const raw = typeof storage !== 'undefined' ? storage.get(STORAGE_KEY) : null;
            if (raw) saved = JSON.parse(raw);
        } catch (e) { saved = null; }

        if (!saved) {
            isRestoringState = false;
            progressionManager.loadProgression('popClassic2');
            return;
        }

        if (saved.bpm) {
            const bpmInput = document.getElementById('loop-bpm');
            const bpmVal = document.getElementById('bpm-val');
            if (bpmInput) bpmInput.value = saved.bpm;
            if (bpmVal) bpmVal.textContent = saved.bpm;
        }

        if (saved.kbdMode) {
            const selectKbd = document.getElementById('select-kbd-mode');
            if (selectKbd) {
                selectKbd.value = saved.kbdMode;
                keyboard.layoutMode = saved.kbdMode;
            }
        }

        if (typeof saved.octaveOffset === 'number' && saved.octaveOffset !== 0) {
            keyboard.octaveOffset = Math.max(-2, Math.min(2, saved.octaveOffset));
            keyboard.startMidi = keyboard.baseStartMidi + (keyboard.octaveOffset * 12);
            keyboard.render();
            keyboard.updateOctaveLabel();
            progressionManager.octaveOffset = keyboard.octaveOffset;
            drumMachine.octaveOffset = keyboard.octaveOffset;
            circle.octaveOffset = keyboard.octaveOffset;
            interactiveTonnetz.octaveOffset = keyboard.octaveOffset;
            interactiveTonnetz.startMidi = 60 + (keyboard.octaveOffset * 12);
            interactiveTonnetz.drawBasicGrid();
        }

        if (saved.synth) {
            if (saved.synth.type) appBus.emit('synthTypeChanged', saved.synth.type);
            const { type, ...params } = saved.synth;
            appBus.emit('synthParamsChanged', params);
        }

        if (saved.drums) {
            drumMachine.setState(saved.drums);
        }

        if (saved.multiSelect) {
            modifierEditor.isMultiSelect = true;
            modifierEditor.btnMultiSelect?.classList.add('active');
        }

        if (Array.isArray(saved.modifiers) && saved.modifiers.length > 0) {
            modifierEditor.activeModifiers = new Set(saved.modifiers);
            document.querySelectorAll('#extension-matrix .btn.ext').forEach(btn => {
                btn.classList.toggle('active', modifierEditor.activeModifiers.has(btn.dataset.value));
            });
            appBus.emit('modifiersUpdated', saved.modifiers);
        }

        if (saved.presetKey) {
            progressionManager.currentPresetKey = saved.presetKey;
        }
        if (saved.sections) {
            progressionManager.sections = saved.sections;
            progressionManager.activeSection = saved.activeSection || 'A';
            document.querySelectorAll('.section-btn').forEach(b => b.classList.toggle('active', b.dataset.section === progressionManager.activeSection));
            const activeSec = progressionManager.sections[progressionManager.activeSection];
            if (activeSec) {
                progressionManager.slotModifiers = (activeSec.slotModifiers || []).map(m => [...(m || [])]);
                progressionManager.slotInversions = [...(activeSec.slotInversions || [])];
            }
        }
        if (typeof saved.voiceLeadingEnabled === 'boolean') {
            progressionManager.voiceLeadingEnabled = saved.voiceLeadingEnabled;
            drumMachine.voiceLeadingEnabled = saved.voiceLeadingEnabled;
            document.getElementById('btn-voice-leading')?.classList.toggle('active', saved.voiceLeadingEnabled);
        }

        const key = saved.key || 'C';
        const mode = saved.mode || 'ionian';
        updateContext(key, mode);

        if (Array.isArray(saved.numerals) && saved.numerals.length > 0) {
            progressionManager.currentNumerals = [...saved.numerals];
            progressionManager.applyCurrentNumerals(saved.progName || 'Personalizada (Editada)');
        }

        isRestoringState = false;
        currentSnapshotStr = JSON.stringify(captureSnapshotObj());
        updateUndoButton();
    }

    function applyStateSnapshot(snap) {
        if (!snap) return;
        isRestoringState = true;

        if (snap.bpm) {
            const bpmInput = document.getElementById('loop-bpm');
            const bpmVal = document.getElementById('bpm-val');
            if (bpmInput) bpmInput.value = snap.bpm;
            if (bpmVal) bpmVal.textContent = snap.bpm;
            if (progressionManager.isPlaying) progressionManager.restartLoopInterval();
        }
        if (snap.kbdMode) {
            const selectKbd = document.getElementById('select-kbd-mode');
            if (selectKbd) {
                selectKbd.value = snap.kbdMode;
                keyboard.layoutMode = snap.kbdMode;
            }
        }
        if (typeof snap.octaveOffset === 'number') {
            keyboard.octaveOffset = Math.max(-2, Math.min(2, snap.octaveOffset));
            keyboard.startMidi = keyboard.baseStartMidi + (keyboard.octaveOffset * 12);
            keyboard.render();
            keyboard.updateOctaveLabel();
            progressionManager.octaveOffset = keyboard.octaveOffset;
            drumMachine.octaveOffset = keyboard.octaveOffset;
            circle.octaveOffset = keyboard.octaveOffset;
            interactiveTonnetz.octaveOffset = keyboard.octaveOffset;
            interactiveTonnetz.startMidi = 60 + (keyboard.octaveOffset * 12);
            interactiveTonnetz.drawBasicGrid();
        }
        if (snap.synth) {
            if (snap.synth.type) appBus.emit('synthTypeChanged', snap.synth.type);
            const { type, ...params } = snap.synth;
            appBus.emit('synthParamsChanged', params);
        }
        if (snap.drums) {
            drumMachine.setState(snap.drums);
        }
        modifierEditor.isMultiSelect = !!snap.multiSelect;
        modifierEditor.btnMultiSelect?.classList.toggle('active', !!snap.multiSelect);
        modifierEditor.setModifiersSilently(snap.modifiers || []);
        appBus.emit('modifiersUpdated', snap.modifiers || []);

        if (snap.sections) {
            progressionManager.sections = snap.sections;
            progressionManager.activeSection = snap.activeSection || 'A';
            document.querySelectorAll('.section-btn').forEach(b => b.classList.toggle('active', b.dataset.section === progressionManager.activeSection));
            const activeSec = progressionManager.sections[progressionManager.activeSection];
            if (activeSec) {
                progressionManager.slotModifiers = (activeSec.slotModifiers || []).map(m => [...(m || [])]);
                progressionManager.slotInversions = [...(activeSec.slotInversions || [])];
            }
        }
        progressionManager.voiceLeadingEnabled = !!snap.voiceLeadingEnabled;
        drumMachine.voiceLeadingEnabled = !!snap.voiceLeadingEnabled;
        document.getElementById('btn-voice-leading')?.classList.toggle('active', !!snap.voiceLeadingEnabled);

        if (Array.isArray(snap.numerals)) {
            progressionManager.currentNumerals = [...snap.numerals];
        }
        updateContext(snap.key || 'C', snap.mode || 'ionian');
        if (Array.isArray(snap.numerals) && snap.numerals.length > 0) {
            progressionManager.applyCurrentNumerals(snap.progName || 'Personalizada (Editada)');
        }

        const serialized = JSON.stringify(captureSnapshotObj());
        currentSnapshotStr = serialized;
        if (typeof storage !== 'undefined') storage.set(STORAGE_KEY, serialized);
        isRestoringState = false;
    }

    function undoLastChange() {
        if (undoStack.length === 0) return;
        const prevRaw = undoStack.pop();
        updateUndoButton();
        try {
            applyStateSnapshot(JSON.parse(prevRaw));
        } catch (e) {
            console.error('Error al deshacer:', e);
        }
    }

    document.getElementById('btn-undo')?.addEventListener('click', undoLastChange);
    window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
            const tag = e.target?.tagName;
            if (tag === 'TEXTAREA' || tag === 'INPUT') return;
            e.preventDefault();
            undoLastChange();
        }
    });

    restorePersistentState();

    // Mini-Timer de Rutina 35 min (Prep 2m -> Semilla 8m -> Suelo 10m -> Sec B 10m -> Cierre 5m)
    const timerBtn = document.getElementById('btn-session-timer');
    if (timerBtn) {
        let remainingSec = 35 * 60;
        let timerInterval = null;
        const getPhaseLabel = (sec) => {
            const elapsedMin = (35 * 60 - sec) / 60;
            if (elapsedMin < 2) return 'Prep';
            if (elapsedMin < 10) return 'Semilla';
            if (elapsedMin < 20) return 'Suelo';
            if (elapsedMin < 30) return 'Sec. B';
            return 'Cierre';
        };
        const renderTimer = () => {
            const m = String(Math.floor(remainingSec / 60)).padStart(2, '0');
            const s = String(remainingSec % 60).padStart(2, '0');
            timerBtn.textContent = `⏱️ ${m}:${s} · ${getPhaseLabel(remainingSec)}`;
            timerBtn.classList.toggle('running', !!timerInterval);
        };
        timerBtn.addEventListener('click', () => {
            if (timerInterval) {
                clearInterval(timerInterval);
                timerInterval = null;
            } else {
                timerInterval = setInterval(() => {
                    if (remainingSec > 0) {
                        remainingSec--;
                        renderTimer();
                    } else {
                        clearInterval(timerInterval);
                        timerInterval = null;
                        timerBtn.textContent = '⏱️ 00:00 · ¡Cierre!';
                        timerBtn.classList.remove('running');
                    }
                }, 1000);
            }
            renderTimer();
        });
        timerBtn.addEventListener('dblclick', () => {
            clearInterval(timerInterval);
            timerInterval = null;
            remainingSec = 35 * 60;
            renderTimer();
        });
        renderTimer();
    }

    // Escuchar cambios de vista en el Tonnetz (en el nuevo layout el Círculo tiene su propia pestaña)
    appBus.on('viewChanged', (view) => {
        appState.activeView = view;
    });

    appBus.on('midiStatus', (status) => {
        const badge = document.getElementById('midi-status-badge');
        if (!badge) return;
        badge.textContent = status.connected ? `● MIDI: ${status.name}` : `○ ${status.name}`;
        badge.classList.toggle('connected', !!status.connected);
    });

    // Presets rápidos de sonido para bocetar sin perder tiempo
    const quickSoundPresets = {
        catedral: { type: 'triangle', attack: 0.35, decay: 0.4, sustain: 0.65, release: 2.4, filterCutoff: 1600, filterQ: 1.2, reverb: 0.65, delay: 0.22 },
        pluck:    { type: 'sine',     attack: 0.01, decay: 0.22, sustain: 0.05, release: 0.55, filterCutoff: 2800, filterQ: 2.0, reverb: 0.25, delay: 0.35 },
        sub:      { type: 'triangle', attack: 0.01, decay: 0.18, sustain: 0.5,  release: 0.35, filterCutoff: 650,  filterQ: 1.5, reverb: 0.0,  delay: 0.0 },
        polvo:    { type: 'pink',     attack: 0.45, decay: 0.5,  sustain: 0.4,  release: 2.2,  filterCutoff: 1100, filterQ: 2.5, reverb: 0.55, delay: 0.30 }
    };

    document.querySelectorAll('.sound-preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const preset = quickSoundPresets[btn.dataset.sound];
            if (!preset) return;
            document.querySelectorAll('.sound-preset-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const { type, ...params } = preset;
            appBus.emit('synthTypeChanged', type);
            appBus.emit('synthParamsChanged', params);
        });
    });

    // Puente de Sincronización Armónica y Propagación de Estado
    appBus.on('chordDetected', (chordData) => {
        const readout = document.getElementById('live-chord-readout');
        if (readout && chordData?.name) readout.textContent = chordData.name;
        circle.highlightKeyGroup(chordData.rootIndex, chordData.mode);
        progressionManager.updateProgressionStatus(chordData);
    });

    appBus.on('chordCleared', () => {
        const readout = document.getElementById('live-chord-readout');
        if (readout) readout.textContent = '—';
    });

    appBus.on('panic', () => {
        const readout = document.getElementById('live-chord-readout');
        if (readout) readout.textContent = '—';
    });

    appBus.on('sessionLoaded', (data) => {
        if (data.bpm) {
            const bpmInput = document.getElementById('loop-bpm');
            const bpmVal = document.getElementById('bpm-val');
            if (bpmInput) bpmInput.value = data.bpm;
            if (bpmVal) bpmVal.textContent = data.bpm;
            if (progressionManager.isPlaying) {
                progressionManager.restartLoopInterval();
            }
        }
        if (data.key && data.mode) {
            updateContext(data.key, data.mode);
        }
        if (data.sections) {
            progressionManager.sections = data.sections;
            progressionManager.activeSection = data.activeSection || 'A';
            document.querySelectorAll('.section-btn').forEach(b => b.classList.toggle('active', b.dataset.section === progressionManager.activeSection));
            const activeSec = progressionManager.sections[progressionManager.activeSection];
            if (activeSec) {
                progressionManager.slotModifiers = (activeSec.slotModifiers || []).map(m => [...(m || [])]);
                progressionManager.slotInversions = [...(activeSec.slotInversions || [])];
            }
        }
        if (typeof data.voiceLeadingEnabled === 'boolean') {
            progressionManager.voiceLeadingEnabled = data.voiceLeadingEnabled;
            drumMachine.voiceLeadingEnabled = data.voiceLeadingEnabled;
            document.getElementById('btn-voice-leading')?.classList.toggle('active', data.voiceLeadingEnabled);
        }
        if (Array.isArray(data.numerals) && data.numerals.length > 0) {
            progressionManager.currentNumerals = [...data.numerals];
            progressionManager.applyCurrentNumerals(data.name || 'Sesión Importada');
        }
        if (data.synth) {
            if (data.synth.type) {
                appBus.emit('synthTypeChanged', data.synth.type);
            }
            const { type, ...params } = data.synth;
            appBus.emit('synthParamsChanged', params);
        }
        if (data.drums) {
            drumMachine.setState(data.drums);
        }
    });

    // 3. Suscripciones Globales de prueba
    appBus.on('noteOn', (data) => console.log(`MIDI In: ${data.midi}`));
    appBus.on('modifiersUpdated', (mods) => console.log(`Extensiones Activas:`, mods));
});
function showSuccess(text) { showAlert(text, 'success'); }
