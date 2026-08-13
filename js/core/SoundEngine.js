class SoundEngine {
    constructor(bus) {
        this.bus = bus;
        // Creamos un sintetizador polifónico básico y lo conectamos a los altavoces
        this.synth = new Tone.PolySynth(Tone.Synth).toDestination();
        this.synth.set({
            envelope: {
                attack: 0.02, // 20ms de ataque para evitar el "pop" y dar espacio al audio
                decay: 0.1,
                sustain: 0.3,
                release: 0.8
            }
        });
        this.audioStarted = false;
        this.muted = false; // Estado de silencio de Tone.Destination

        // Registro para rastrear y liberar notas MIDI activas limpiamente
        this.activeMidiNotes = new Map();

        this.attachEvents();
        this.initDOM();
    }

    initDOM() {
        const selectSynthType = document.getElementById('select-synth-type');
        if (selectSynthType) {
            selectSynthType.addEventListener('change', (e) => {
                this.bus.emit('synthTypeChanged', e.target.value);
            });
        }

        const btnToggleAudio = document.getElementById('btn-toggle-audio');
        if (btnToggleAudio) {
            btnToggleAudio.addEventListener('click', async () => {
                this.muted = !this.muted;
                Tone.Destination.mute = this.muted;

                this.bus.emit('audioMuted', this.muted);

                // Liberar todas las notas para detener sonidos colgados inmediatamente
                if (this.synth) {
                    try { this.synth.releaseAll(); } catch (e) { }
                }

                if (this.muted) {
                    btnToggleAudio.textContent = "AUDIO: OFF";
                    btnToggleAudio.style.background = "#555";
                    btnToggleAudio.style.borderColor = "#444";
                } else {
                    btnToggleAudio.textContent = "AUDIO: ON";
                    btnToggleAudio.style.background = "#254099";
                    btnToggleAudio.style.borderColor = "#3a5cce";

                    // Asegurar que el contexto de audio esté activo
                    if (Tone.context.state !== 'running') {
                        await Tone.start();
                        this.audioStarted = true;
                    }

                    // Reset total y limpio del sintetizador para eliminar cualquier saturación o canal colgado
                    const currentType = document.getElementById('select-synth-type')?.value || 'sine';

                    if (this.synth) {
                        try { this.synth.dispose(); } catch (e) { }
                    }
                    this.activeMidiNotes.clear();

                    // 🛠️ INTERCEPCIÓN INTELIGENTE:
                    if (currentType === 'noise' || currentType === 'white' || currentType === 'pink' || currentType === 'brown') {
                        // 1. Si es ruido, creamos un PolySynth compuesto por sintetizadores de ruido nativos
                        this.synth = new Tone.PolySynth(Tone.NoiseSynth).toDestination();

                        // Configuramos el tipo de ruido interno (el valor por defecto de NoiseSynth es 'white')
                        const noiseType = (currentType === 'noise') ? 'white' : currentType;
                        this.synth.set({
                            noise: {
                                type: noiseType
                            }
                        });
                    } else {
                        // 2. Si es una onda tradicional (sine, square, etc.), usamos tu lógica estándar segura
                        this.synth = new Tone.PolySynth(Tone.Synth).toDestination();
                        this.synth.set({
                            oscillator: {
                                type: currentType
                            }
                        });
                    }
                }
                //console.log(`Estado de audio: ${this.muted ? 'Silenciado' : 'Activo y Reseteado'}`);
            });
        }
    }

    attachEvents() {
        // Escuchar cuando se cambia el tipo de sintetizador
        this.bus.on('synthTypeChanged', (type) => {
            this.synth.set({
                oscillator: {
                    type: type
                }
            });
            //console.log(`Tipo de sintetizador cambiado a: ${type}`);
        });

        // Escuchar cuando se presiona una nota
        this.bus.on('noteOn', async (data) => {
            if (!this.audioStarted) {
                await Tone.start();
                this.audioStarted = true;
            }

            const midi = data.midi;
            if (midi === undefined || midi === null) return;

            // 1. Evitar duplicados: Si la nota ya existe, la apagamos antes de encenderla de nuevo
            if (this.activeMidiNotes.has(midi)) {
                const oldFreq = this.activeMidiNotes.get(midi);
                try {
                    this.synth.triggerRelease(oldFreq);
                } catch (e) { }
            }

            // 2. Conversión correcta a nota/frecuencia
            const freq = Tone.Frequency(midi, "midi").toNote();

            try {
                // Disparar el ataque
                this.synth.triggerAttack(freq);
                // Registrar la nota inmediatamente después del disparo
                this.activeMidiNotes.set(midi, freq);
            } catch (e) {
                console.error("Error al disparar nota:", e);
            }
        });

        // Escuchar cuando se suelta la nota
        this.bus.on('noteOff', (data) => {
            const midi = data.midi;
            if (midi === undefined || midi === null) return;

            // ESTA ES LA PARTE CRÍTICA:
            setTimeout(() => {
                if (this.activeMidiNotes.has(midi)) {
                    const freq = this.activeMidiNotes.get(midi);
                    try {
                        this.synth.triggerRelease(freq);
                    } catch (e) { }
                    this.activeMidiNotes.delete(midi);
                }
            }, 10); // 10ms de margen
        });
    }
}
