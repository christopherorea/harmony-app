class CircleOfFifths {
    constructor(bus, containerId) {
        this.bus = bus;
        this.container = document.getElementById(containerId);
        this.centerX = 200; this.centerY = 200;
        this.radius = { maj: 160, min: 110, dim: 65 };
        this.isInteracting = false;

        // Agrupamos los arrays para evitar repetir variables
        this.nodes = {
            maj: ['C', 'G', 'D', 'A', 'E', 'B', 'F#/Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F'],
            min: ['Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'Bbm', 'Fm', 'Cm', 'Gm', 'Dm'],
            dim: ['Bdim', 'F#dim', 'C#dim', 'G#dim', 'D#dim', 'A#dim', 'E#dim', 'Cdim', 'Gdim', 'Ddim', 'Adim', 'Edim']
        };

        this.activeModifiers = [];
        this.playingNotes = new Set(); // El verdadero seguro de vida contra notas colgadas

        this.setupListeners();
        this.render();
        this.highlightKeyGroup(0, 'ionian'); // Empieza en C
    }

    // --- 1. Utilidades Matemáticas y de Parseo ---

    mod(n, m) {
        return ((n % m) + m) % m;
    }

    extractRoot(chordName) {
        const match = chordName.match(/^[A-G][#b]?/);
        return match ? match[0] : null;
    }

    // --- 2. Lógica Central de Resoluciones ---

    getTargetIndex(index, type, chordName = '') {
        // Detecta dominante ya sea por interfaz (modificadores) o por el nombre del acorde del motor
        const isDomFromUI = this.activeModifiers.includes('7') && type === 'maj';
        const isDomFromEngine = chordName.includes('7') && !chordName.includes('Maj7') && type === 'maj';

        if (!isDomFromUI && !isDomFromEngine) return index; // No es dominante, se queda en su sitio

        const isTritoneSub = chordName.includes('b5') || this.activeModifiers.includes('subV') || this.activeModifiers.includes('b5');

        // Tritonal resuelve un semitono abajo (+5), Dominante normal una cuarta arriba (-1)
        return isTritoneSub ? this.mod(index + 5, 12) : this.mod(index - 1, 12);
    }

    // --- 3. Gestión de Eventos Globales ---

    setupListeners() {
        this.bus.on('modifiersUpdated', (mods) => {
            this.activeModifiers = mods;
        });

        // DESACTIVADO TEMPORALMENTE para evitar que el análisis externo apague las notas
        /* 
        this.bus.on('chordDetected', (chordData) => {
            // SI el usuario está interactuando con el círculo, 
            // ignoramos el análisis externo para evitar bucles de apagado
            if (this.isInteracting) return;

            const chordName = typeof chordData === 'object' ? chordData.name : chordData;
            const cleanRoot = this.extractRoot(chordName);
            if (!cleanRoot) return;

            const isMinor = chordName.includes('Min') || (chordName.includes('m') && !chordName.includes('dim'));
            const isDim = chordName.toLowerCase().includes('dim');
            const type = isMinor ? 'min' : (isDim ? 'dim' : 'maj');

            // Búsqueda del índice real
            const index = this.nodes[type].findIndex(n => {
                const cleanNodeName = type === 'min' ? n.replace('m', '') : n;
                return cleanNodeName === cleanRoot || cleanNodeName.split('/').includes(cleanRoot);
            });

            if (index === -1) {
                console.warn(`No se encontró el índice para la nota: ${cleanRoot}`);
                return;
            }

            const targetIndex = this.getTargetIndex(index, type, chordName);
            this.highlightKeyGroup(targetIndex, type === 'min' ? 'aeolian' : 'ionian');
        });
        */

        this.bus.on('chordCleared', () => this.releaseAllNotes());
    }

    releaseAllNotes() {
        if (this.playingNotes.size === 0) return;

        const notesToRelease = Array.from(this.playingNotes);
        this.playingNotes.clear(); // Limpiamos el Set antes de emitir para romper bucles

        notesToRelease.forEach(midi => {
            this.bus.emit('noteOff', { midi });
        });
    }

    // --- 4. Interfaz y DOM ---

    minimize() {
        if (!this.container) return;
        Object.assign(this.container.style, {
            transition: "transform 0.4s ease, opacity 0.4s ease",
            transform: "scale(0.75)",
            transformOrigin: "center center"
        });
    }

    restore() {
        if (!this.container) return;
        Object.assign(this.container.style, {
            transition: "transform 0.4s ease, opacity 0.4s ease",
            transform: "scale(1)",
            transformOrigin: "center center"
        });
    }

    render() {
        if (!this.container) return;
        this.container.innerHTML = '';
        this.container.style.position = 'relative';

        for (let i = 0; i < 12; i++) {
            const angle = (i * Math.PI / 6) - (Math.PI / 2);
            this.createNode(this.nodes.maj[i], angle, this.radius.maj, 'maj', i);
            this.createNode(this.nodes.min[i], angle, this.radius.min, 'min', i);
            this.createNode(this.nodes.dim[i], angle, this.radius.dim, 'dim', i);
        }
    }

    createNode(label, angle, radius, type, index) {
        const x = this.centerX + radius * Math.cos(angle);
        const y = this.centerY + radius * Math.sin(angle);
        const size = type === 'maj' ? 55 : (type === 'min' ? 45 : 38);

        const btn = document.createElement('div');
        btn.className = `circle-node ${type}`;
        btn.dataset.index = index;

        Object.assign(btn.style, {
            left: `${x - size / 2}px`,
            top: `${y - size / 2}px`,
            width: `${size}px`,
            height: `${size}px`
        });

        btn.innerHTML = `<span class="chord-name">${label}</span><span class="roman-numeral"></span>`;

        const playAction = (e) => {
            if (e) e.preventDefault();
            this.isInteracting = true; // BLOQUEO ACTIVADO: No aceptamos órdenes externas de apagado

            const mode = type === 'min' ? 'aeolian' : 'ionian';
            this.highlightKeyGroup(index, mode);
            this.bus.emit('keyChanged', { note: label, type, index });

            const midis = this.getChordMidiNotes(label, type);
            this.releaseAllNotes();

            midis.forEach(midi => {
                this.playingNotes.add(midi);
                this.bus.emit('noteOn', { midi, velocity: 90 });
            });
        };

        const releaseAction = (e) => {
            if (e) e.preventDefault();
            // Eliminamos COMPLETAMENTE cualquier llamada a releaseAllNotes aquí
            this.isInteracting = false; // BLOQUEO DESACTIVADO
        };

        // Eventos unificados
        btn.addEventListener('mousedown', playAction);
        btn.addEventListener('mouseup', releaseAction);
        // Eliminamos mouseleave para evitar apagados accidentales al mover el ratón
        btn.addEventListener('touchstart', playAction, { passive: false });
        btn.addEventListener('touchend', releaseAction, { passive: false });

        this.container.appendChild(btn);
    }

    // --- 5. Lógica Musical de Visualización y MIDI ---

    getChordMidiNotes(label, type) {
        let rootName = label.split('/')[0];
        if (type === 'min' && rootName.endsWith('m')) rootName = rootName.slice(0, -1);
        if (type === 'dim' && rootName.endsWith('dim')) rootName = rootName.slice(0, -3);

        const noteMap = {
            'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'E#': 5,
            'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11
        };

        const rootPitch = noteMap[rootName] ?? 0;
        const baseMidi = 48 + rootPitch;

        let isSus4 = this.activeModifiers.includes('sus4');
        let isSus2 = this.activeModifiers.includes('sus2');
        let isAug = this.activeModifiers.includes('aug') || this.activeModifiers.includes('#5');
        let isDim = this.activeModifiers.includes('dim') || this.activeModifiers.includes('b5') || type === 'dim';

        let third = (type === 'min' || type === 'dim') ? 3 : 4;
        if (isSus4) third = 5;
        if (isSus2) third = 2;

        let fifth = 7;
        if (isAug) fifth = 8;
        if (isDim) fifth = 6;

        let intervals = [0, third, fifth];

        // Mapeo directo de modificadores a intervalos
        const modMap = {
            '6': [9], '7': [10], 'maj7': [11], '9': [14], 'add9': [14],
            'maj9': [11, 14], 'b9': [13], '#9': [10, 15], '7#9': [10, 15],
            '11': [17], 'add11': [17], 'maj11': [11, 17], '#11': [18],
            '13': [21], 'add13': [21], 'maj13': [11, 21], 'b13': [20],
            'dim7': [9], 'halfDim': [10], '-12': [-12], '-24': [-24]
        };

        this.activeModifiers.forEach(mod => {
            if (modMap[mod]) intervals.push(...modMap[mod]);
        });

        const uniqueIntervals = Array.from(new Set(intervals)).sort((a, b) => a - b);
        return uniqueIntervals.map(interval => baseMidi + interval);
    }

    highlightKeyGroup(tonicIndex, mode = 'ionian') {
        console.log(`Highlighting key group: ${tonicIndex}, mode: ${mode}`);
        document.querySelectorAll('.circle-node').forEach(n => {
            n.classList.remove('active');
            n.querySelector('.roman-numeral').textContent = '';
        });

        let activeIndices = [];
        let mapping = { maj: {}, min: {}, dim: {} };

        if (mode === 'aeolian') {
            // Escala menor: tónica es el indice proporcionado
            activeIndices = [tonicIndex, this.mod(tonicIndex - 1, 12), this.mod(tonicIndex + 1, 12)];
            mapping = {
                maj: { [this.mod(tonicIndex + 1, 12)]: 'III', [this.mod(tonicIndex - 1, 12)]: 'VI', [tonicIndex]: 'VII' },
                min: { [tonicIndex]: 'i', [this.mod(tonicIndex - 1, 12)]: 'iv', [this.mod(tonicIndex + 1, 12)]: 'v' },
                dim: { [this.mod(tonicIndex + 1, 12)]: 'ii°' }
            };
        } else {
            // Escala mayor: tónica es el indice proporcionado
            activeIndices = [tonicIndex, this.mod(tonicIndex - 1, 12), this.mod(tonicIndex + 1, 12)];
            mapping = {
                maj: { [tonicIndex]: 'I', [this.mod(tonicIndex - 1, 12)]: 'IV', [this.mod(tonicIndex + 1, 12)]: 'V' },
                min: { [this.mod(tonicIndex + 1, 12)]: 'vi', [this.mod(tonicIndex - 1, 12)]: 'ii', [tonicIndex]: 'iii' },
                dim: { [this.mod(tonicIndex + 1, 12)]: 'vii°' }
            };
        }

        document.querySelectorAll('.circle-node').forEach(node => {
            const idx = parseInt(node.dataset.index);
            const type = node.classList.contains('maj') ? 'maj' : (node.classList.contains('min') ? 'min' : 'dim');

            if (activeIndices.includes(idx)) {
                node.classList.add('active');
                if (mapping[type][idx]) {
                    node.querySelector('.roman-numeral').textContent = mapping[type][idx];
                }
            }
        });
    }

    highlightProgressionChords(mappedChords) {
        document.querySelectorAll('.circle-node').forEach(n => {
            n.classList.remove('active');
            n.querySelector('.roman-numeral').textContent = '';
        });

        // Este helper lo puedes dejar fuera de la clase como lo tenías, o integrarlo.
        const getEnharmonics = (note) => {
            const map = { 'C#': 'Db', 'Db': 'C#', 'D#': 'Eb', 'Eb': 'D#', 'F#': 'Gb', 'Gb': 'F#', 'G#': 'Ab', 'Ab': 'G#', 'A#': 'Bb', 'Bb': 'A#' };
            return map[note] ? [note, map[note]] : [note];
        };

        mappedChords.forEach(item => {
            const isMinor = item.chord.includes('Min') || (item.chord.includes('m') && !item.chord.includes('dim'));
            const isDim = item.chord.includes('Dim') || item.chord.toLowerCase().includes('dim');

            const rootNote = this.extractRoot(item.chord);
            if (!rootNote) return;

            const possibleRoots = getEnharmonics(rootNote);
            const type = isMinor ? 'min' : (isDim ? 'dim' : 'maj');
            const targetArray = this.nodes[type];

            const idx = targetArray.findIndex(n => {
                const clean = type === 'min' ? n.replace('m', '') : n;
                return clean.split('/').some(v => possibleRoots.includes(v));
            });

            if (idx !== -1) {
                const node = this.container.querySelector(`.circle-node.${type}[data-index="${idx}"]`);
                if (node) {
                    node.classList.add('active');
                    node.querySelector('.roman-numeral').textContent = item.roman;
                }
            }
        });
    }
}