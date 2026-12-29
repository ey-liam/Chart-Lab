/**
 * Chart-Lab - Motor de Audio Dual, Sintetizador Polifonico Multi-Timbre y Analizador de Inicio/BPM
 * Autor: Ey-Liam
 */
class AudioManager {
    constructor() {
        this.ctx = null;
        this.noiseBuffer = null;
        this.stems = {}; // { key: { buffer, file, mute, solo } }
        this.sourceNodes = [];
        this.midiNotes = []; // [{ timeSec, durationSec, pitch, velocity, channel, trackIndex, role }]
        this.beatTimesSec = [];
        this.waveformPeaks = new Float32Array(0);

        this.isPlaying = false;
        this.startTimeCtx = 0;
        this.pauseOffsetSec = 0;
        this.playbackRate = 1.0;
        this.offsetMs = 0;
        this.durationSec = 180;

        this.sourceMode = 'both'; // 'both' | 'stems_only' | 'midi_only'
        this.midiVolume = 0.72;
        this.stemMasterVolume = 0.90;
        this.metronomeEnabled = false;
        this.previewTrackIndex = null; // null = todas las pistas; numero = solo esa pista MIDI
        this.auditionRoleFilter = 'all'; // 'all' | 'guitar' | 'bass' | 'drums' | 'keys' | 'vocals'

        this.schedulerTimer = null;
        this.lastScheduledSec = -1;
    }

    initContext() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioCtx();
            this.createNoiseBuffer();
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    createNoiseBuffer() {
        if (!this.ctx) return;
        const len = Math.floor(this.ctx.sampleRate * 0.5);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
    }

    inferSynthRole(trk, assignedInst) {
        if (trk.isPercussion || assignedInst === 'drums') return 'drums';
        if (assignedInst === 'bass' || assignedInst === 'ghl_bass') return 'bass';
        if (assignedInst === 'vocals' || assignedInst === 'harm1' || assignedInst === 'harm2' || assignedInst === 'harm3') return 'vocals';
        if (assignedInst === 'keys') return 'keys';
        if (assignedInst === 'guitar' || assignedInst === 'rhythm' || assignedInst === 'coop' || assignedInst === 'ghl_guitar') return 'guitar';

        const gm = trk.gmProgram;
        if (gm !== null && gm !== undefined) {
            if (gm >= 32 && gm <= 39) return 'bass';
            if (gm >= 24 && gm <= 31) return 'guitar';
            if (gm === 52 || gm === 53 || gm === 54) return 'vocals';
            if (gm >= 0 && gm <= 23) return 'keys';
        }
        return trk.maxPitch <= 54 ? 'bass' : 'keys';
    }

    setMidiPlaybackData(parsedMidi, trackAssignments = {}) {
        this.midiNotes = [];
        this.beatTimesSec = [];
        if (!parsedMidi) return;

        let maxTime = 10;
        parsedMidi.tracks.forEach((trk, idx) => {
            const role = this.inferSynthRole(trk, trackAssignments[trk.id]);
            trk.notes.forEach(n => {
                const startSec = parsedMidi.tickToSeconds(n.tick);
                const endSec = parsedMidi.tickToSeconds(n.tick + n.durationTicks);
                if (endSec > maxTime) maxTime = endSec;
                this.midiNotes.push({
                    timeSec: startSec,
                    durationSec: Math.max(0.05, endSec - startSec),
                    pitch: n.pitch,
                    velocity: n.velocity || 90,
                    channel: n.channel || 0,
                    trackIndex: idx,
                    role
                });
            });
        });

        this.midiNotes.sort((a, b) => a.timeSec - b.timeSec);
        const totalBeats = Math.ceil((parsedMidi.maxTick || 0) / parsedMidi.resolution);
        for (let b = 0; b <= totalBeats; b++) {
            this.beatTimesSec.push(parsedMidi.tickToSeconds(b * parsedMidi.resolution));
        }

        if (Object.keys(this.stems).length === 0) {
            this.durationSec = Math.max(12, maxTime + 2);
        }
    }

