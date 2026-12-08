class MelodyLooper {
    constructor(bus, progressionManager) {
        this.bus = bus;
        this.pm = progressionManager;
        this.isRecording = false;
        this.isMuted = false;
        this.events = []; // [{ step16, midi, velocity, durSteps }]
        this.pendingRecord = new Map(); // midi -> startStep16
        this.activePlaybackNotes = new Map(); // midi -> endStep16
        this.currentStep16 = 0;
        this.isTransportPlaying = false;

        this.initDOM();
        this.attachEvents();
    }

    initDOM() {
        const btnRec = document.getElementById('btn-melody-rec');
        const btnMute = document.getElementById('btn-melody-mute');
        const btnClear = document.getElementById('btn-melody-clear');

        btnRec?.addEventListener('click', () => {
            this.isRecording = !this.isRecording;
            btnRec.classList.toggle('armed', this.isRecording);
            btnRec.textContent = this.isRecording ? '⏺ Grabando...' : '⏺ Melodía';
            if (this.isRecording && !this.isTransportPlaying) {
                this.pm?.startLoop();
            }
            if (!this.isRecording) {
                this.pendingRecord.clear();
            }
        });

        btnMute?.addEventListener('click', () => {
            this.isMuted = !this.isMuted;
            btnMute.classList.toggle('active', this.isMuted);
            btnMute.textContent = this.isMuted ? '🔇' : '🔊';
            if (this.isMuted) this.releasePlaybackNotes();
        });

        btnClear?.addEventListener('click', () => {
            this.events = [];
            this.pendingRecord.clear();
            this.releasePlaybackNotes();
            this.updateCountUI();
            this.bus.emit('melodyUpdated', this.getState());
        });
    }

    attachEvents() {
        this.bus.on('transportStateChanged', ({ isPlaying }) => {
            this.isTransportPlaying = isPlaying;
            if (!isPlaying) {
                this.releasePlaybackNotes();
                this.currentStep16 = 0;
                this.pendingRecord.clear();
            }
        });

        this.bus.on('panic', () => {
            this.isRecording = false;
            const btnRec = document.getElementById('btn-melody-rec');
            if (btnRec) {
                btnRec.classList.remove('armed');
                btnRec.textContent = '⏺ Melodía';
            }
            this.pendingRecord.clear();
            this.releasePlaybackNotes();
        });

        this.bus.on('transportTick', ({ step16, time }) => {
            const total = Math.max(16, this.pm?.getTotalLoopSteps16?.() || 16);
            const pos = step16 % total;
            this.currentStep16 = pos;

            // Apagar notas de melodía que terminan en este paso
            for (const [midi, endStep] of this.activePlaybackNotes.entries()) {
                if (pos === endStep) {
                    this.bus.emit('leadOff', { midi, time });
                    this.activePlaybackNotes.delete(midi);
                }
            }

            if (this.isMuted || this.events.length === 0) return;

            this.events.forEach(ev => {
                if ((ev.step16 % total) === pos) {
                    this.bus.emit('leadOn', { midi: ev.midi, velocity: ev.velocity, time });
                    const endStep = (pos + Math.max(1, ev.durSteps || 2)) % total;
                    this.activePlaybackNotes.set(ev.midi, endStep);
                }
            });
        });

        this.bus.on('noteOn', (data) => {
            if (!this.isRecording || !this.isTransportPlaying || !data?.sourceIsLive) return;
            const total = Math.max(16, this.pm?.getTotalLoopSteps16?.() || 16);
            this.pendingRecord.set(data.midi, {
                step16: this.currentStep16 % total,
                velocity: data.velocity || 95,
                absStep: this.currentStep16
            });
        });

        this.bus.on('noteOff', (data) => {
            if (!this.isRecording || !this.pendingRecord.has(data?.midi)) return;
            const start = this.pendingRecord.get(data.midi);
            this.pendingRecord.delete(data.midi);
            const durSteps = Math.max(1, Math.min(16, (this.currentStep16 - start.absStep + 16) % 16 || 2));
            this.events.push({
                step16: start.step16,
                midi: data.midi,
                velocity: start.velocity,
                durSteps
            });
            this.updateCountUI();
            this.bus.emit('melodyUpdated', this.getState());
        });
    }

    releasePlaybackNotes() {
        for (const midi of this.activePlaybackNotes.keys()) {
            this.bus.emit('leadOff', { midi });
        }
        this.activePlaybackNotes.clear();
    }

    updateCountUI() {
        const el = document.getElementById('melody-count');
        if (el) el.textContent = `${this.events.length} notas`;
    }

    getState() {
        return {
            isMuted: this.isMuted,
            events: this.events.map(e => ({ ...e }))
        };
    }

    setState(state) {
        if (!state) return;
        this.isMuted = !!state.isMuted;
        this.events = Array.isArray(state.events) ? state.events.map(e => ({ ...e })) : [];
        const btnMute = document.getElementById('btn-melody-mute');
        if (btnMute) {
            btnMute.classList.toggle('active', this.isMuted);
            btnMute.textContent = this.isMuted ? '🔇' : '🔊';
        }
        this.updateCountUI();
    }
}
