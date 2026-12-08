class SoundEngine {
    constructor(bus) {
        this.bus = bus;
        this.audioStarted = false;
        this.muted = false;
        this.synthType = 'sine';
        this.params = {
            attack: 0.02,
            decay: 0.1,
            sustain: 0.3,
            release: 0.8,
            filterCutoff: 4000,
            filterQ: 1,
            reverb: 0.2,
            delay: 0.1
        };

        // Cadena de audio: Synth -> Filtro -> Delay -> Reverb -> Limitador -> Destino
        this.limiter = new Tone.Limiter(-1).toDestination();
        this.reverbNode = new Tone.Reverb({
            decay: 3.8,
            preDelay: 0.02,
            wet: this.params.reverb
        }).connect(this.limiter);
        this.delayNode = new Tone.FeedbackDelay({
            delayTime: '8n.',
            feedback: 0.35,
            wet: this.params.delay
        }).connect(this.reverbNode);
        this.filter = new Tone.Filter({
            frequency: this.params.filterCutoff,
            type: 'lowpass',
            Q: this.params.filterQ
        }).connect(this.delayNode);

        this.synth = null;
        this.activeMidiNotes = new Map();
        this.pendingNoteOffs = new Set();
        this.startPromise = null;
        this.maxVoices = 16;
        this.createSynth(this.synthType);

        this.attachEvents();
        this.initDOM();
    }

    isNoiseType(type) {
        return type === 'noise' || type === 'white' || type === 'pink' || type === 'brown';
    }

    releaseAllVoices() {
        if (!this.synth) return;
        try {
            if (typeof this.synth.releaseAll === 'function') {
                this.synth.releaseAll();
            } else {
                this.synth.triggerRelease(Tone.now() + 0.01);
            }
        } catch (e) { }
    }

    isSpecialVoiceType(type) {
        return type === 'fm' || type === 'am';
    }

    createSynth(type) {
        if (this.synth) {
            this.releaseAllVoices();
            try { this.synth.dispose(); } catch (e) { }
        }
        this.activeMidiNotes.clear();
        this.synthType = type || 'sine';

        const envConfig = {
            attack: this.params.attack,
            decay: this.params.decay,
            sustain: this.params.sustain,
            release: this.params.release
        };

        if (this.isNoiseType(this.synthType)) {
            const noiseType = this.synthType === 'noise' ? 'white' : this.synthType;
            this.synth = new Tone.NoiseSynth({
                volume: -14,
                noise: { type: noiseType },
                envelope: envConfig
            }).connect(this.filter);
        } else if (this.synthType === 'fm') {
            this.synth = new Tone.PolySynth(Tone.FMSynth, { maxPolyphony: this.maxVoices }).connect(this.filter);
            this.synth.set({
                volume: -11,
                harmonicity: 2,
                modulationIndex: 3.5,
                oscillator: { type: 'sine' },
                modulation: { type: 'triangle' },
                envelope: envConfig
            });
        } else if (this.synthType === 'am') {
            this.synth = new Tone.PolySynth(Tone.AMSynth, { maxPolyphony: this.maxVoices }).connect(this.filter);
            this.synth.set({
                volume: -10,
                harmonicity: 1.5,
                oscillator: { type: 'triangle' },
                modulation: { type: 'sine' },
                envelope: envConfig
            });
        } else {
            this.synth = new Tone.PolySynth(Tone.Synth, { maxPolyphony: this.maxVoices }).connect(this.filter);
            this.synth.set({
                volume: -10,
                oscillator: { type: this.synthType },
                envelope: envConfig
            });
        }
    }

    applyParams(partial = {}) {
        Object.assign(this.params, partial);

        if (this.synth) {
            this.synth.set({
                envelope: {
                    attack: this.params.attack,
                    decay: this.params.decay,
                    sustain: this.params.sustain,
                    release: this.params.release
                }
            });
        }

        if (this.filter) {
            this.filter.frequency.value = this.params.filterCutoff;
            this.filter.Q.value = this.params.filterQ;
        }

        if (this.reverbNode) {
            this.reverbNode.wet.value = Math.max(0, Math.min(0.9, this.params.reverb ?? 0));
        }

        if (this.delayNode) {
            this.delayNode.wet.value = Math.max(0, Math.min(0.75, this.params.delay ?? 0));
        }
    }

    getState() {
        return {
            type: this.synthType,
            ...this.params
        };
    }

    syncDOMControls() {
        const selectSynthType = document.getElementById('select-synth-type');
        if (selectSynthType) selectSynthType.value = this.synthType;

        const bindings = [
            ['synth-attack', 'synth-attack-val', this.params.attack, (v) => `${Number(v).toFixed(2)}s`],
            ['synth-decay', 'synth-decay-val', this.params.decay, (v) => `${Number(v).toFixed(2)}s`],
            ['synth-sustain', 'synth-sustain-val', this.params.sustain, (v) => Number(v).toFixed(2)],
            ['synth-release', 'synth-release-val', this.params.release, (v) => `${Number(v).toFixed(2)}s`],
            ['synth-cutoff', 'synth-cutoff-val', this.params.filterCutoff, (v) => `${Math.round(v)} Hz`],
            ['synth-q', 'synth-q-val', this.params.filterQ, (v) => Number(v).toFixed(1)],
            ['synth-reverb', 'synth-reverb-val', this.params.reverb, (v) => `${Math.round(v * 100)}%`],
            ['synth-delay', 'synth-delay-val', this.params.delay, (v) => `${Math.round(v * 100)}%`]
        ];

        bindings.forEach(([inputId, valId, value, fmt]) => {
            const input = document.getElementById(inputId);
            const label = document.getElementById(valId);
            if (input) input.value = value;
            if (label) label.textContent = fmt(value);
        });
    }

    initDOM() {
        const selectSynthType = document.getElementById('select-synth-type');
        if (selectSynthType) {
            selectSynthType.addEventListener('change', (e) => {
                this.bus.emit('synthTypeChanged', e.target.value);
            });
        }

        const sliderMap = [
            ['synth-attack', 'attack', (v) => `${Number(v).toFixed(2)}s`, 'synth-attack-val'],
            ['synth-decay', 'decay', (v) => `${Number(v).toFixed(2)}s`, 'synth-decay-val'],
            ['synth-sustain', 'sustain', (v) => Number(v).toFixed(2), 'synth-sustain-val'],
            ['synth-release', 'release', (v) => `${Number(v).toFixed(2)}s`, 'synth-release-val'],
            ['synth-cutoff', 'filterCutoff', (v) => `${Math.round(v)} Hz`, 'synth-cutoff-val'],
            ['synth-q', 'filterQ', (v) => Number(v).toFixed(1), 'synth-q-val'],
            ['synth-reverb', 'reverb', (v) => `${Math.round(v * 100)}%`, 'synth-reverb-val'],
            ['synth-delay', 'delay', (v) => `${Math.round(v * 100)}%`, 'synth-delay-val']
        ];

        sliderMap.forEach(([id, paramKey, fmt, labelId]) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                const label = document.getElementById(labelId);
                if (label) label.textContent = fmt(val);
                this.bus.emit('synthParamsChanged', { [paramKey]: val });
            });
        });

        const btnPanic = document.getElementById('btn-panic');
        if (btnPanic) {
            btnPanic.addEventListener('click', () => this.bus.emit('panic'));
        }

        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.bus.emit('panic');
            }
        });

        const btnToggleAudio = document.getElementById('btn-toggle-audio');
        if (btnToggleAudio) {
            btnToggleAudio.addEventListener('click', async () => {
                this.muted = !this.muted;
                Tone.Destination.mute = this.muted;

                this.bus.emit('audioMuted', this.muted);

                this.releaseAllVoices();

                if (this.muted) {
                    btnToggleAudio.textContent = "AUDIO: OFF";
                    btnToggleAudio.style.background = "#555";
                    btnToggleAudio.style.borderColor = "#444";
                } else {
                    btnToggleAudio.textContent = "AUDIO: ON";
                    btnToggleAudio.style.background = "#254099";
                    btnToggleAudio.style.borderColor = "#3a5cce";

                    if (Tone.context.state !== 'running') {
                        await Tone.start();
                        this.audioStarted = true;
                    }

                    const currentType = document.getElementById('select-synth-type')?.value || this.synthType;
                    this.createSynth(currentType);
                }
            });
        }
    }

    attachEvents() {
        this.bus.on('synthTypeChanged', (type) => {
            const rebuildNeeded = this.isNoiseType(this.synthType) !== this.isNoiseType(type)
                || this.isNoiseType(type)
                || this.isSpecialVoiceType(this.synthType)
                || this.isSpecialVoiceType(type);
            if (rebuildNeeded) {
                this.createSynth(type);
            } else {
                this.synthType = type;
                this.synth.set({ oscillator: { type } });
            }
            this.syncDOMControls();
        });

        this.bus.on('synthParamsChanged', (partial) => {
            this.applyParams(partial);
            this.syncDOMControls();
        });

        this.bus.on('panic', () => {
            this.pendingNoteOffs.clear();
            this.activeMidiNotes.forEach((entry) => {
                if (!this.isNoiseType(this.synthType)) {
                    try { this.synth.triggerRelease(entry.freq, Tone.now() + 0.01); } catch (e) { }
                }
            });
            this.activeMidiNotes.clear();
            this.releaseAllVoices();
        });

        window.addEventListener('blur', () => {
            this.bus.emit('panic');
        });

        this.bus.on('noteOn', async (data) => {
            if (this.muted) return;

            const midi = data.midi;
            if (midi === undefined || midi === null) return;
            this.pendingNoteOffs.delete(midi);

            if (!this.audioStarted) {
                if (!this.startPromise) {
                    this.startPromise = Tone.start().then(() => {
                        this.audioStarted = true;
                    }).finally(() => {
                        this.startPromise = null;
                    });
                }
                await this.startPromise;
                // Si el usuario soltó la tecla mientras arrancaba Tone.start(), no disparar
                if (this.pendingNoteOffs.delete(midi)) return;
            }

            if (this.activeMidiNotes.has(midi)) {
                const oldEntry = this.activeMidiNotes.get(midi);
                try {
                    const releaseAt = Math.max(Tone.now(), oldEntry.time + 0.01);
                    if (this.isNoiseType(this.synthType)) {
                        this.synth.triggerRelease(releaseAt);
                    } else {
                        this.synth.triggerRelease(oldEntry.freq, releaseAt);
                    }
                } catch (e) { }
                this.activeMidiNotes.delete(midi);
            } else if (!this.isNoiseType(this.synthType) && this.activeMidiNotes.size >= this.maxVoices) {
                // Liberar la voz más antigua para evitar saturar el PolySynth
                const oldest = this.activeMidiNotes.entries().next().value;
                if (oldest) {
                    try { this.synth.triggerRelease(oldest[1].freq, Math.max(Tone.now(), oldest[1].time + 0.01)); } catch (e) { }
                    this.activeMidiNotes.delete(oldest[0]);
                }
            }

            const freq = Tone.Frequency(midi, "midi").toNote();
            const velocity = Math.max(0.05, Math.min(1, (data.velocity ?? 100) / 127));
            const now = Tone.now();

            try {
                if (this.isNoiseType(this.synthType)) {
                    this.synth.triggerAttack(now, velocity);
                } else {
                    this.synth.triggerAttack(freq, now, velocity);
                }
                this.activeMidiNotes.set(midi, { freq, time: now });
            } catch (e) {
                console.error("Error al disparar nota:", e);
            }
        });

        this.bus.on('noteOff', (data) => {
            const midi = data.midi;
            if (midi === undefined || midi === null) return;

            if (!this.activeMidiNotes.has(midi)) {
                this.pendingNoteOffs.add(midi);
                return;
            }

            const entry = this.activeMidiNotes.get(midi);
            this.activeMidiNotes.delete(midi);
            try {
                const releaseAt = Math.max(Tone.now(), entry.time + 0.02);
                if (this.isNoiseType(this.synthType)) {
                    if (this.activeMidiNotes.size === 0) {
                        this.synth.triggerRelease(releaseAt);
                    }
                } else {
                    this.synth.triggerRelease(entry.freq, releaseAt);
                }
            } catch (e) { }
        });
    }
}