    async loadStemFile(slotKey, file) {
        this.initContext();
        let audioBuffer = null;
        try {
            const arrayBuf = await file.arrayBuffer();
            audioBuffer = await this.ctx.decodeAudioData(arrayBuf.slice(0));
        } catch (err) {
            console.warn(`[AudioManager] No se pudo decodificar ${file.name} para vista previa (se conservara intacto para exportar al ZIP):`, err);
        }

        this.stems[slotKey] = {
            buffer: audioBuffer,
            file: file,
            mute: false,
            solo: false,
            decodeFailed: !audioBuffer
        };

        if (audioBuffer && slotKey !== 'preview') {
            if (audioBuffer.duration > this.durationSec || Object.keys(this.stems).filter(k => k !== 'preview').length === 1) {
                this.durationSec = audioBuffer.duration;
            }
            if (slotKey === 'song' || this.waveformPeaks.length === 0) {
                this.computeWaveformPeaks(audioBuffer, 3200);
            }
        }
        return {
            duration: audioBuffer ? audioBuffer.duration : 0,
            decoded: !!audioBuffer
        };
    }

    removeStem(slotKey) {
        if (!this.stems[slotKey]) return;
        delete this.stems[slotKey];
        if (this.isPlaying) {
            this.seek(this.getCurrentTimeSec());
        }
        const primary = this.getPrimaryAudioBuffer();
        if (primary) {
            this.computeWaveformPeaks(primary, 3200);
        } else {
            this.waveformPeaks = new Float32Array(0);
        }
    }

    getPrimaryAudioBuffer() {
        if (this.stems.song && this.stems.song.buffer) return this.stems.song.buffer;
        const firstKey = Object.keys(this.stems).find(k => k !== 'preview' && this.stems[k] && this.stems[k].buffer);
        return firstKey ? this.stems[firstKey].buffer : null;
    }

    computeWaveformPeaks(audioBuffer, numBuckets = 3200) {
        const raw = audioBuffer.getChannelData(0);
        const blockSize = Math.max(1, Math.floor(raw.length / numBuckets));
        this.waveformPeaks = new Float32Array(numBuckets);

        for (let i = 0; i < numBuckets; i++) {
            let max = 0;
            const start = i * blockSize;
            for (let j = 0; j < blockSize && (start + j) < raw.length; j += 2) {
                const v = Math.abs(raw[start + j]);
                if (v > max) max = v;
            }
            this.waveformPeaks[i] = max;
        }
    }

    /**
     * Detecta el instante exacto (en ms) donde empieza el audio real (descarta silencio inicial)
     */
    detectAudioOnsetMs(threshold = 0.035) {
        const buf = this.getPrimaryAudioBuffer();
        if (!buf) return null;
        const data = buf.getChannelData(0);
        const sr = buf.sampleRate;
        const winSize = Math.floor(sr * 0.01); // 10ms RMS window

        // Calcular pico maximo para normalizar umbral
        let peak = 0;
        for (let i = 0; i < Math.min(data.length, sr * 30); i += 16) {
            const v = Math.abs(data[i]);
            if (v > peak) peak = v;
        }
        const effectiveThresh = Math.max(0.01, peak * threshold);

        for (let i = 0; i < Math.min(data.length, sr * 25); i += winSize) {
            let sumSq = 0;
            const end = Math.min(data.length, i + winSize);
            for (let j = i; j < end; j++) {
                sumSq += data[j] * data[j];
            }
            const rms = Math.sqrt(sumSq / Math.max(1, end - i));
            if (rms >= effectiveThresh) {
                return Math.round((i / sr) * 1000);
            }
        }
        return 0;
    }

