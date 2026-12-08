class MusicTheory {
    constructor(bus) {
        this.bus = bus;
        this.activeNotes = new Set();
        
        // Diccionario de Pitch Class a nombres
        this.noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        // Orden del círculo de quintas para mapear rootIndex
        this.circleOfFifthsOrder = ['C', 'G', 'D', 'A', 'E', 'B', 'F#/Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F'];

        this.attachEvents();
    }

    attachEvents() {
        this.bus.on('noteOn', (data) => {
            this.activeNotes.add(data.midi);
            this.analyzeHarmony();
        });

        this.bus.on('noteOff', (data) => {
            this.activeNotes.delete(data.midi);
            this.analyzeHarmony();
        });

        this.bus.on('panic', () => {
            this.activeNotes.clear();
            this.bus.emit('chordCleared');
        });
    }

    analyzeHarmony() {
        const notes = Array.from(new Set(Array.from(this.activeNotes).map(m => m % 12))).sort((a, b) => a - b);
        
        if (notes.length < 3) {
            this.bus.emit('chordCleared');
            return;
        }

        const chordData = this.detectChord(notes);
        if (chordData) {
            this.bus.emit('chordDetected', chordData);
        }
    }

    detectChord(notes) {
        // Mapa de enarmónicos para el círculo de quintas
        const enharmonicMap = {
            'C#': 'Db',
            'D#': 'Eb',
            'F#': 'F#/Gb',
            'G#': 'Ab',
            'A#': 'Bb'
        };

        // Función auxiliar: obtiene el índice del círculo para un Pitch Class (0-11)
        const getCircleIndex = (pitchClass) => {
            const noteName = this.noteNames[pitchClass];
            const circleName = enharmonicMap[noteName] || noteName;
            return this.circleOfFifthsOrder.indexOf(circleName);
        };

        // Recorremos cada nota del acorde como posible raíz para soportar inversiones
        for (let i = 0; i < notes.length; i++) {
            const root = notes[i];
            const intervals = notes.map(n => (n - root + 12) % 12);
            
            const rootName = this.noteNames[root];
            const displayName = enharmonicMap[rootName] || rootName;

            const hasMajorThird = intervals.includes(4);
            const hasMinorThird = intervals.includes(3);
            const hasPerfectFifth = intervals.includes(7);
            const hasAugmentedFifth = intervals.includes(8);
            const hasDiminishedFifth = intervals.includes(6);

            if (hasMajorThird && hasPerfectFifth) {
                return { 
                    name: `${displayName} Maj`, 
                    rootIndex: getCircleIndex(root), 
                    mode: 'ionian', 
                    notes: notes 
                };
            }
            if (hasMinorThird && hasPerfectFifth) {
                // Acorde Menor: El índice del círculo corresponde a su Relativa Mayor (+3 semitonos)
                const relativeMajor = (root + 3) % 12;
                return { 
                    name: `${rootName} Min`, 
                    rootIndex: getCircleIndex(relativeMajor), 
                    mode: 'aeolian', 
                    notes: notes 
                };
            }
            if (hasMajorThird && hasAugmentedFifth) {
                return { 
                    name: `${displayName} Aug`, 
                    rootIndex: getCircleIndex(root), 
                    mode: 'lydian', 
                    notes: notes 
                };
            }
            if (hasMinorThird && hasDiminishedFifth) {
                return { 
                    name: `${displayName} Dim`, 
                    rootIndex: getCircleIndex(root), 
                    mode: 'locrian', 
                    notes: notes 
                };
            }
        }
        return null;
    }

    /**
     * Construye las notas MIDI de un acorde aplicando extensiones, modificadores e inversión.
     */
    static buildChordNotes(baseMidi, type = 'maj', modifiers = [], inversion = 0) {
        const mods = Array.isArray(modifiers) ? modifiers : [];
        const isSus4 = mods.includes('sus4');
        const isSus2 = mods.includes('sus2');
        const isAug = mods.includes('aug') || mods.includes('#5');
        const isDim = mods.includes('dim') || mods.includes('b5') || mods.includes('dim7') || mods.includes('halfDim') || type === 'dim';

        let third = (type === 'min' || type === 'dim') ? 3 : 4;
        if (isSus4) third = 5;
        if (isSus2) third = 2;

        let fifth = 7;
        if (isAug) fifth = 8;
        if (isDim) fifth = 6;

        const intervals = [0, third, fifth];
        const modMap = {
            '6': [9], '7': [10], 'maj7': [11], '9': [14], 'add9': [14],
            'maj9': [11, 14], 'b9': [13], '#9': [10, 15], '7#9': [10, 15],
            '11': [17], 'add11': [17], 'maj11': [11, 17], '#11': [18],
            '13': [21], 'add13': [21], 'maj13': [11, 21], 'b13': [20],
            'dim7': [9], 'halfDim': [10], '-12': [-12], '-24': [-24]
        };

        mods.forEach(mod => {
            if (modMap[mod]) intervals.push(...modMap[mod]);
        });

        const uniqueIntervals = Array.from(new Set(intervals)).sort((a, b) => a - b);
        const notes = uniqueIntervals.map(interval => baseMidi + interval);

        // Aplicar inversión (0 = fundamental, 1 = 1ra inv, 2 = 2da inv) sobre las voces superiores
        const inv = Math.max(0, Math.min(2, inversion || 0));
        if (inv > 0 && notes.length >= 3) {
            const bassNotes = notes.filter(n => n < baseMidi);
            const upperNotes = notes.filter(n => n >= baseMidi);
            for (let i = 0; i < inv && upperNotes.length > 0; i++) {
                upperNotes.push(upperNotes.shift() + 12);
            }
            return [...bassNotes, ...upperNotes].sort((a, b) => a - b);
        }

        return notes;
    }

    /**
     * Ajusta las voces superiores (sin mover el bajo) para minimizar saltos respecto al acorde previo.
     */
    static voiceLeadChord(notes, prevNotes) {
        if (!Array.isArray(prevNotes) || prevNotes.length <= 1 || notes.length <= 1) return notes;
        const prevSorted = [...prevNotes].sort((a, b) => a - b);
        const prevUpper = prevSorted.slice(1);
        const targetCenter = prevUpper.reduce((sum, n) => sum + n, 0) / prevUpper.length;

        const sorted = [...notes].sort((a, b) => a - b);
        const bass = sorted[0];
        const upper = sorted.slice(1).map(n => {
            const candidates = [n - 12, n, n + 12].filter(c => c >= 55 && c <= 84);
            if (candidates.length === 0) return n;
            return candidates.reduce((best, c) =>
                Math.abs(c - targetCenter) < Math.abs(best - targetCenter) ? c : best
            , candidates[0]);
        });
        return Array.from(new Set([bass, ...upper])).sort((a, b) => a - b);
    }

    static get MODES() {
        return {
            ionian:     { label: 'Jónico (Mayor)',       intervals: [0, 2, 4, 5, 7, 9, 11], qualities: ['Maj', 'Min', 'Min', 'Maj', 'Maj', 'Min', 'Dim'], numerals: ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'] },
            dorian:     { label: 'Dórico',               intervals: [0, 2, 3, 5, 7, 9, 10], qualities: ['Min', 'Min', 'Maj', 'Maj', 'Min', 'Dim', 'Maj'], numerals: ['i', 'ii', 'bIII', 'IV', 'v', 'vi°', 'bVII'] },
            phrygian:   { label: 'Frigio',               intervals: [0, 1, 3, 5, 7, 8, 10], qualities: ['Min', 'Maj', 'Maj', 'Min', 'Dim', 'Maj', 'Min'], numerals: ['i', 'bII', 'bIII', 'iv', 'v°', 'bVI', 'bvii'] },
            lydian:     { label: 'Lidio',                intervals: [0, 2, 4, 6, 7, 9, 11], qualities: ['Maj', 'Maj', 'Min', 'Dim', 'Maj', 'Min', 'Min'], numerals: ['I', 'II', 'iii', '#iv°', 'V', 'vi', 'vii'] },
            mixolydian: { label: 'Mixolidio',            intervals: [0, 2, 4, 5, 7, 9, 10], qualities: ['Maj', 'Min', 'Dim', 'Maj', 'Min', 'Min', 'Maj'], numerals: ['I', 'ii', 'iii°', 'IV', 'v', 'vi', 'bVII'] },
            aeolian:    { label: 'Eólico (Menor)',       intervals: [0, 2, 3, 5, 7, 8, 10], qualities: ['Min', 'Dim', 'Maj', 'Min', 'Min', 'Maj', 'Maj'], numerals: ['i', 'ii°', 'bIII', 'iv', 'v', 'bVI', 'bVII'] },
            locrian:    { label: 'Locrio',               intervals: [0, 1, 3, 5, 6, 8, 10], qualities: ['Dim', 'Maj', 'Min', 'Min', 'Maj', 'Maj', 'Min'], numerals: ['i°', 'bII', 'biii', 'iv', 'bV', 'bVI', 'bvii'] }
        };
    }

    static getModalChord(key, mode, roman) {
        const noteNames = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
        const keyMap = { 'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#/Gb': 6, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11 };
        const cleanKey = (key || 'C').split('/')[0];
        const rootPitch = keyMap[cleanKey] ?? 0;

        const modeDef = MusicTheory.MODES[mode] || MusicTheory.MODES.ionian;
        const cleanRoman = roman.replace(/°/g, '').trim();
        const diatonicIdx = modeDef.numerals.findIndex(n => n.replace(/°/g, '') === cleanRoman);

        if (diatonicIdx !== -1) {
            const pitch = (rootPitch + modeDef.intervals[diatonicIdx]) % 12;
            return `${noteNames[pitch]} ${modeDef.qualities[diatonicIdx]}`;
        }

        // Respaldo cromático para los 12 grados (con enarmónicos b y #)
        const degreeSemitones = {
            'i': 0, 'bii': 1, '#i': 1, 'ii': 2, 'biii': 3, '#ii': 3,
            'iii': 4, 'iv': 5, '#iv': 6, 'bv': 6, 'v': 7, 'bvi': 8, '#v': 8,
            'vi': 9, 'bvii': 10, '#vi': 10, 'vii': 11
        };
        const offset = degreeSemitones[cleanRoman.toLowerCase()];
        if (offset === undefined) return '???';

        const pitch = (rootPitch + offset) % 12;
        const isDim = roman.includes('°');
        const baseLetters = cleanRoman.replace(/^[b#]+/, '');
        const isUpper = baseLetters === baseLetters.toUpperCase();
        const quality = isDim ? 'Dim' : (isUpper ? 'Maj' : 'Min');
        return `${noteNames[pitch]} ${quality}`;
    }

    static getChordPitchClasses(chordName) {
        if (!chordName || chordName === '???') return [];
        const parts = chordName.split(' ');
        let root = parts[0].split('/')[0];
        let type = 'maj';
        if (parts.length > 1) {
            if (parts[1].toLowerCase().includes('min')) type = 'min';
            else if (parts[1].toLowerCase().includes('dim')) type = 'dim';
        } else if (root.endsWith('m')) {
            root = root.slice(0, -1);
            type = 'min';
        } else if (root.endsWith('dim')) {
            root = root.slice(0, -3);
            type = 'dim';
        }
        const noteMap = { 'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11 };
        const rootPitch = noteMap[root];
        if (rootPitch === undefined) return [];
        const intervals = type === 'min' ? [0, 3, 7] : type === 'dim' ? [0, 3, 6] : [0, 4, 7];
        return intervals.map(i => (rootPitch + i) % 12);
    }
}