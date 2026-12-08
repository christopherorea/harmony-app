class TransportEngine {
    constructor(bus) {
        this.bus = bus;
        this.isPlaying = false;
        this.bpm = 90;
        this.timeSignature = '4/4';
        this.swing = 0;
        this.step16 = 0;
        this.repeatEventId = null;
        this.startedAudio = false;

        this.initDOM();
        this.attachEvents();
    }

    initDOM() {
        const bpmInput = document.getElementById('loop-bpm');
        if (bpmInput) {
            this.bpm = parseInt(bpmInput.value, 10) || 90;
            Tone.Transport.bpm.value = this.bpm;
            bpmInput.addEventListener('input', (e) => {
                this.setBpm(parseInt(e.target.value, 10) || 90);
            });
        }

        const sigSelect = document.getElementById('select-timesig');
        if (sigSelect) {
            sigSelect.addEventListener('change', (e) => {
                this.setTimeSignature(e.target.value);
            });
        }

        const swingInput = document.getElementById('transport-swing');
        const swingVal = document.getElementById('swing-val');
        if (swingInput) {
            swingInput.addEventListener('input', (e) => {
                const pct = parseInt(e.target.value, 10) || 0;
                if (swingVal) swingVal.textContent = `${pct}%`;
                this.setSwing(pct);
            });
        }
    }

    attachEvents() {
        this.bus.on('panic', () => this.stop());
        this.bus.on('audioMuted', (muted) => {
            if (muted) this.stop();
        });
    }

    setBpm(bpm) {
        this.bpm = Math.max(40, Math.min(200, bpm || 90));
        Tone.Transport.bpm.value = this.bpm;
        const bpmInput = document.getElementById('loop-bpm');
        const bpmVal = document.getElementById('bpm-val');
        if (bpmInput) bpmInput.value = this.bpm;
        if (bpmVal) bpmVal.textContent = this.bpm;
    }

    setTimeSignature(sig) {
        this.timeSignature = sig || '4/4';
        const map = { '4/4': [4, 4], '3/4': [3, 4], '6/8': [6, 8] };
        Tone.Transport.timeSignature = map[this.timeSignature] || [4, 4];
        const sigSelect = document.getElementById('select-timesig');
        if (sigSelect) sigSelect.value = this.timeSignature;
        this.bus.emit('transportConfigChanged', this.getState());
    }

    setSwing(pct) {
        this.swing = Math.max(0, Math.min(60, pct || 0));
        Tone.Transport.swing = this.swing / 100;
        Tone.Transport.swingSubdivision = '16n';
        const swingInput = document.getElementById('transport-swing');
        const swingVal = document.getElementById('swing-val');
        if (swingInput) swingInput.value = this.swing;
        if (swingVal) swingVal.textContent = `${this.swing}%`;
        this.bus.emit('transportConfigChanged', this.getState());
    }

    getStepsPerBar() {
        if (this.timeSignature === '3/4') return 12;
        if (this.timeSignature === '6/8') return 12;
        return 16;
    }

    async start(source = 'master') {
        if (this.isPlaying) return;
        if (!this.startedAudio) {
            await Tone.start();
            this.startedAudio = true;
        }
        Tone.Transport.bpm.value = this.bpm;
        Tone.Transport.swing = this.swing / 100;
        Tone.Transport.swingSubdivision = '16n';

        this.step16 = 0;
        this.isPlaying = true;

        if (this.repeatEventId !== null) {
            Tone.Transport.clear(this.repeatEventId);
        }

        this.repeatEventId = Tone.Transport.scheduleRepeat((time) => {
            const currentStep = this.step16;
            this.bus.emit('transportTick', { step16: currentStep, time });
            this.step16++;
        }, '16n');

        Tone.Transport.start('+0.02');
        this.bus.emit('transportStateChanged', { isPlaying: true, source });
    }

    stop() {
        if (!this.isPlaying && this.repeatEventId === null) return;
        this.isPlaying = false;
        if (this.repeatEventId !== null) {
            Tone.Transport.clear(this.repeatEventId);
            this.repeatEventId = null;
        }
        Tone.Transport.stop();
        Tone.Transport.position = 0;
        this.step16 = 0;
        this.bus.emit('transportStateChanged', { isPlaying: false });
    }

    getState() {
        return {
            bpm: this.bpm,
            timeSignature: this.timeSignature,
            swing: this.swing
        };
    }

    setState(state) {
        if (!state) return;
        if (typeof state.bpm === 'number') this.setBpm(state.bpm);
        if (state.timeSignature) this.setTimeSignature(state.timeSignature);
        if (typeof state.swing === 'number') this.setSwing(state.swing);
    }
}