    /**
     * Estima el BPM del audio cargado mediante envolvente de energia y autocorrelacion (70 - 180 BPM)
     */
    estimateAudioBpm() {
        const buf = this.getPrimaryAudioBuffer();
        if (!buf) return null;
        const data = buf.getChannelData(0);
        const sr = buf.sampleRate;
        const maxSamples = Math.min(data.length, sr * 45);
        const hop = Math.floor(sr * 0.01); // 100 frames/seg
        const frameCount = Math.floor(maxSamples / hop);
        if (frameCount < 400) return null;

        const env = new Float32Array(frameCount);
        for (let f = 0; f < frameCount; f++) {
            let sum = 0;
            const start = f * hop;
            for (let j = 0; j < hop; j += 4) {
                sum += Math.abs(data[start + j]);
            }
            env[f] = sum / (hop / 4);
        }

        // Derivada positiva (onsets)
        const onset = new Float32Array(frameCount);
        for (let f = 1; f < frameCount; f++) {
            onset[f] = Math.max(0, env[f] - env[f - 1]);
        }

        // Autocorrelacion para BPM entre 72 y 176 (lag entre 34 y 83 frames a 100 fps)
        let bestLag = 50;
        let bestCorr = -1;
        for (let lag = 34; lag <= 83; lag++) {
            let corr = 0;
            for (let f = 0; f < frameCount - lag; f++) {
                corr += onset[f] * onset[f + lag];
            }
            if (corr > bestCorr) {
                bestCorr = corr;
                bestLag = lag;
            }
        }

        const bpm = Math.round((6000 / bestLag) * 10) / 10;
        return bpm;
    }

    getCurrentTimeSec() {
        if (!this.isPlaying || !this.ctx) return this.pauseOffsetSec;
        const elapsed = (this.ctx.currentTime - this.startTimeCtx) * this.playbackRate;
        const current = this.pauseOffsetSec + elapsed;
        if (current >= this.durationSec) {
            this.pause();
            this.pauseOffsetSec = 0;
            return 0;
        }
        return current;
    }

    play(onlyTrackIndex = null) {
        this.initContext();
        if (this.isPlaying) this.stopSourcesOnly();

        this.previewTrackIndex = onlyTrackIndex;
        this.startTimeCtx = this.ctx.currentTime;
        this.lastScheduledSec = this.pauseOffsetSec - 0.01;
        this.isPlaying = true;

        if (this.sourceMode !== 'midi_only' && this.previewTrackIndex === null) {
            this.startStemNodes(this.pauseOffsetSec);
        }

        this.schedulerTimer = setInterval(() => this.scheduleLookahead(), 25);
    }

    pause() {
        if (!this.isPlaying) return;
        this.pauseOffsetSec = this.getCurrentTimeSec();
        this.stopSourcesOnly();
        this.isPlaying = false;
        this.previewTrackIndex = null;
    }

    seek(timeSec) {
        const wasPlaying = this.isPlaying;
        const prevTrack = this.previewTrackIndex;
        if (wasPlaying) this.pause();
        this.pauseOffsetSec = Math.max(0, Math.min(this.durationSec, timeSec));
        if (wasPlaying) this.play(prevTrack);
    }

    stopSourcesOnly() {
        if (this.schedulerTimer) {
            clearInterval(this.schedulerTimer);
            this.schedulerTimer = null;
        }
        this.sourceNodes.forEach(node => {
            try { node.stop(); node.disconnect(); } catch (e) {}
        });
        this.sourceNodes = [];
    }

    startStemNodes(offsetSec) {
        const playableEntries = Object.entries(this.stems).filter(([k, s]) => k !== 'preview' && s && s.buffer);
        const anySolo = playableEntries.some(([, s]) => s.solo);
        playableEntries.forEach(([, stem]) => {
            const audible = anySolo ? stem.solo : !stem.mute;
            if (!audible) return;

            const source = this.ctx.createBufferSource();
            const gain = this.ctx.createGain();
            source.buffer = stem.buffer;
            source.playbackRate.value = this.playbackRate;
            gain.gain.value = this.stemMasterVolume;

            source.connect(gain);
            gain.connect(this.ctx.destination);

            const startInBuffer = Math.max(0, offsetSec);
            if (startInBuffer < stem.buffer.duration) {
                source.start(0, startInBuffer);
                this.sourceNodes.push(source);
            }
        });
    }

