class InteractiveTonnetz {
    constructor(bus) {
        this.bus = bus;
        this.container = document.getElementById('tonnetz-canvas');
        this.viewEditor = document.getElementById('tab-editor');
        this.viewTonnetz = document.getElementById('tab-tonnetz');
        this.activeKeys = new Set();
        this.keyToMidiMap = {
            'q': 60,
            'w': 67,
            'e': 64,
            'r': 63
        };
        this.midiToNodeMap = new Map();
        this.radius = 22; 
        this.startMidi = 60; 
        this.octaveOffset = 0;
        this.activeMidiNotes = new Set();
        this.progressionPitches = new Set();
        this.progressionTriads = []; 

        this.drawBasicGrid();
        this.initEvents();
        this.activeElementNotes = new Map();
    }

    initEvents() {
        this.bus.on('octaveChanged', (offset) => {
            this.octaveOffset = offset;
            this.startMidi = 60 + (offset * 12);
            this.drawBasicGrid();
        });

        this.bus.on('viewChanged', (view) => {
            if (view === 'tonnetz') {
                requestAnimationFrame(() => this.drawBasicGrid());
            }
        });

        this.bus.on('progressionUpdated', (data) => {
            const pitches = new Set();
            const triads = [];
            (data?.mappedChords || []).forEach(item => {
                const chordPitches = MusicTheory.getChordPitchClasses(item.chord);
                if (chordPitches.length >= 3) {
                    chordPitches.forEach(p => pitches.add(p));
                    triads.push(new Set(chordPitches));
                }
            });
            this.progressionPitches = pitches;
            this.progressionTriads = triads;
            if (this.activeMidiNotes.size === 0) {
                this.clearHighlights();
            } else {
                this.highlightTriangles(this.activeMidiNotes);
            }
        });

        this.bus.on('noteOn', (data) => {
            this.activeMidiNotes.add(data.midi);
            if (document.getElementById('tab-tonnetz')?.classList.contains('active')) {
                this.highlightTriangles(this.activeMidiNotes);
            }
        });

        this.bus.on('noteOff', (data) => {
            this.activeMidiNotes.delete(data.midi);
            if (!document.getElementById('tab-tonnetz')?.classList.contains('active')) return;
            if (this.activeMidiNotes.size === 0) {
                this.clearHighlights();
            } else {
                this.highlightTriangles(this.activeMidiNotes);
            }
        });

        this.bus.on('panic', () => {
            this.activeMidiNotes.clear();
            this.activeKeys.clear();
            this.activeElementNotes.clear();
            this.clearHighlights();
        });

        this.activeModifiers = [];
        this.bus.on('modifiersUpdated', (mods) => {
            this.activeModifiers = mods;
        });

        window.addEventListener('mouseup', () => this.releaseAllActiveElements());
        window.addEventListener('touchend', () => this.releaseAllActiveElements());
        window.addEventListener('blur', () => this.releaseAllActiveElements());
    }

    releaseAllActiveElements() {
        if (!this.activeElementNotes || this.activeElementNotes.size === 0) return;
        const allMidis = new Set();
        this.activeElementNotes.forEach(notes => {
            notes.forEach(midi => allMidis.add(midi));
        });
        this.activeElementNotes.clear();
        this.currentActiveChord = null;
        allMidis.forEach(midi => this.bus.emit('noteOff', { midi }));
    }

