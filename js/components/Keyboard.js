class Keyboard {
    constructor(bus, containerId) {
        this.bus = bus;
        this.container = document.getElementById(containerId);
        
        // Empezamos en Do de la octava 3 (MIDI 48) hasta Si de la octava 5 (MIDI 83)
        this.baseStartMidi = 48;
        this.octaveOffset = 0;
        this.startMidi = 48;
        this.numKeys = 36; 
        this.layoutMode = 'scale'; // 'scale', 'piano' o 'tonnetz'
        this.activeKey = 'C';
        this.activeMode = 'ionian';
        this.activeMouseMidis = new Set();
        this.progressionPitches = new Set();
        
        this.render();
        this.attachEvents();
        this.initDOM();
        this.updateOctaveLabel();
    }

    initDOM() {
        const selectKbdMode = document.getElementById('select-kbd-mode');
        if (selectKbdMode) {
            selectKbdMode.addEventListener('change', (e) => {
                this.layoutMode = e.target.value;
            });
        }

        const btnOctDown = document.getElementById('btn-oct-down');
        const btnOctUp = document.getElementById('btn-oct-up');
        if (btnOctDown) {
            btnOctDown.addEventListener('click', () => this.changeOctave(-1));
        }
        if (btnOctUp) {
            btnOctUp.addEventListener('click', () => this.changeOctave(1));
        }
    }

    changeOctave(delta) {
        const next = Math.max(-2, Math.min(2, this.octaveOffset + delta));
        if (next === this.octaveOffset) return;
        this.octaveOffset = next;
        this.startMidi = this.baseStartMidi + (this.octaveOffset * 12);
        this.bus.emit('panic');
        this.render();
        this.updateOctaveLabel();
        this.bus.emit('octaveChanged', this.octaveOffset);
    }

    updateOctaveLabel() {
        const label = document.getElementById('octave-label');
        if (!label) return;
        const lowOct = 3 + this.octaveOffset;
        const highOct = 5 + this.octaveOffset;
        label.textContent = `C${lowOct}–B${highOct}`;
    }

    render() {
        if (!this.container) return;
        this.container.innerHTML = '';
        // Patrón cromático de 12 semitonos (C..B)
        const blackKeyPattern = [false, true, false, true, false, false, true, false, true, false, true, false];
        const totalWhites = Array.from({ length: this.numKeys }, (_, i) => !blackKeyPattern[i % 12]).filter(Boolean).length;

        let whiteIndex = 0;
        for (let i = 0; i < this.numKeys; i++) {
            const isBlack = blackKeyPattern[i % 12];
            const midiNote = this.startMidi + i;

            const key = document.createElement('div');
            key.className = `key ${isBlack ? 'black' : 'white'}`;
            if (this.progressionPitches.has(midiNote % 12)) {
                key.classList.add('in-progression');
            }
            key.dataset.midi = midiNote;

            if (isBlack) {
                const leftPct = (whiteIndex / totalWhites) * 100;
                const widthPct = (0.64 / totalWhites) * 100;
                key.style.left = `${leftPct}%`;
                key.style.width = `${widthPct}%`;
            } else {
                if (midiNote % 12 === 0) {
                    const octNum = Math.floor(midiNote / 12) - 1;
                    key.innerHTML = `<span class="key-c-label">C${octNum}</span>`;
                }
                whiteIndex++;
            }

            this.container.appendChild(key);
        }

        this.attachMouseEvents();
    }

    attachMouseEvents() {
        // Hacer las teclas interactivas al ratón/táctil
        const keys = this.container.querySelectorAll('.key');
        keys.forEach(key => {
            const midiNote = parseInt(key.dataset.midi);

            // Al presionar el ratón
            key.addEventListener('mousedown', (e) => {
                e.preventDefault();
                this.activeMouseMidis.add(midiNote);
                this.bus.emit('noteOn', { midi: midiNote, velocity: 100, sourceIsLive: true });
            });

            // Al soltar el ratón
            key.addEventListener('mouseup', () => {
                if (this.activeMouseMidis.delete(midiNote)) {
                    this.bus.emit('noteOff', { midi: midiNote });
                }
            });

            // Por si el usuario arrastra el ratón fuera de la tecla presionada
            key.addEventListener('mouseleave', () => {
                if (this.activeMouseMidis.delete(midiNote)) {
                    this.bus.emit('noteOff', { midi: midiNote });
                }
            });
        });
    }

    attachEvents() {
        // 1. Escuchar el bus global para encender/apagar teclas visualmente
        this.bus.on('noteOn', (data) => this.highlightKey(data.midi, true));
        this.bus.on('noteOff', (data) => this.highlightKey(data.midi, false));
        this.bus.on('progressionUpdated', (data) => {
            const pitches = new Set();
            (data?.mappedChords || []).forEach(item => {
                MusicTheory.getChordPitchClasses(item.chord).forEach(p => pitches.add(p));
            });
            this.progressionPitches = pitches;
            this.applyProgressionHighlights();
        });
        this.bus.on('panic', () => {
            this.activeMouseMidis.clear();
            this.container?.querySelectorAll('.key.active').forEach(k => k.classList.remove('active'));
        });

        window.addEventListener('mouseup', () => {
            if (this.activeMouseMidis.size > 0) {
                this.activeMouseMidis.forEach(midi => this.bus.emit('noteOff', { midi }));
                this.activeMouseMidis.clear();
            }
        });

        // Mantenemos una octava musical cómoda sin caer en subgraves al cambiar a menor/disminuido
        this.bus.on('keyChanged', () => {
            this.startMidi = this.baseStartMidi + (this.octaveOffset * 12);
        });

        this.bus.on('contextUpdated', ({ key, mode }) => {
            this.activeKey = key || 'C';
            this.activeMode = mode || 'ionian';
        });

        // 3. Hacer que las teclas de la computadora funcionen
        const computerPianoKeys = {
            'a': 60, 'w': 61, 's': 62, 'e': 63, 'd': 64, 'f': 65, 't': 66,
            'g': 67, 'y': 68, 'h': 69, 'u': 70, 'j': 71, 'k': 72, 'o': 73, 'l': 74
        };

        const computerRiemannKeys = {
            '1': 36, '2': 43, '3': 50, '4': 57, '5': 64, '6': 71, '7': 78, '8': 85, '9': 92, '0': 99,
            'q': 40, 'w': 47, 'e': 54, 'r': 61, 't': 68, 'y': 75, 'u': 82, 'i': 89, 'o': 96, 'p': 103,
            'a': 44, 's': 51, 'd': 58, 'f': 65, 'g': 72, 'h': 79, 'j': 86, 'k': 93, 'l': 100,
            'z': 48, 'x': 55, 'c': 62, 'v': 69, 'b': 76, 'n': 83, 'm': 90
        };

        const activeComputerNotes = new Map();

        window.addEventListener('keydown', (event) => {
            if (event.repeat) return;
            if (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA') return;

            const key = event.key.toLowerCase();
            let midiNote;
            if (this.layoutMode === 'scale') {
                const scaleKeys = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'];
                const degreeIdx = scaleKeys.indexOf(key);
                if (degreeIdx !== -1) {
                    const keyMap = { 'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#/Gb': 6, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11 };
                    const rootPitch = keyMap[(this.activeKey || 'C').split('/')[0]] ?? 0;
                    const intervals = (MusicTheory.MODES[this.activeMode] || MusicTheory.MODES.ionian).intervals;
                    const octShift = Math.floor(degreeIdx / 7) * 12;
                    midiNote = 60 + (this.octaveOffset * 12) + rootPitch + intervals[degreeIdx % 7] + octShift;
                }
            } else {
                const currentKeysMap = this.layoutMode === 'piano' ? computerPianoKeys : computerRiemannKeys;
                midiNote = currentKeysMap[key];
                if (midiNote !== undefined) {
                    const shift = this.startMidi - 48;
                    midiNote += shift;
                }
            }
            if (midiNote !== undefined) {
                this.bus.emit('noteOn', { midi: midiNote, velocity: 100, sourceIsLive: true });
                activeComputerNotes.set(key, midiNote);
            }
        });

        window.addEventListener('keyup', (event) => {
            const key = event.key.toLowerCase();
            const midiNote = activeComputerNotes.get(key);
            if (midiNote !== undefined) {
                this.bus.emit('noteOff', { midi: midiNote });
                activeComputerNotes.delete(key);
            }
        });

        window.addEventListener('blur', () => {
            activeComputerNotes.forEach((midiNote) => {
                this.bus.emit('noteOff', { midi: midiNote });
            });
            activeComputerNotes.clear();
        });

        this.bus.on('panic', () => {
            activeComputerNotes.clear();
        });
    }

    highlightKey(midiNote, isActive) {
        if (!this.container) return;
        const key = this.container.querySelector(`.key[data-midi="${midiNote}"]`);
        if (key) {
            isActive ? key.classList.add('active') : key.classList.remove('active');
        }
    }

    applyProgressionHighlights() {
        if (!this.container) return;
        this.container.querySelectorAll('.key').forEach(key => {
            const midi = parseInt(key.dataset.midi, 10);
            key.classList.toggle('in-progression', this.progressionPitches.has(midi % 12));
        });
    }
}