    scheduleLookahead() {
        if (!this.isPlaying || !this.ctx) return;
        const nowSec = this.getCurrentTimeSec();
        const lookaheadSec = nowSec + 0.12 * this.playbackRate;
        const offsetSec = (this.offsetMs || 0) / 1000;

        // 1. Sintetizar notas MIDI dentro de la ventana de lookahead
        if (this.sourceMode !== 'stems_only' && this.midiVolume > 0.01) {
            for (let i = 0; i < this.midiNotes.length; i++) {
                const n = this.midiNotes[i];
                const noteAudioTime = n.timeSec + offsetSec;
                if (noteAudioTime <= this.lastScheduledSec) continue;
                if (noteAudioTime > lookaheadSec) break;

                if (this.previewTrackIndex !== null && n.trackIndex !== this.previewTrackIndex) {
                    continue;
                }
                if (this.previewTrackIndex === null && this.auditionRoleFilter !== 'all' && n.role !== this.auditionRoleFilter) {
                    continue;
                }

                const delayCtx = Math.max(0, (noteAudioTime - nowSec) / this.playbackRate);
                this.triggerSynthNote(n.pitch, n.durationSec / this.playbackRate, n.role, delayCtx);
            }
        }

        // 2. Metronomo de alta precision
        if (this.metronomeEnabled) {
            for (let b = 0; b < this.beatTimesSec.length; b++) {
                const beatAudioTime = this.beatTimesSec[b] + offsetSec;
                if (beatAudioTime <= this.lastScheduledSec) continue;
                if (beatAudioTime > lookaheadSec) break;

                const delayCtx = Math.max(0, (beatAudioTime - nowSec) / this.playbackRate);
                this.triggerMetronomeClick(b % 4 === 0, delayCtx);
            }
        }

        this.lastScheduledSec = lookaheadSec;
    }

    /**
     * Audicion instantanea de una nota vocal (con soporte de deslizamiento slide o vibrato)
     */
    previewSinglePitch(pitch, durationSec = 0.45, slideToPitch = null, withVibrato = false) {
        this.initContext();
        const start = this.ctx.currentTime + 0.01;
        const dur = Math.min(1.8, Math.max(0.15, durationSec));
        const freq1 = 440 * Math.pow(2, (pitch - 69) / 12);

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();

        osc.type = pitch >= 82 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq1, start);

        if (slideToPitch !== null && slideToPitch !== pitch) {
            const freq2 = 440 * Math.pow(2, (slideToPitch - 69) / 12);
            osc.frequency.setValueAtTime(freq1, start + dur * 0.35);
            osc.frequency.exponentialRampToValueAtTime(freq2, start + dur * 0.72);
        }

        if (withVibrato) {
            const lfo = this.ctx.createOscillator();
            const lfoGain = this.ctx.createGain();
            lfo.frequency.value = 6.0;
            lfoGain.gain.value = freq1 * 0.032;
            lfo.connect(lfoGain);
            lfoGain.connect(osc.frequency);
            lfo.start(start);
            lfo.stop(start + dur + 0.05);
        }

