/**
 * Chart-Lab - Renderizador HiDPI Interactivo: Autopista 3D, Forma de Onda Arrastrable y Piano Roll Vocal
 * Autor: Ey-Liam
 */
class HighwayVisualizer {
    constructor(highwayCanvasId, waveformCanvasId, vocalCanvasId) {
        this.hwCanvas = document.getElementById(highwayCanvasId);
        this.wfCanvas = document.getElementById(waveformCanvasId);
        this.vcCanvas = document.getElementById(vocalCanvasId);

        this.FRET_COLORS_5 = ['#10b981', '#ef4444', '#f59e0b', '#3b82f6', '#f97316'];
        this.DRUM_COLORS = ['#f59e0b', '#ef4444', '#facc15', '#3b82f6', '#10b981'];
        this.FRET_COLORS_6 = ['#f8fafc', '#f8fafc', '#f8fafc', '#334155', '#334155', '#334155'];

        // Interactividad
        this.vocalHitBoxes = [];
        this.selectedVocalIndex = -1;
        this.onVocalNoteClick = null;
        this.onWaveformOffsetDrag = null;
        this.onWaveformSeek = null;

        this._wfLastState = { zoomSec: 8, currentTimeSec: 0, offsetMs: 0, durationSec: 180 };
        this._vcLastState = { startSec: 0, winSec: 10 };

        this.setupHiDPICanvas(this.hwCanvas);
        this.setupHiDPICanvas(this.wfCanvas);
        this.setupHiDPICanvas(this.vcCanvas);

        this.bindWaveformInteraction();
        this.bindVocalRollInteraction();
    }