    getExtendedNotes(rootMidi, modifiers, chordType = 'maj') {
        // Usamos un Set para evitar calcular notas duplicadas
        let intervals = new Set();
        
        // 1. Tríada base según el tipo de cara (Mayor o Menor)
        if (chordType === 'min') {
            intervals.add(0).add(3).add(7);
        } else if (chordType === 'dim') {
            intervals.add(0).add(3).add(6);
        } else {
            intervals.add(0).add(4).add(7); // Mayor por defecto
        }

        // 2. Modificaciones que ALTERAN la tríada base (Overrides / Sus)
        if (modifiers.includes('aug')) {
            intervals.delete(7);
            intervals.add(8);   // Quinta aumentada
        }
        if (modifiers.includes('dim') || modifiers.includes('dim7') || modifiers.includes('halfDim')) {
            intervals.delete(4); // Quitamos 3ra mayor si la hubiera
            intervals.delete(7); // Quitamos 5ta justa si la hubiera
            intervals.add(3);    // Forzamos 3ra menor
            intervals.add(6);    // Forzamos 5ta disminuida
        }
        if (modifiers.includes('sus2')) {
            intervals.delete(3); // Quitamos 3ra menor
            intervals.delete(4); // Quitamos 3ra mayor
            intervals.add(2);    // Agregamos 2da mayor
        }
        if (modifiers.includes('sus4')) {
            intervals.delete(3); 
            intervals.delete(4);
            intervals.add(5);    // Agregamos 4ta justa
        }

        // 3. Extensiones (Adiciones)
        modifiers.forEach(mod => {
            switch (mod) {
                // Extensiones simples
                case '6': intervals.add(9); break;
                case '7': intervals.add(10); break;
                case 'maj7': intervals.add(11); break;
                
                case 'b9': intervals.add(13); break;
                case '9': case 'add9': intervals.add(14); break;
                case '#9': intervals.add(15); break;
                
                case '11': case 'add11': intervals.add(17); break;
                case '#11': intervals.add(18); break;
                
                case 'b13': intervals.add(20); break;
                case '13': case 'add13': intervals.add(21); break;

                // Combinaciones específicas
                case '7#9': 
                    intervals.add(10); // 7ma menor
                    intervals.add(15); // 9na aumentada
                    break;

                // Extensiones compuestas (Majors)
                case 'maj9':
                    intervals.add(11); // maj7
                    intervals.add(14); // 9
                    break;
                case 'maj11':
                    intervals.add(11);
                    intervals.add(14);
                    intervals.add(17); // 11
                    break;
                case 'maj13':
                    intervals.add(11);
                    intervals.add(14);
                    intervals.add(17);
                    intervals.add(21); // 13
                    break;

                // Acordes disminuidos con séptima
                case 'dim7':
                    intervals.add(9); // 7ma disminuida (equivale a una 6ta mayor, pero teóricamente es bb7)
                    break;
                case 'halfDim':
                    intervals.add(10); // 7ma menor
                    break;
            }
        });

        // Convertimos los intervalos relativos a notas MIDI reales
        let midiNotes = Array.from(intervals).map(i => rootMidi + i);

        // 4. Modificadores de Raíz (Bajos)
        // Agregan la nota fundamental octavada hacia abajo para darle cuerpo al acorde
        if (modifiers.includes('-12')) {
            midiNotes.push(rootMidi - 12);
        }
        if (modifiers.includes('-24')) {
            midiNotes.push(rootMidi - 24);
        }

        return midiNotes;
    }