        filter.type = 'lowpass';
        filter.frequency.value = pitch >= 82 ? 6000 : 2800;

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.22, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(start);
        osc.stop(start + dur + 0.04);
    }

    triggerSynthNote(pitch, duration, role, delayCtx) {
        const start = this.ctx.currentTime + delayCtx;
        const peakGain = 0.13 * this.midiVolume;

        if (role === 'drums') {
            this.triggerDrumSynth(pitch, start, peakGain);
            return;
        }

        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        const freq = 440 * Math.pow(2, (pitch - 69) / 12);
        const dur = Math.min(1.4, Math.max(0.06, duration));

        if (role === 'bass') {
            osc.type = 'sawtooth';
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(380, start);
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.linearRampToValueAtTime(peakGain * 1.25, start + 0.008);
            gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        } else if (role === 'vocals') {
            osc.type = pitch >= 82 ? 'sine' : 'triangle';
            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(Math.min(4500, freq * 1.8), start);
            filter.Q.value = 1.2;
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.linearRampToValueAtTime(peakGain * 1.15, start + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        } else if (role === 'keys') {
            osc.type = 'triangle';
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(Math.min(3600, freq * 3.0), start);
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.linearRampToValueAtTime(peakGain * 0.9, start + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        } else {
            // Guitarra
            osc.type = 'sawtooth';
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(Math.min(4000, freq * 3.8), start);
            filter.frequency.exponentialRampToValueAtTime(Math.max(500, freq * 1.2), start + dur);
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.linearRampToValueAtTime(peakGain, start + 0.006);
            gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        }

        osc.frequency.setValueAtTime(freq, start);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
    }

    triggerDrumSynth(pitch, start, peakGain) {
        if (pitch === 35 || pitch === 36) {
            // Kick
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(145, start);
            osc.frequency.exponentialRampToValueAtTime(38, start + 0.11);
            gain.gain.setValueAtTime(peakGain * 1.8, start);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(start);
            osc.stop(start + 0.14);
        } else if (pitch === 38 || pitch === 40 || pitch === 37) {
            // Snare (ruido filtrado + cuerpo)
            if (this.noiseBuffer) {
                const noise = this.ctx.createBufferSource();
                noise.buffer = this.noiseBuffer;
                const hp = this.ctx.createBiquadFilter();
                hp.type = 'highpass';
                hp.frequency.value = 1100;
                const ng = this.ctx.createGain();
                ng.gain.setValueAtTime(peakGain * 1.1, start);
                ng.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
                noise.connect(hp);
                hp.connect(ng);
                ng.connect(this.ctx.destination);
                noise.start(start);
                noise.stop(start + 0.13);
            }
            const body = this.ctx.createOscillator();
            const bg = this.ctx.createGain();
            body.type = 'triangle';
            body.frequency.setValueAtTime(190, start);
            body.frequency.exponentialRampToValueAtTime(95, start + 0.08);
            bg.gain.setValueAtTime(peakGain, start);
            bg.gain.exponentialRampToValueAtTime(0.001, start + 0.09);
            body.connect(bg);
            bg.connect(this.ctx.destination);
            body.start(start);
            body.stop(start + 0.1);
        } else if (pitch >= 42 && (pitch <= 46 || pitch >= 49)) {
            // Hi-Hat / Ride / Crash
            if (this.noiseBuffer) {
                const noise = this.ctx.createBufferSource();
                noise.buffer = this.noiseBuffer;
                const hp = this.ctx.createBiquadFilter();
                hp.type = 'highpass';
                hp.frequency.value = pitch === 49 || pitch === 57 ? 3800 : 6200;
                const dur = (pitch === 49 || pitch === 57 || pitch === 46) ? 0.24 : 0.06;
                const ng = this.ctx.createGain();
                ng.gain.setValueAtTime(peakGain * 0.65, start);
                ng.gain.exponentialRampToValueAtTime(0.001, start + dur);
                noise.connect(hp);
                hp.connect(ng);
                ng.connect(this.ctx.destination);
                noise.start(start);
                noise.stop(start + dur + 0.02);
            }
        } else {
            // Toms
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            const f = pitch >= 48 ? 175 : (pitch >= 45 ? 130 : 95);
            osc.frequency.setValueAtTime(f, start);
            osc.frequency.exponentialRampToValueAtTime(f * 0.5, start + 0.13);
            gain.gain.setValueAtTime(peakGain * 1.2, start);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(start);
            osc.stop(start + 0.15);
        }
    }

    triggerMetronomeClick(isDownbeat, delayCtx) {
        const start = this.ctx.currentTime + delayCtx;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(isDownbeat ? 1280 : 840, start);

        gain.gain.setValueAtTime(0.18, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.045);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.05);
    }
}

window.AudioManager = AudioManager;
