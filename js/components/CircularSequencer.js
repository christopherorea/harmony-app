class CircularSequencer {
    constructor(bus) {
        this.bus = bus;
        this.container = document.getElementById('circular-sequencer');
        this.steps = 32;
        this.currentStep = 0;
        this.isPlaying = false;
        this.loopInterval = null;
        this.bpm = 90;
        this.stepAssignments = new Map();
        this.currentProgression = [];
        this.activeChordIndex = null; // NUEVO: Acorde seleccionado como "pincel"

        // añadiendo notas sostenidas
        this.activeNotes = new Set();

        this.initDOM();
        this.initEvents();
        this.drawCircle();
    }

    initDOM() {
        this.container.style.position = 'relative';

        const btnPlay = document.getElementById('btn-toggle-circular');
        const bpmInput = document.getElementById('circular-bpm');
        const bpmVal = document.getElementById('circular-bpm-val');
        const stepsInput = document.getElementById('circular-steps');

        if (btnPlay) {
            btnPlay.addEventListener('click', () => {
                if (this.isPlaying) {
                    this.stopLoop();
                    btnPlay.textContent = '▶️ REPRODUCIR';
                } else {
                    this.startLoop();
                    btnPlay.textContent = '⏹ DETENER';
                }
            });
        }

        if (bpmInput) {
            bpmInput.addEventListener('input', () => {
                this.bpm = parseInt(bpmInput.value);
                if (bpmVal) bpmVal.textContent = this.bpm;
                if (this.isPlaying) {
                    this.stopLoop();
                    this.startLoop();
                }
            });
        }

        // NUEVO: Escuchar cambios en la cantidad de pasos
        if (stepsInput) {
            stepsInput.addEventListener('change', (e) => {
                this.steps = parseInt(e.target.value);
                this.stepAssignments.clear(); // Limpiamos al redimensionar
                this.stopLoop();
                if (btnPlay) btnPlay.textContent = '▶️ REPRODUCIR';
                this.drawCircle();
            });
        }
    }

    initEvents() {
        this.bus.on('progressionUpdated', (data) => {
            this.currentProgression = data.mappedChords;
            this.renderChordAssignmentUI();
        });
    }

    drawCircle() {
        this.container.innerHTML = '';

        const svg = d3.select(this.container)
            .append('svg')
            .attr('width', '100%')
            .style('flex', '1 1 auto')
            .style('min-height', '0')
            .attr('viewBox', '0 0 400 400');

        const radius = 160;
        const centerX = 200;
        const centerY = 200;

        for (let i = 0; i < this.steps; i++) {
            const angle = (i / this.steps) * 2 * Math.PI - Math.PI / 2;
            const x = centerX + radius * Math.cos(angle);
            const y = centerY + radius * Math.sin(angle);

            const stepGroup = svg.append('g')
                .attr('transform', `translate(${x}, ${y})`)
                .style('cursor', 'pointer')
                .on('mousedown', () => this.handleStepClick(i))
                .on('mouseenter', (e) => {
                    // Permitir "pintar" arrastrando el clic izquierdo
                    if (e.buttons === 1) this.handleStepClick(i);
                });

            stepGroup.append('circle')
                .attr('class', 'sequencer-step-circle')
                .attr('data-step', i)
                .attr('r', 13)
                .attr('fill', '#333')
                .attr('stroke', '#b89742')
                .attr('stroke-width', 1);

            // NUEVO: Marcador visual especial para el paso 0 (Inicio)
            if (i === 0) {
                stepGroup.append('circle')
                    .attr('r', 18)
                    .attr('fill', 'none')
                    .attr('stroke', '#ffd700')
                    .attr('stroke-width', 1.5)
                    .attr('stroke-dasharray', '2,2')
                    .style('pointer-events', 'none');
            }

            stepGroup.append('text')
                .attr('class', 'sequencer-step-text')
                .attr('data-step-text', i)
                .attr('text-anchor', 'middle')
                .attr('dominant-baseline', 'central')
                .attr('fill', '#ffffff')
                .style('font-size', '10px')
                .style('pointer-events', 'none')
                .text('');
        }
    }

    handleStepClick(stepIndex) {
        if (this.activeChordIndex !== null) {
            const currentAssigned = this.stepAssignments.get(stepIndex);
            const selectedChord = this.currentProgression[this.activeChordIndex];

            // Lógica de ciclo: Staccato -> Sustain -> Borrar
            if (currentAssigned && currentAssigned.chord === selectedChord) {
                if (currentAssigned.type === 'staccato') {
                    // Si ya era staccato, lo pasamos a sustain
                    this.stepAssignments.set(stepIndex, { chord: selectedChord, type: 'sustain' });
                } else {
                    // Si era sustain, lo borramos
                    this.stepAssignments.delete(stepIndex);
                }
            } else {
                // Nuevo acorde, por defecto entra como staccato
                this.stepAssignments.set(stepIndex, { chord: selectedChord, type: 'staccato' });
            }
            this.updateStepVisual(stepIndex);
        }
    }

    renderChordAssignmentUI() {
        let panel = this.container.querySelector('.chord-assignment-panel');
        if (!panel) {
            panel = document.createElement('div');
            panel.className = 'chord-assignment-panel';
            Object.assign(panel.style, {
                position: 'static',
                marginTop: '10px',
                background: '#121214',
                border: '1px solid #b89742',
                padding: '10px',
                color: 'white',
                borderRadius: '8px'
            });
            this.container.appendChild(panel);
        }

        // Interfaz rediseñada como "Paleta de Pincel"
        panel.innerHTML = `  
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <h3 style="margin:0; font-size:14px;">Modo Pincel</h3> 
                <button id="btn-clear-brush" style="background: transparent; border: 1px solid #ff4f4f; color: #ff4f4f; border-radius: 4px; font-size: 10px; cursor: pointer; padding: 2px 6px;">Desactivar</button>
            </div> 
            <div class="chord-options" style="display: flex; flex-wrap: wrap; gap: 5px;">  
                ${this.currentProgression.map((chord, i) => `  
                    <button class="chord-option-btn" data-chord-index="${i}" 
                            style="background: #222; color: #fff; border: 1px solid #4fa8ff; border-radius: 4px; cursor: pointer;">  
                        ${chord.roman} (${chord.chord})  
                    </button>  
                `).join('')}  
            </div>  
            <p class="instruction" style="font-size: 11px; color: #888; margin-top: 6px;">Selecciona un acorde de arriba y luego haz clic (o arrastra) en los círculos para pintarlos.</p> 
        `;

        const buttons = panel.querySelectorAll('.chord-option-btn');

        buttons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                // Resetear estilos de todos los botones
                buttons.forEach(b => {
                    b.style.background = '#222';
                    b.style.color = '#fff';
                });
                // Encender el seleccionado
                e.target.style.background = '#4fa8ff';
                e.target.style.color = '#000';

                this.activeChordIndex = parseInt(e.target.dataset.chordIndex);
            });
        });

        // Botón para soltar el pincel
        panel.querySelector('#btn-clear-brush').addEventListener('click', () => {
            buttons.forEach(b => {
                b.style.background = '#222';
                b.style.color = '#fff';
            });
            this.activeChordIndex = null;
        });
    }

    updateStepVisual(stepIndex) {
        const assignment = this.stepAssignments.get(stepIndex);

        // Definir colores dependiendo del tipo
        const fill = assignment
            ? (assignment.type === 'sustain' ? 'rgba(79, 168, 255, 0.9)' : 'rgba(79, 168, 255, 0.4)')
            : '#333';
        const stroke = assignment ? '#4fa8ff' : '#b89742';

        d3.select(`.sequencer-step-circle[data-step="${stepIndex}"]`)
            .attr('fill', fill)
            .attr('stroke', stroke)
            .attr('stroke-width', 1);

        // Agregar un indicador visual al texto si es sustain
        let label = '';
        if (assignment) {
            label = assignment.chord.roman;
            if (assignment.type === 'sustain') label += '〰️'; // Símbolo de sustain
        }

        d3.select(`.sequencer-step-text[data-step-text="${stepIndex}"]`)
            .text(label);
    }

    turnOffActiveNotes() {
        this.activeNotes.forEach(midi => {
            this.bus.emit('noteOff', { midi });
        });
        this.activeNotes.clear();
    }

    startLoop() {
        if (this.isPlaying) return;
        this.isPlaying = true;

        const tick = () => {
            if (!this.isPlaying) return;
            this.playStep(this.currentStep);
            this.currentStep = (this.currentStep + 1) % this.steps;
        };

        tick();
        const intervalMs = (60 / this.bpm) * 1000 / (this.steps / 4); // Escala el tiempo basado en la subdivisión elegida
        this.loopInterval = setInterval(tick, intervalMs);
    }

    stopLoop() {
        this.isPlaying = false;
        if (this.loopInterval) {
            clearInterval(this.loopInterval);
            this.loopInterval = null;
        }

        // NUEVO: Apagar cualquier nota que haya quedado sostenida
        this.turnOffActiveNotes();

        // Limpiar la iluminación...
        d3.selectAll('.sequencer-step-circle').each((d, i, nodes) => {
            const node = d3.select(nodes[i]);
            const idx = parseInt(node.attr('data-step'));
            const assignment = this.stepAssignments.get(idx);

            // Actualizar usando la nueva lógica de visuales
            const originalFill = assignment
                ? (assignment.type === 'sustain' ? 'rgba(79, 168, 255, 0.9)' : 'rgba(79, 168, 255, 0.4)')
                : '#333';

            node.attr('fill', originalFill);
        });

        this.currentStep = 0;
    }

    playStep(stepIndex) {
        const assignment = this.stepAssignments.get(stepIndex);

        // Si hay un nuevo acorde asignado en este paso, apagamos las notas que venían sonando
        if (assignment) {
            this.turnOffActiveNotes();
        }

        if (assignment) {
            const notes = this.getChordMidiNotes(assignment.chord);

            notes.forEach(midi => {
                this.bus.emit('noteOn', { midi, velocity: 85 });

                if (assignment.type === 'staccato') {
                    // Comportamiento original: se apaga rápido
                    setTimeout(() => {
                        this.bus.emit('noteOff', { midi });
                    }, 150);
                } else {
                    // Comportamiento Sustain: lo guardamos para apagarlo cuando llegue el siguiente acorde
                    this.activeNotes.add(midi);
                }
            });
        }

        this.highlightStep(stepIndex);
    }

    highlightStep(stepIndex) {
        const circle = d3.select(`.sequencer-step-circle[data-step="${stepIndex}"]`);
        const originalFill = this.stepAssignments.has(stepIndex) ? 'rgba(79, 168, 255, 0.4)' : '#333';

        circle
            .transition().duration(20)
            .attr('fill', '#ffffff')
            .transition().duration(150)
            .attr('fill', originalFill);
    }

    getChordMidiNotes(chordObj) {
        const chordName = chordObj.chord;
        const parts = chordName.split(' ');
        let root = parts[0];
        let type = 'maj';
        if (parts[1]?.toLowerCase().includes('min')) type = 'min';
        else if (parts[1]?.toLowerCase().includes('dim')) type = 'dim';

        const noteMap = {
            'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'Eb': 3, 'E': 4,
            'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'Ab': 8, 'A': 9, 'Bb': 10, 'B': 11
        };
        const baseMidi = 48 + (noteMap[root] ?? 0);
        let intervals = type === 'min' ? [0, 3, 7] : type === 'dim' ? [0, 3, 6] : [0, 4, 7];
        return intervals.map(i => baseMidi + i);
    }

    // Agrega este método en CircularSequencer
    exportToStrudel() {
        let strudelPattern = [];

        // Recorremos los 32 pasos (o los que tengas configurados)
        for (let i = 0; i < this.steps; i++) {
            const assignment = this.stepAssignments.get(i);

            if (assignment) {
                // Obtenemos los números MIDI del acorde y los traducimos
                const midiNotes = this.getChordMidiNotes(assignment.chord);
                const strudelNotes = midiNotes.map(midi => this.midiToStrudel(midi));

                // Si es staccato, lo agrupamos como acorde. Si es sustain, podríamos añadirle un modificador o dejarlo igual.
                const chordString = `[${strudelNotes.join(', ')}]`;
                strudelPattern.push(chordString);
            } else {
                // Si el paso está vacío, agregamos un silencio de Strudel (~)
                strudelPattern.push('~');
            }
        }

        // Unimos todo el patrón
        const finalSequence = strudelPattern.join(' ');

        // Emitimos el evento para que Strudel lo cache
        this.bus.emit('injectToEditor', `s("sine")\n  .note("${finalSequence}")\n  .cpm(${this.bpm})`);
    }

    // Y un helper rápido que necesitas en CircularSequencer (copiado del que hicimos arriba):
    midiToStrudel(midi) {
        const notes = ['c', 'cs', 'd', 'ds', 'e', 'f', 'fs', 'g', 'gs', 'a', 'as', 'b']; // A Strudel le gustan las 's' para sostenidos en acordes
        const octave = Math.floor(midi / 12) - 1;
        return `${notes[midi % 12]}${octave}`;
    }
}