    drawBasicGrid() {
        this.container.innerHTML = '';
        const width = this.container.clientWidth || 600;
        const height = 400;

        const svg = d3.select('#tonnetz-canvas')
            .append('svg')
            .attr('width', '100%')
            .attr('height', '100%')
            .style('background', '#08080a'); 

        const u = 80; 
        const yUnit = u * Math.sqrt(3);

        const cx = width / 2;
        const cy = height / 2;

        const noteNames = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
        const nodesData = [];

        const colsRange = Math.ceil(width / u) + 2;
        const rowsRange = Math.ceil(height / yUnit) + 2;

        for (let j = -colsRange; j <= colsRange; j++) {
            for (let i = -rowsRange; i <= rowsRange; i++) {
                const xA = cx - j * u;
                const yA = cy + i * yUnit;
                const pitchA = ((i - 7 * j) % 12 + 12) % 12;

                const rawMidiA = this.startMidi + (i - 7 * j);
                const nodeA = {
                    key: `A_${j}_${i}`,
                    type: 'A',
                    x: xA, y: yA,
                    pitch: pitchA,
                    noteName: noteNames[pitchA],
                    midi: Math.max(24, Math.min(108, rawMidiA))
                };
                nodesData.push(nodeA);

                const xB = cx - (j - 0.5) * u;
                const yB = cy + (i + 0.5) * yUnit;
                const pitchB = ((i - 7 * j + 4) % 12 + 12) % 12;

                const rawMidiB = this.startMidi + (i - 7 * j + 4);
                const nodeB = {
                    key: `B_${j}_${i}`,
                    type: 'B',
                    x: xB, y: yB,
                    pitch: pitchB,
                    noteName: noteNames[pitchB],
                    midi: Math.max(24, Math.min(108, rawMidiB))
                };
                nodesData.push(nodeB);
            }
        }

        const visibleNodes = nodesData.filter(n => n.x >= -u && n.x <= width + u && n.y >= -u && n.y <= height + u);

        const triangles = [];
        const threshold = 1.5; 
        const n = visibleNodes.length;

        for (let i = 0; i < n; i++) {
            const n1 = visibleNodes[i];
            for (let j = i + 1; j < n; j++) {
                const n2 = visibleNodes[j];
                const d12 = Math.hypot(n1.x - n2.x, n1.y - n2.y);
                if (Math.abs(d12 - u) > threshold) continue;

                for (let k = j + 1; k < n; k++) {
                    const n3 = visibleNodes[k];
                    const d13 = Math.hypot(n1.x - n3.x, n1.y - n3.y);
                    if (Math.abs(d13 - u) > threshold) continue;

                    const d23 = Math.hypot(n2.x - n3.x, n2.y - n3.y);
                    if (Math.abs(d23 - u) > threshold) continue;

                    let chordType = 'unknown';
                    let rootPitch = n1.pitch;
                    const vertices = [n1, n2, n3];

                    for (let v of vertices) {
                        const root = v.pitch;
                        const otherPitches = vertices.filter(x => x !== v).map(x => (x.pitch - root + 12) % 12);
                        if (otherPitches.includes(4) && otherPitches.includes(7)) {
                            chordType = 'major';
                            rootPitch = root;
                            break;
                        }
                        if (otherPitches.includes(3) && otherPitches.includes(7)) {
                            chordType = 'minor';
                            rootPitch = root;
                            break;
                        }
                    }

                    triangles.push({
                        type: chordType,
                        rootPitch: rootPitch,
                        hue: MusicTheory.getFifthsHue(rootPitch),
                        vertices: vertices,
                        midiNotes: vertices.map(v => v.midi)
                    });
                }
            }
        }

        const faces = svg.selectAll('.tonnetz-face')
            .data(triangles).enter()
            .append('polygon')
            .attr('class', 'tonnetz-face')
            .attr('points', d => d.vertices.map(v => `${v.x},${v.y}`).join(' '))
            .attr('fill', d => d.type === 'major' ? 'rgba(245, 176, 65, 0.02)' : 'rgba(79, 168, 255, 0.02)')
            .attr('stroke', 'rgba(184, 151, 66, 0.15)') 
            .attr('stroke-width', 1.2)
            .style('cursor', 'pointer');

        svg.selectAll('.tonnetz-label')
            .data(triangles).enter()
            .append('text')
            .attr('class', 'tonnetz-label')
            .attr('x', d => (d.vertices[0].x + d.vertices[1].x + d.vertices[2].x) / 3)
            .attr('y', d => (d.vertices[0].y + d.vertices[1].y + d.vertices[2].y) / 3)
            .attr('text-anchor', 'middle')
            .attr('dominant-baseline', 'central')
            .attr('fill', 'rgba(255, 255, 255, 0.3)')
            .style('font-size', '10px')
            .style('font-family', 'monospace')
            .style('pointer-events', 'none')
            .text(d => {
                let root = '';
                const vertices = d.vertices;
                for (let v of vertices) {
                    const otherPitches = vertices.filter(x => x !== v).map(x => (x.pitch - v.pitch + 12) % 12);
                    if (otherPitches.includes(4) && otherPitches.includes(7)) {
                        root = v.noteName;
                        break;
                    }
                    if (otherPitches.includes(3) && otherPitches.includes(7)) {
                        root = v.noteName;
                        break;
                    }
                }
                return d.type === 'minor' ? root.toLowerCase() : root;
            });

        this.findTriangleRoot = (triangle) => {
            const vertices = triangle.vertices;
            for (let v of vertices) {
                const otherPitches = vertices.filter(x => x !== v).map(x => (x.pitch - v.pitch + 12) % 12);
                if (otherPitches.includes(4) && otherPitches.includes(7)) {
                    return v;  
                }
                if (otherPitches.includes(3) && otherPitches.includes(7)) {
                    return v;  
                }
            }
            return vertices[0];  
        }

        faces.on('mousedown', (event, d) => {
            event.preventDefault();
            this.releaseAllActiveElements();
            const triadNotes = d.midiNotes;
            const root = this.findTriangleRoot(d);
            
            // CORRECCIÓN: Pasar el chordType correcto para construir la tríada + extensiones adecuadamente
            const chordType = d.type === 'minor' ? 'min' : 'maj';
            const extendedNotes = this.getExtendedNotes(root.midi, this.activeModifiers, chordType);

            const allNotes = [...new Set([...triadNotes, ...extendedNotes])];

            allNotes.forEach(midi => {
                this.bus.emit('noteOn', { midi, velocity: 80 });
            });

            const triangleKey = d.vertices.map(v => v.key).join('_');
            this.activeElementNotes.set(triangleKey, allNotes);
        });

        faces.on('mouseup', (event, d) => {
            const triangleKey = d.vertices.map(v => v.key).join('_');
            const notesToOff = this.activeElementNotes.get(triangleKey) || d.midiNotes;
            notesToOff.forEach(midi => this.bus.emit('noteOff', { midi }));
            this.activeElementNotes.delete(triangleKey);
        });

        faces.on('mouseleave', (event, d) => {
            if (event.buttons === 1) {
                const triangleKey = d.vertices.map(v => v.key).join('_');
                const notesToOff = this.activeElementNotes.get(triangleKey) || d.midiNotes;
                notesToOff.forEach(midi => this.bus.emit('noteOff', { midi }));
                this.activeElementNotes.delete(triangleKey);
            }
        });

        // CORRECCIÓN: Soporte táctil mejorado calculando también las extensiones
        faces.on('touchstart', (event, d) => {
            event.preventDefault();
            this.currentActiveChord = d;
            
            const root = this.findTriangleRoot(d);
            const chordType = d.type === 'minor' ? 'min' : 'maj';
            const extendedNotes = this.getExtendedNotes(root.midi, this.activeModifiers, chordType);
            const allNotes = [...new Set([...d.midiNotes, ...extendedNotes])];
            
            allNotes.forEach(midi => this.bus.emit('noteOn', { midi, velocity: 80 }));
            const triangleKey = d.vertices.map(v => v.key).join('_');
            this.activeElementNotes.set(triangleKey, allNotes);
        });

        faces.on('touchmove', (event) => {
            event.preventDefault();

            const touch = event.touches[0];
            const target = document.elementFromPoint(touch.clientX, touch.clientY);

            if (target && target.classList.contains('tonnetz-face')) {
                const d = d3.select(target).datum();
                if (this.currentActiveChord && this.currentActiveChord !== d) {
                    
                    // Apagar acorde anterior usando su clave
                    const oldKey = this.currentActiveChord.vertices.map(v => v.key).join('_');
                    const notesToOff = this.activeElementNotes.get(oldKey) || this.currentActiveChord.midiNotes;
                    notesToOff.forEach(midi => this.bus.emit('noteOff', { midi }));
                    this.activeElementNotes.delete(oldKey);

                    // Encender nuevo acorde con extensiones
                    const root = this.findTriangleRoot(d);
                    const chordType = d.type === 'minor' ? 'min' : 'maj';
                    const extendedNotes = this.getExtendedNotes(root.midi, this.activeModifiers, chordType);
                    const allNotes = [...new Set([...d.midiNotes, ...extendedNotes])];

                    allNotes.forEach(midi => this.bus.emit('noteOn', { midi, velocity: 80 }));
                    
                    const newKey = d.vertices.map(v => v.key).join('_');
                    this.activeElementNotes.set(newKey, allNotes);
                    
                    this.currentActiveChord = d;
                }
            }
        });

        faces.on('touchend', (event, d) => {
            event.preventDefault();
            const triangleKey = d.vertices.map(v => v.key).join('_');
            const notesToOff = this.activeElementNotes.get(triangleKey) || d.midiNotes;
            notesToOff.forEach(midi => this.bus.emit('noteOff', { midi }));
            this.activeElementNotes.delete(triangleKey);
            this.currentActiveChord = null;
        });

        const nodes = svg.selectAll('.tonnetz-node')
            .data(visibleNodes).enter()
            .append('g')
            .attr('class', 'tonnetz-node')
            .attr('transform', d => `translate(${d.x}, ${d.y})`)
            .style('cursor', 'pointer');

        nodes.append('circle')
            .attr('r', this.radius - 4)
            .attr('fill', '#121214')
            .attr('stroke', '#b89742') 
            .attr('stroke-width', 1.5);

        nodes.append('text')
            .text(d => d.noteName)
            .attr('text-anchor', 'middle')
            .attr('dy', 4)
            .attr('fill', '#ffffff')
            .style('font-size', '10px')
            .style('font-weight', '600')
            .style('pointer-events', 'none');

        this.midiToNodeMap.clear();
        nodes.each((d, i, n) => this.midiToNodeMap.set(d.midi, d3.select(n[i])));

        // CORRECCIÓN: Nodos individuales disparan solo su propia nota, sin invocar getExtendedNotes
        nodes.on('mousedown', (event, d) => {
            event.preventDefault();
            event.stopPropagation();
            this.releaseAllActiveElements();
            this.bus.emit('noteOn', { midi: d.midi, velocity: 80 });
            this.activeElementNotes.set(d.key, [d.midi]);
        });

        nodes.on('mouseup', (event, d) => {
            const notesToOff = this.activeElementNotes.get(d.key) || [d.midi];
            notesToOff.forEach(midi => this.bus.emit('noteOff', { midi }));
            this.activeElementNotes.delete(d.key);
        });

        nodes.on('mouseleave', (event, d) => {
            if (event.buttons === 1) {
                const notesToOff = this.activeElementNotes.get(d.key) || [d.midi];
                notesToOff.forEach(midi => this.bus.emit('noteOff', { midi }));
                this.activeElementNotes.delete(d.key);
            }
        });
        
        // CORRECCIÓN: Los eventos touch de nodos ahora guardan el estado apropiadamente si es necesario 
        // (aunque noteOn/noteOff directos también funcionan bien aquí por diseño)
        nodes.on('touchstart', (event, d) => {
            event.preventDefault();
            this.bus.emit('noteOn', { midi: d.midi, velocity: 100 });
            this.activeElementNotes.set(d.key, [d.midi]);
        });

        nodes.on('touchend', (event, d) => {
            event.preventDefault();
            const notesToOff = this.activeElementNotes.get(d.key) || [d.midi];
            notesToOff.forEach(midi => this.bus.emit('noteOff', { midi }));
            this.activeElementNotes.delete(d.key);
        });

        this.clearHighlights();
    }