    setupHiDPICanvas(canvas) {
        if (!canvas) return;
        const updateSize = () => {
            const rect = canvas.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) return;
            const dpr = window.devicePixelRatio || 1;
            canvas.width = Math.round(rect.width * dpr);
            canvas.height = Math.round(rect.height * dpr);
        };
        updateSize();
        const ro = new ResizeObserver(updateSize);
        ro.observe(canvas);
        window.addEventListener('resize', updateSize);
    }

    bindWaveformInteraction() {
        if (!this.wfCanvas) return;
        let isDragging = false;
        let movedPx = 0;
        let startX = 0;
        let startOffsetMs = 0;

        this.wfCanvas.style.cursor = 'grab';

        this.wfCanvas.addEventListener('mousedown', (e) => {
            isDragging = true;
            movedPx = 0;
            startX = e.clientX;
            startOffsetMs = this._wfLastState.offsetMs || 0;
            this.wfCanvas.style.cursor = 'grabbing';
        });

        window.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            const dx = e.clientX - startX;
            movedPx = Math.max(movedPx, Math.abs(dx));
            if (movedPx > 3 && this.onWaveformOffsetDrag) {
                const rect = this.wfCanvas.getBoundingClientRect();
                const msPerPx = (this._wfLastState.zoomSec * 1000) / Math.max(1, rect.width);
                const newOffset = Math.round(startOffsetMs + dx * msPerPx);
                this.onWaveformOffsetDrag(newOffset);
            }
        });

        window.addEventListener('mouseup', (e) => {
            if (!isDragging) return;
            isDragging = false;
            this.wfCanvas.style.cursor = 'grab';

            // Si fue clic sin arrastre, mover cabezal de reproduccion (seek)
            if (movedPx <= 3 && this.onWaveformSeek) {
                const rect = this.wfCanvas.getBoundingClientRect();
                const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
                const startSec = this._wfLastState.currentTimeSec - this._wfLastState.zoomSec / 2;
                const targetSec = Math.max(0, Math.min(this._wfLastState.durationSec, startSec + relX * this._wfLastState.zoomSec));
                this.onWaveformSeek(targetSec);
            }
        });
    }

    bindVocalRollInteraction() {
        if (!this.vcCanvas) return;
        this.vcCanvas.style.cursor = 'pointer';

        this.vcCanvas.addEventListener('click', (e) => {
            if (!this.onVocalNoteClick) return;
            const rect = this.vcCanvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const mx = (e.clientX - rect.left) * dpr;
            const my = (e.clientY - rect.top) * dpr;

            for (let i = 0; i < this.vocalHitBoxes.length; i++) {
                const b = this.vocalHitBoxes[i];
                if (mx >= b.x - 6 && mx <= b.x + b.w + 6 && my >= b.y - 12 && my <= b.y + b.h + 12) {
                    this.selectedVocalIndex = b.index;
                    this.onVocalNoteClick(b.index);
                    return;
                }
            }
        });
    }

    renderHighway(trackData, lyrics, currentTimeSec, windowSec = 1.8, instMeta = null, beatTimesSec = [], offsetMs = 0) {
        if (!this.hwCanvas) return;
        const ctx = this.hwCanvas.getContext('2d');
        const W = this.hwCanvas.width;
        const H = this.hwCanvas.height;
        if (W === 0 || H === 0) return;

        ctx.clearRect(0, 0, W, H);

        const notes = trackData && trackData.notes ? trackData.notes : [];
        const starPower = trackData && trackData.starPower ? trackData.starPower : [];
        const isGhl = instMeta ? !!instMeta.isGhl : false;
        const isDrums = instMeta ? instMeta.category === 'drums' : false;
        const laneCount = instMeta ? (isDrums ? 4 : instMeta.lanes) : 5;
        const visualLanes = isGhl ? 3 : laneCount;

        // Tiempo relativo al chart tomando en cuenta offsetMs
        const chartTimeSec = currentTimeSec - (offsetMs || 0) / 1000;

        const maxBoardW = Math.min(W * 0.76, H * 1.08);
        const topWidth = maxBoardW * 0.34;
        const bottomWidth = maxBoardW * 0.90;
        const horizonY = H * 0.16;
        const strikeY = H * 0.87;
        const centerX = W * 0.5;

        const projectY = (tSec) => {
            const norm = Math.max(0, Math.min(1, (tSec - chartTimeSec) / windowSec));
            const persp = 1 - Math.pow(norm, 0.78);
            return horizonY + persp * (strikeY - horizonY);
        };

        const widthAtY = (y) => {
            const t = (y - horizonY) / (strikeY - horizonY);
            return topWidth + t * (bottomWidth - topWidth);
        };

        // 1. Fondo del escenario y superficie de la carretera
        const grad = ctx.createLinearGradient(0, horizonY, 0, strikeY);
        grad.addColorStop(0, '#070b14');
        grad.addColorStop(0.55, '#0f172a');
        grad.addColorStop(1, '#132038');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(centerX - topWidth / 2, horizonY);
        ctx.lineTo(centerX + topWidth / 2, horizonY);
        ctx.lineTo(centerX + bottomWidth / 2, strikeY);
        ctx.lineTo(centerX - bottomWidth / 2, strikeY);
        ctx.closePath();
        ctx.fill();

        // Resplandor Star Power activo en carretera
        const inStarPower = starPower.some(sp => {
            const spStart = sp.timeSec !== undefined ? sp.timeSec : -1;
            const spEnd = sp.endSec !== undefined ? sp.endSec : -1;
            return chartTimeSec >= spStart && chartTimeSec <= spEnd;
        });

        // Rieles laterales neon
        ctx.strokeStyle = inStarPower ? '#22d3ee' : (isDrums ? '#f59e0b' : '#38bdf8');
        ctx.lineWidth = Math.max(2, W * 0.0028);
        ctx.beginPath();
        ctx.moveTo(centerX - topWidth / 2, horizonY);
        ctx.lineTo(centerX - bottomWidth / 2, strikeY);
        ctx.moveTo(centerX + topWidth / 2, horizonY);
        ctx.lineTo(centerX + bottomWidth / 2, strikeY);
        ctx.stroke();

        // 2. Lineas divisorias de carriles
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = Math.max(1, W * 0.0012);
        for (let i = 1; i < visualLanes; i++) {
            const ratio = i / visualLanes - 0.5;
            ctx.beginPath();
            ctx.moveTo(centerX + ratio * topWidth, horizonY);
            ctx.lineTo(centerX + ratio * bottomWidth, strikeY);
            ctx.stroke();
        }

        // 3. Lineas de compas y pulso moviendose en perspectiva
        if (Array.isArray(beatTimesSec) && beatTimesSec.length > 0) {
            for (let b = 0; b < beatTimesSec.length; b++) {
                const bt = beatTimesSec[b];
                if (bt < chartTimeSec) continue;
                if (bt > chartTimeSec + windowSec) break;
                const y = projectY(bt);
                const bw = widthAtY(y);
                const isMeasure = (b % 4 === 0);
                ctx.strokeStyle = isMeasure ? 'rgba(248, 250, 252, 0.36)' : 'rgba(148, 163, 184, 0.14)';
                ctx.lineWidth = isMeasure ? Math.max(2, H * 0.003) : Math.max(1, H * 0.0015);
                ctx.beginPath();
                ctx.moveTo(centerX - bw / 2, y);
                ctx.lineTo(centerX + bw / 2, y);
                ctx.stroke();
            }
        }

        // 4. Linea de golpeo (Strikeline) y Receptores
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
        ctx.lineWidth = Math.max(2, H * 0.005);
        ctx.beginPath();
        ctx.moveTo(centerX - bottomWidth / 2, strikeY);
        ctx.lineTo(centerX + bottomWidth / 2, strikeY);
        ctx.stroke();

        for (let i = 0; i < visualLanes; i++) {
            const laneRatio = (i + 0.5) / visualLanes - 0.5;
            const rx = centerX + laneRatio * bottomWidth;
            const rRadiusX = (bottomWidth / visualLanes) * 0.34;
            const rRadiusY = rRadiusX * 0.45;
            const col = isDrums
                ? this.DRUM_COLORS[i + 1]
                : (isGhl ? '#cbd5e1' : (this.FRET_COLORS_5[i] || '#38bdf8'));

            ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.beginPath();
            ctx.ellipse(rx, strikeY, rRadiusX, rRadiusY, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = col;
            ctx.lineWidth = Math.max(2, H * 0.0045);
            ctx.stroke();

            ctx.fillStyle = col;
            ctx.globalAlpha = 0.35;
            ctx.beginPath();
            ctx.ellipse(rx, strikeY, rRadiusX * 0.45, rRadiusY * 0.45, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }

        // 5. Notas, Sustains y Destellos al golpear
        if (notes.length > 0) {
            for (let i = 0; i < notes.length; i++) {
                const n = notes[i];
                const noteEndSec = n.timeSec + (n.sustainSec || 0);
                if (noteEndSec < chartTimeSec - 0.06) continue;
                if (n.timeSec > chartTimeSec + windowSec) break;

                const clampedHeadTime = Math.max(chartTimeSec, n.timeSec);
                const headY = projectY(clampedHeadTime);
                const boardWAtHead = widthAtY(headY);
                const depthScale = (headY - horizonY) / (strikeY - horizonY);

                // Nota abierta (Guitarra/Bajo) o Bombo (Bateria)
                if ((!isDrums && n.fret === 7) || (isDrums && n.fret === 0)) {
                    const barColor = isDrums ? '#f59e0b' : '#c084fc';
                    const barH = Math.max(5, H * 0.018 * (0.4 + 0.6 * depthScale));
                    ctx.fillStyle = barColor;
                    ctx.fillRect(centerX - boardWAtHead * 0.47, headY - barH / 2, boardWAtHead * 0.94, barH);
                    ctx.fillStyle = 'rgba(255,255,255,0.45)';
                    ctx.fillRect(centerX - boardWAtHead * 0.45, headY - barH * 0.25, boardWAtHead * 0.90, barH * 0.25);
                    continue;
                }

                const laneIdx = isDrums
                    ? Math.max(0, Math.min(3, n.fret - 1))
                    : (isGhl ? (n.fret % 3) : Math.min(visualLanes - 1, n.fret));
                const laneRatio = (laneIdx + 0.5) / visualLanes - 0.5;
                const xHead = centerX + laneRatio * boardWAtHead;
                const color = isDrums
                    ? (this.DRUM_COLORS[Math.min(4, n.fret)] || '#38bdf8')
                    : (isGhl ? this.FRET_COLORS_6[n.fret % 6] : (this.FRET_COLORS_5[laneIdx] || '#38bdf8'));

                // Cola de Sustain
                if (n.sustainSec > 0.04) {
                    const tailTime = Math.min(chartTimeSec + windowSec, noteEndSec);
                    const tailY = projectY(tailTime);
                    const boardWAtTail = widthAtY(tailY);
                    const xTail = centerX + laneRatio * boardWAtTail;
                    const tailW = Math.max(4, (boardWAtHead / visualLanes) * 0.22);

                    ctx.strokeStyle = color;
                    ctx.globalAlpha = 0.78;
                    ctx.lineWidth = tailW;
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(xHead, headY);
                    ctx.lineTo(xTail, tailY);
                    ctx.stroke();
                    ctx.globalAlpha = 1;
                }

                // Destello al pasar por la linea de golpeo
                if (Math.abs(n.timeSec - chartTimeSec) < 0.055) {
                    const fxR = (bottomWidth / visualLanes) * 0.52;
                    const glow = ctx.createRadialGradient(xHead, strikeY, 2, xHead, strikeY, fxR);
                    glow.addColorStop(0, '#ffffff');
                    glow.addColorStop(0.4, color);
                    glow.addColorStop(1, 'rgba(0,0,0,0)');
                    ctx.fillStyle = glow;
                    ctx.beginPath();
                    ctx.arc(xHead, strikeY, fxR, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Gema de Nota
                if (n.timeSec >= chartTimeSec - 0.03) {
                    const rx = (boardWAtHead / visualLanes) * 0.34;
                    const ry = rx * 0.52;

                    if (isDrums && n.cymbalFlag) {
                        // Platillo Pro Drums (forma de platillo con halo exterior)
                        ctx.fillStyle = color;
                        ctx.beginPath();
                        ctx.ellipse(xHead, headY, rx * 1.08, ry * 0.72, 0, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.strokeStyle = '#ffffff';
                        ctx.lineWidth = Math.max(1.5, rx * 0.12);
                        ctx.stroke();
                        ctx.fillStyle = '#0f172a';
                        ctx.beginPath();
                        ctx.ellipse(xHead, headY, rx * 0.28, ry * 0.25, 0, 0, Math.PI * 2);
                        ctx.fill();
                    } else {
                        // Gema estandar 3D
                        ctx.fillStyle = color;
                        ctx.beginPath();
                        ctx.ellipse(xHead, headY, rx, ry, 0, 0, Math.PI * 2);
                        ctx.fill();

                        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
                        ctx.lineWidth = Math.max(1.2, rx * 0.09);
                        ctx.stroke();

                        ctx.fillStyle = n.isTap ? '#22d3ee' : (n.isHopo ? '#ffffff' : '#0b1120');
                        ctx.beginPath();
                        ctx.ellipse(xHead, headY - ry * 0.06, rx * 0.48, ry * 0.46, 0, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }
        }

        // 6. Banner superior de Karaoke sincronizado
        if (Array.isArray(lyrics) && lyrics.length > 0) {
            const bannerH = horizonY * 0.84;
            ctx.fillStyle = 'rgba(7, 11, 20, 0.88)';
            ctx.fillRect(0, 0, W, bannerH);
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, bannerH);
            ctx.lineTo(W, bannerH);
            ctx.stroke();

            const activeWindow = lyrics.filter(
                l => l.type === 'lyric' && l.timeSec >= chartTimeSec - 1.4 && l.timeSec <= chartTimeSec + 3.6
            );

            ctx.font = `600 ${Math.round(H * 0.036)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            if (activeWindow.length > 0) {
                const display = activeWindow.map(l => {
                    if (l.text === '+') return '~';
                    return l.timeSec <= chartTimeSec ? l.text.toUpperCase() : l.text;
                }).join(' ');
                ctx.fillStyle = '#38bdf8';
                ctx.fillText(display.slice(0, 78), centerX, bannerH * 0.52);
            } else {
                ctx.fillStyle = '#64748b';
                ctx.fillText('Instrumental / Esperando frase vocal...', centerX, bannerH * 0.52);
            }
        }
    }

    renderWaveformSync(peaks, durationSec, beatTimesSec, currentTimeSec, offsetMs, zoomSec = 8, firstNoteSec = 0) {
        if (!this.wfCanvas) return;
        const ctx = this.wfCanvas.getContext('2d');
        const W = this.wfCanvas.width;
        const H = this.wfCanvas.height;
        if (W === 0 || H === 0) return;

        this._wfLastState = { zoomSec, currentTimeSec, offsetMs, durationSec };

        ctx.clearRect(0, 0, W, H);
        const halfWin = zoomSec / 2;
        const startSec = currentTimeSec - halfWin;
        const endSec = currentTimeSec + halfWin;
        const offsetSec = (offsetMs || 0) / 1000;

        // Fondo sutil con linea central
        ctx.fillStyle = '#060a14';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, H / 2);
        ctx.lineTo(W, H / 2);
        ctx.stroke();

        // 1. Forma de Onda del Audio
        if (peaks && peaks.length > 0 && durationSec > 0) {
            const wfGrad = ctx.createLinearGradient(0, 0, 0, H);
            wfGrad.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
            wfGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.38)');
            wfGrad.addColorStop(1, 'rgba(56, 189, 248, 0.72)');
            ctx.fillStyle = wfGrad;

            const stepPx = 2;
            for (let x = 0; x < W; x += stepPx) {
                const t = startSec + (x / W) * zoomSec;
                if (t < 0 || t > durationSec) continue;
                const idx = Math.floor((t / durationSec) * peaks.length);
                const amp = peaks[idx] || 0;
                const barH = Math.max(2, amp * (H * 0.84));
                ctx.fillRect(x, (H - barH) / 2, stepPx - 0.5, barH);
            }
        } else {
            ctx.fillStyle = '#94a3b8';
            ctx.font = `500 ${Math.round(H * 0.11)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Arrastra horizontalmente aqui para ajustar el Offset (ms) o sube audio (.mp3/.ogg/.wav) para ver la onda', W / 2, H / 2);
        }

        // 2. Rejilla de Compases y Pulsos MIDI desplazados por offsetMs
        if (Array.isArray(beatTimesSec)) {
            ctx.font = `700 ${Math.max(10, Math.round(H * 0.085))}px monospace`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';

            for (let i = 0; i < beatTimesSec.length; i++) {
                const beatT = beatTimesSec[i] + offsetSec;
                if (beatT < startSec) continue;
                if (beatT > endSec) break;

                const x = ((beatT - startSec) / zoomSec) * W;
                const isMeasure = (i % 4 === 0);
                ctx.strokeStyle = isMeasure ? 'rgba(245, 158, 11, 0.85)' : 'rgba(148, 163, 184, 0.25)';
                ctx.lineWidth = isMeasure ? 2 : 1;
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x, H);
                ctx.stroke();

                if (isMeasure) {
                    const measureNum = Math.floor(i / 4) + 1;
                    ctx.fillStyle = '#fbbf24';
                    ctx.fillText(`M${measureNum}`, x + 4, 5);
                }
            }
        }

        // 3. Marcador de primera nota MIDI
        const firstNoteT = (firstNoteSec || 0) + offsetSec;
        if (firstNoteT >= startSec && firstNoteT <= endSec) {
            const fx = ((firstNoteT - startSec) / zoomSec) * W;
            ctx.strokeStyle = '#a78bfa';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(fx, 0);
            ctx.lineTo(fx, H);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = '#a78bfa';
            ctx.font = `700 ${Math.max(10, Math.round(H * 0.085))}px system-ui, sans-serif`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'bottom';
            ctx.fillText('1a Nota', fx + 5, H - 6);
        }

        // 4. Cabezal de Reproduccion Central
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(W / 2, 0);
        ctx.lineTo(W / 2, H);
        ctx.stroke();
    }

    /**
     * Renderiza el Piano Roll Vocal Interactivo con tubos de tono, conectores de slide (+),
     * ondas de vibrato, zona de whistle notes (>= C5), talkies (#/^), divisores (%) y frases OD.
     */
    renderVocalRibbon(vocalNotes, phrases, parsedMidi, scrollNorm = 0, totalDurationSec = 60, currentTimeSec = 0, isPlaying = false, zoomSec = 10) {
        if (!this.vcCanvas) return;
        const ctx = this.vcCanvas.getContext('2d');
        const W = this.vcCanvas.width;
        const H = this.vcCanvas.height;
        if (W === 0 || H === 0) return;

        ctx.clearRect(0, 0, W, H);
        this.vocalHitBoxes = [];

        const winSec = Math.max(4, zoomSec || 10);
        const startSec = isPlaying
            ? Math.max(0, currentTimeSec - winSec * 0.28)
            : scrollNorm * Math.max(1, totalDurationSec - winSec);
        const endSec = startSec + winSec;
        this._vcLastState = { startSec, winSec };

        // Fondo y rejilla tonal
        ctx.fillStyle = '#060a14';
        ctx.fillRect(0, 0, W, H);

        if (!vocalNotes || vocalNotes.length === 0 || !parsedMidi) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = `500 ${Math.round(H * 0.095)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Selecciona una pista vocal o usa Tap-Sync / LRC para editar tubos tonales, slides (+), whistle notes y vibrato', W / 2, H / 2);
            return;
        }

        let minP = 54, maxP = 86;
        vocalNotes.forEach(n => {
            if (n.pitch < minP) minP = n.pitch;
            if (n.pitch > maxP) maxP = n.pitch;
        });
        minP = Math.max(36, minP - 3);
        maxP = Math.min(96, maxP + 3);
        const range = Math.max(14, maxP - minP);

        const padTop = H * 0.16;
        const padBot = H * 0.16;
        const usableH = H - padTop - padBot;
        const pitchToY = (p) => padTop + usableH - ((p - minP) / range) * usableH;

        // Zona de Whistle Register (>= MIDI 82 / A#5-C6) resaltada sutilmente
        if (maxP >= 82) {
            const whistleY = pitchToY(82);
            ctx.fillStyle = 'rgba(167, 139, 250, 0.09)';
            ctx.fillRect(0, padTop, W, Math.max(0, whistleY - padTop));
            ctx.strokeStyle = 'rgba(167, 139, 250, 0.32)';
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(0, whistleY);
            ctx.lineTo(W, whistleY);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = 'rgba(196, 181, 253, 0.78)';
            ctx.font = `700 ${Math.max(10, Math.round(H * 0.055))}px monospace`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            ctx.fillText('ZONA WHISTLE (C5+)', W - 8, padTop + 4);
        }

        // Lineas de referencia por octavas (C3=48, C4=60, C5=72, C6=84)
        ctx.font = `600 ${Math.max(10, Math.round(H * 0.055))}px monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (let p = 36; p <= 96; p += 6) {
            if (p < minP || p > maxP) continue;
            const y = pitchToY(p);
            const isC = (p % 12 === 0);
            ctx.strokeStyle = isC ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.08)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(W, y);
            ctx.stroke();
            if (isC) {
                ctx.fillStyle = '#64748b';
                ctx.fillText(MidiParser.pitchToNoteName(p), 6, y - 6);
            }
        }

        // 1. Corchetes de Frase (Nota 105) y Overdrive (Nota 116)
        (phrases || []).forEach((ph, pIdx) => {
            const pStart = parsedMidi.tickToSeconds(ph.startTick);
            const pEnd = parsedMidi.tickToSeconds(ph.endTick);
            if (pEnd < startSec || pStart > endSec) return;

            const x1 = ((pStart - startSec) / winSec) * W;
            const x2 = ((pEnd - startSec) / winSec) * W;
            ctx.fillStyle = ph.isOverdrive ? 'rgba(34, 211, 238, 0.22)' : 'rgba(148, 163, 184, 0.10)';
            ctx.fillRect(x1, 2, Math.max(4, x2 - x1), padTop - 6);

            ctx.strokeStyle = ph.isOverdrive ? '#22d3ee' : '#475569';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x1, 4);
            ctx.lineTo(x2, 4);
            ctx.stroke();

            ctx.fillStyle = ph.isOverdrive ? '#67e8f9' : '#94a3b8';
            ctx.font = `700 ${Math.max(10, Math.round(H * 0.052))}px monospace`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(ph.isOverdrive ? `F${pIdx + 1} [OD]` : `F${pIdx + 1}`, Math.max(4, x1 + 4), 7);
        });

        // 2. Conectores de Slide (+) entre tubos consecutivos
        for (let i = 1; i < vocalNotes.length; i++) {
            const cur = vocalNotes[i];
            if (!cur.isSlide) continue;
            const prev = vocalNotes[i - 1];
            const prevEndSec = parsedMidi.tickToSeconds(prev.tick + prev.durationTicks);
            const curStartSec = parsedMidi.tickToSeconds(cur.tick);
            if (curStartSec < startSec - 1 || prevEndSec > endSec + 1) continue;

            const x1 = ((prevEndSec - startSec) / winSec) * W;
            const y1 = pitchToY(prev.pitch);
            const x2 = ((curStartSec - startSec) / winSec) * W;
            const y2 = pitchToY(cur.pitch);

            ctx.strokeStyle = cur.isWhistle ? '#c084fc' : '#38bdf8';
            ctx.lineWidth = Math.max(2.5, H * 0.016);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.bezierCurveTo(x1 + (x2 - x1) * 0.45, y1, x1 + (x2 - x1) * 0.55, y2, x2, y2);
            ctx.stroke();
        }

        // 3. Tubos Vocales, Vibrato, Whistle, Talkies y Silabas
        const tubeH = Math.max(12, Math.round(H * 0.072));
        ctx.font = `600 ${Math.max(11, Math.round(H * 0.068))}px system-ui, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        vocalNotes.forEach((vn, idx) => {
            const tStart = parsedMidi.tickToSeconds(vn.tick);
            const tEnd = parsedMidi.tickToSeconds(vn.tick + vn.durationTicks);
            if (tEnd < startSec || tStart > endSec) return;

            const x = ((tStart - startSec) / winSec) * W;
            const w = Math.max(14, ((tEnd - tStart) / winSec) * W);
            const cy = pitchToY(vn.pitch);
            const y = cy - tubeH / 2;

            this.vocalHitBoxes.push({ index: idx, x, y, w, h: tubeH });

            const isSelected = (idx === this.selectedVocalIndex);

            // Color segun expresion vocal
            let fill = '#0284c7';
            let stroke = '#38bdf8';
            if (vn.isTalkie || vn.isLenientTalkie) {
                fill = '#b45309';
                stroke = '#fbbf24';
            } else if (vn.isWhistle) {
                fill = '#7c3aed';
                stroke = '#e879f9';
            } else if (vn.isSlide) {
                fill = '#0369a1';
                stroke = '#67e8f9';
            } else if (vn.isOverdrive) {
                fill = '#0e7490';
                stroke = '#22d3ee';
            }

            // Tubo redondeado
            ctx.fillStyle = fill;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(x, y, w, tubeH, 5);
            else ctx.rect(x, y, w, tubeH);
            ctx.fill();

            ctx.strokeStyle = isSelected ? '#ffffff' : stroke;
            ctx.lineWidth = isSelected ? 3 : 1.5;
            ctx.stroke();

            // Onda visual de vibrato dentro del tubo
            if (vn.isVibrato && w > 18) {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                const steps = Math.max(6, Math.floor(w / 4));
                for (let s = 0; s <= steps; s++) {
                    const px = x + 3 + (s / steps) * (w - 6);
                    const py = cy + Math.sin(s * 1.4) * (tubeH * 0.28);
                    if (s === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.stroke();
            }

            // Divisor de rango (%)
            if (vn.hasRangeDivider) {
                ctx.strokeStyle = '#f472b6';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(x + w + 3, padTop);
                ctx.lineTo(x + w + 3, H - padBot);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // Etiqueta de silaba formateada
            const label = LyricsAligner.formatSyllableToken(vn);
            ctx.fillStyle = isSelected ? '#fde047' : '#f8fafc';
            ctx.fillText(label, x + 2, y + tubeH + 4);
        });

        // 4. Linea de cabezal de reproduccion en tiempo real
        if (currentTimeSec >= startSec && currentTimeSec <= endSec) {
            const px = ((currentTimeSec - startSec) / winSec) * W;
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(px, 0);
            ctx.lineTo(px, H);
            ctx.stroke();
        }
    }
}

window.HighwayVisualizer = HighwayVisualizer;
