class ReferencePlayer {
    constructor() {
        this.audio = new Audio();
        this.loopIn = null;
        this.loopOut = null;
        this.loopActive = false;
        this.objectUrl = null;

        this.initDOM();
    }

    initDOM() {
        const toggleBtn = document.getElementById('btn-toggle-reference');
        const deck = document.getElementById('reference-deck');
        const fileInput = document.getElementById('ref-file-input');
        const btnLoad = document.getElementById('btn-ref-load');
        const btnPlay = document.getElementById('btn-ref-play');
        const btnIn = document.getElementById('btn-ref-in');
        const btnOut = document.getElementById('btn-ref-out');
        const btnLoopClear = document.getElementById('btn-ref-loop-clear');
        const volInput = document.getElementById('ref-volume');
        const seekInput = document.getElementById('ref-seek');
        const timeLabel = document.getElementById('ref-time-label');
        const nameLabel = document.getElementById('ref-file-name');

        toggleBtn?.addEventListener('click', () => {
            deck?.classList.toggle('hidden');
            toggleBtn.classList.toggle('active', !deck?.classList.contains('hidden'));
        });

        btnLoad?.addEventListener('click', () => fileInput?.click());
        fileInput?.addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
            this.objectUrl = URL.createObjectURL(file);
            this.audio.src = this.objectUrl;
            this.loopIn = null;
            this.loopOut = null;
            this.loopActive = false;
            if (nameLabel) nameLabel.textContent = file.name;
            this.updateLoopButtons();
        });

        btnPlay?.addEventListener('click', () => {
            if (!this.audio.src) {
                fileInput?.click();
                return;
            }
            if (this.audio.paused) {
                this.audio.play();
                btnPlay.textContent = '⏸️';
            } else {
                this.audio.pause();
                btnPlay.textContent = '▶️';
            }
        });

        volInput?.addEventListener('input', (e) => {
            this.audio.volume = parseFloat(e.target.value) || 0.7;
        });

        seekInput?.addEventListener('input', (e) => {
            if (!this.audio.duration) return;
            this.audio.currentTime = (parseFloat(e.target.value) / 100) * this.audio.duration;
        });

        btnIn?.addEventListener('click', () => {
            this.loopIn = this.audio.currentTime || 0;
            if (this.loopOut !== null && this.loopOut > this.loopIn) this.loopActive = true;
            this.updateLoopButtons();
        });

        btnOut?.addEventListener('click', () => {
            this.loopOut = this.audio.currentTime || 0;
            if (this.loopIn === null) this.loopIn = 0;
            if (this.loopOut > this.loopIn) {
                this.loopActive = true;
                this.audio.currentTime = this.loopIn;
            }
            this.updateLoopButtons();
        });

        btnLoopClear?.addEventListener('click', () => {
            this.loopIn = null;
            this.loopOut = null;
            this.loopActive = false;
            this.updateLoopButtons();
        });

        this.audio.addEventListener('timeupdate', () => {
            if (this.loopActive && this.loopOut !== null && this.audio.currentTime >= this.loopOut) {
                this.audio.currentTime = this.loopIn || 0;
            }
            if (this.audio.duration && seekInput) {
                seekInput.value = String((this.audio.currentTime / this.audio.duration) * 100);
            }
            if (timeLabel) {
                const fmt = (sec) => {
                    const s = Math.floor(sec || 0);
                    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
                };
                timeLabel.textContent = `${fmt(this.audio.currentTime)} / ${fmt(this.audio.duration)}`;
            }
        });

        this.audio.addEventListener('ended', () => {
            if (btnPlay) btnPlay.textContent = '▶️';
        });
    }

    updateLoopButtons() {
        const btnIn = document.getElementById('btn-ref-in');
        const btnOut = document.getElementById('btn-ref-out');
        if (btnIn) btnIn.classList.toggle('active', this.loopIn !== null);
        if (btnOut) btnOut.classList.toggle('active', this.loopActive);
    }
}