    isFaceInProgression(d) {
        if (!this.progressionTriads || this.progressionTriads.length === 0) return false;
        const facePitches = d.vertices.map(v => v.pitch);
        return this.progressionTriads.some(triad => facePitches.every(p => triad.has(p)));
    }

    highlightTriangles(activeMidiNotes) {
        const activePitches = new Set(Array.from(activeMidiNotes).map(m => m % 12));

        d3.selectAll('.tonnetz-face')
            .interrupt()
            .attr('fill', d => {
                const hue = d.hue ?? MusicTheory.getFifthsHue(d.rootPitch ?? 0);
                const allActive = d.vertices.every(v => activePitches.has(v.pitch));
                if (allActive) {
                    return `hsla(${hue}, 88%, 56%, 0.48)`;
                }
                if (this.isFaceInProgression(d)) {
                    return `hsla(${hue}, 80%, 50%, 0.22)`;
                }
                return `hsla(${hue}, 65%, 45%, 0.055)`;
            })
            .attr('stroke', d => {
                const hue = d.hue ?? MusicTheory.getFifthsHue(d.rootPitch ?? 0);
                const allActive = d.vertices.every(v => activePitches.has(v.pitch));
                if (allActive) return '#ffffff';
                return this.isFaceInProgression(d)
                    ? `hsla(${hue}, 88%, 66%, 0.72)`
                    : `hsla(${hue}, 60%, 52%, 0.18)`;
            })
            .attr('stroke-width', d => {
                const allActive = d.vertices.every(v => activePitches.has(v.pitch));
                if (allActive) return 2.2;
                return this.isFaceInProgression(d) ? 1.8 : 1.1;
            });

        d3.selectAll('.tonnetz-node circle')
            .interrupt()
            .attr('fill', d => {
                const hue = MusicTheory.getFifthsHue(d.pitch);
                if (activePitches.has(d.pitch)) return `hsl(${hue}, 90%, 62%)`;
                return this.progressionPitches.has(d.pitch)
                    ? `hsla(${hue}, 72%, 26%, 0.94)`
                    : `hsla(${hue}, 50%, 13%, 0.9)`;
            })
            .attr('stroke', d => {
                const hue = MusicTheory.getFifthsHue(d.pitch);
                if (activePitches.has(d.pitch)) return '#ffffff';
                return this.progressionPitches.has(d.pitch)
                    ? `hsl(${hue}, 90%, 68%)`
                    : `hsla(${hue}, 70%, 54%, 0.58)`;
            })
            .attr('stroke-width', d => {
                if (activePitches.has(d.pitch)) return 2.5;
                return this.progressionPitches.has(d.pitch) ? 2.3 : 1.5;
            })
            .attr('r', d => activePitches.has(d.pitch) ? this.radius - 1 : this.radius - 4);

        d3.selectAll('.tonnetz-node text')
            .interrupt()
            .attr('fill', d => activePitches.has(d.pitch) ? '#08090d' : '#f3f5fa');
    }

    clearHighlights() {
        d3.selectAll('.tonnetz-face')
            .interrupt()
            .attr('fill', d => {
                const hue = d.hue ?? MusicTheory.getFifthsHue(d.rootPitch ?? 0);
                return this.isFaceInProgression(d)
                    ? `hsla(${hue}, 80%, 50%, 0.22)`
                    : `hsla(${hue}, 65%, 45%, 0.055)`;
            })
            .attr('stroke', d => {
                const hue = d.hue ?? MusicTheory.getFifthsHue(d.rootPitch ?? 0);
                return this.isFaceInProgression(d)
                    ? `hsla(${hue}, 88%, 66%, 0.72)`
                    : `hsla(${hue}, 60%, 52%, 0.18)`;
            })
            .attr('stroke-width', d => this.isFaceInProgression(d) ? 1.8 : 1.1);

        d3.selectAll('.tonnetz-node circle')
            .interrupt()
            .attr('fill', d => {
                const hue = MusicTheory.getFifthsHue(d.pitch);
                return this.progressionPitches.has(d.pitch)
                    ? `hsla(${hue}, 72%, 26%, 0.94)`
                    : `hsla(${hue}, 50%, 13%, 0.9)`;
            })
            .attr('stroke', d => {
                const hue = MusicTheory.getFifthsHue(d.pitch);
                return this.progressionPitches.has(d.pitch)
                    ? `hsl(${hue}, 90%, 68%)`
                    : `hsla(${hue}, 70%, 54%, 0.58)`;
            })
            .attr('stroke-width', d => this.progressionPitches.has(d.pitch) ? 2.3 : 1.5)
            .attr('r', this.radius - 4);

        d3.selectAll('.tonnetz-node text')
            .interrupt()
            .attr('fill', '#f3f5fa');
    }
}