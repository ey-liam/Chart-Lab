/**
 * Chart-Lab Studio - Motor Visual HiDPI:
 * 1) Vista 3D Multi-Instrumento simultanea (1 a 4 pistas + barra vocal superior estilo YARG/RB)
 * 2) Forma de onda arrastrable con rejilla de compases
 * 3) Escenario Vocal Karaoke en vivo (tubos de tono + silaba activa iluminada)
 * 4) Piano Roll Vocal interactivo con onda de audio superpuesta y arrastre directo (mover tiempo, tono y duracion)
 * Autor: Ey-Liam
 */
class HighwayVisualizer {
    constructor(highwayCanvasId, waveformCanvasId, vocalCanvasId, vocalStageCanvasId = null) {
        this.hwCanvas = document.getElementById(highwayCanvasId);
        this.wfCanvas = document.getElementById(waveformCanvasId);
        this.vcCanvas = document.getElementById(vocalCanvasId);
        this.vsCanvas = vocalStageCanvasId ? document.getElementById(vocalStageCanvasId) : null;

        this.FRET_COLORS_5 = ['#10b981', '#ef4444', '#f59e0b', '#3b82f6', '#f97316'];
        this.DRUM_COLORS = ['#f59e0b', '#ef4444', '#facc15', '#3b82f6', '#10b981'];
        this.FRET_COLORS_6 = ['#f8fafc', '#f8fafc', '#f8fafc', '#475569', '#475569', '#475569'];

        this.vocalHitBoxes = [];
        this.selectedVocalIndex = -1;
        this.onVocalNoteClick = null;
        this.onVocalNoteDrag = null;
        this.highwayHitBoxes = [];
        this.selectedHighwayNote = null; // { instKey, diff, noteIndex }
        this.onHighwayNoteClick = null;
        this.onWaveformOffsetDrag = null;
        this.onWaveformSeek = null;

        // Multimedia de fondo en vivo detras de las autopistas 3D (video.mp4 / background.png)
        this.stageVideoEl = null;
        this.stageBackgroundImg = null;
        this.stageMediaEnabled = true;
        this.stageMediaDim = 0.58; // Oscurecimiento sobre el video/fondo para maxima legibilidad de gemas

        this._wfLastState = { zoomSec: 8, currentTimeSec: 0, offsetMs: 0, durationSec: 180 };
        this._vcLastState = { startSec: 0, winSec: 10, minP: 48, maxP: 84, padTop: 30, usableH: 150 };

        this.setupHiDPICanvas(this.hwCanvas);
        this.setupHiDPICanvas(this.wfCanvas);
        this.setupHiDPICanvas(this.vcCanvas);
        this.setupHiDPICanvas(this.vsCanvas);

        this.bindHighwayInteraction();
        this.bindWaveformInteraction();
        this.bindVocalRollInteraction();
    }

    bindHighwayInteraction() {
        if (!this.hwCanvas) return;
        const hitTest = (mx, my) => {
            for (let i = this.highwayHitBoxes.length - 1; i >= 0; i--) {
                const b = this.highwayHitBoxes[i];
                if (mx >= b.x - b.rx - 8 && mx <= b.x + b.rx + 8 && my >= b.y - b.ry - 8 && my <= b.y + b.ry + 8) {
                    return b;
                }
            }
            return null;
        };

        this.hwCanvas.addEventListener('mousemove', (e) => {
            const rect = this.hwCanvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const mx = (e.clientX - rect.left) * dpr;
            const my = (e.clientY - rect.top) * dpr;
            this.hwCanvas.style.cursor = hitTest(mx, my) ? 'pointer' : 'default';
        });

        this.hwCanvas.addEventListener('click', (e) => {
            const rect = this.hwCanvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const mx = (e.clientX - rect.left) * dpr;
            const my = (e.clientY - rect.top) * dpr;
            const hit = hitTest(mx, my);
            if (hit) {
                this.selectedHighwayNote = { instKey: hit.instKey, diff: hit.diff, noteIndex: hit.noteIndex };
                if (this.onHighwayNoteClick) this.onHighwayNoteClick(this.selectedHighwayNote);
            } else {
                this.selectedHighwayNote = null;
                if (this.onHighwayNoteClick) this.onHighwayNoteClick(null);
            }
        });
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
                this.onWaveformOffsetDrag(Math.round(startOffsetMs + dx * msPerPx));
            }
        });

        window.addEventListener('mouseup', (e) => {
            if (!isDragging) return;
            isDragging = false;
            this.wfCanvas.style.cursor = 'grab';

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
        let dragMode = null; // 'move' | 'resize'
        let dragIndex = -1;
        let startMx = 0;
        let startMy = 0;
        let origStartSec = 0;
        let origDurSec = 0;
        let origPitch = 64;
        let didDrag = false;

        const hitTest = (mx, my) => {
            for (let i = this.vocalHitBoxes.length - 1; i >= 0; i--) {
                const b = this.vocalHitBoxes[i];
                if (mx >= b.x - 5 && mx <= b.x + b.w + 8 && my >= b.y - 10 && my <= b.y + b.h + 10) {
                    const isRightEdge = (mx >= b.x + b.w - 10);
                    return { box: b, mode: isRightEdge ? 'resize' : 'move' };
                }
            }
            return null;
        };

        this.vcCanvas.addEventListener('mousemove', (e) => {
            const rect = this.vcCanvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const mx = (e.clientX - rect.left) * dpr;
            const my = (e.clientY - rect.top) * dpr;

            if (!dragMode) {
                const hit = hitTest(mx, my);
                if (!hit) this.vcCanvas.style.cursor = 'default';
                else this.vcCanvas.style.cursor = hit.mode === 'resize' ? 'ew-resize' : 'grab';
                return;
            }

            const dx = mx - startMx;
            const dy = my - startMy;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) didDrag = true;
            if (!didDrag || !this.onVocalNoteDrag) return;

            const st = this._vcLastState;
            const secPerPx = st.winSec / Math.max(1, this.vcCanvas.width);

            if (dragMode === 'resize') {
                const newDurSec = Math.max(0.06, origDurSec + dx * secPerPx);
                this.onVocalNoteDrag(dragIndex, { mode: 'resize', newDurSec });
            } else if (dragMode === 'move') {
                const newStartSec = Math.max(0, origStartSec + dx * secPerPx);
                const range = Math.max(14, st.maxP - st.minP);
                const semiPerPx = range / Math.max(1, st.usableH);
                const newPitch = Math.max(36, Math.min(96, Math.round(origPitch - dy * semiPerPx)));
                this.onVocalNoteDrag(dragIndex, { mode: 'move', newStartSec, newPitch });
            }
        });

        this.vcCanvas.addEventListener('mousedown', (e) => {
            const rect = this.vcCanvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const mx = (e.clientX - rect.left) * dpr;
            const my = (e.clientY - rect.top) * dpr;
            const hit = hitTest(mx, my);
            if (!hit) return;

            dragMode = hit.mode;
            dragIndex = hit.box.index;
            startMx = mx;
            startMy = my;
            origStartSec = hit.box.tStart;
            origDurSec = hit.box.tDur;
            origPitch = hit.box.pitch;
            didDrag = false;
            this.selectedVocalIndex = dragIndex;
            this.vcCanvas.style.cursor = dragMode === 'resize' ? 'ew-resize' : 'grabbing';
        });

        window.addEventListener('mouseup', () => {
            if (!dragMode) return;
            const clickedIdx = dragIndex;
            const wasDrag = didDrag;
            dragMode = null;
            dragIndex = -1;
            this.vcCanvas.style.cursor = 'default';

            if (!wasDrag && this.onVocalNoteClick && clickedIdx >= 0) {
                this.onVocalNoteClick(clickedIdx);
            } else if (wasDrag && this.onVocalNoteDrag && clickedIdx >= 0) {
                this.onVocalNoteDrag(clickedIdx, { mode: 'commit' });
            }
        });
    }

    /**
     * Renderiza 1 o multiples pistas 3D (Banda Completa) lado a lado + barra vocal superior sincronizada
     * @param {Array} highwayList - [{ instKey, label, diff, trackData, instMeta }]
     */
    renderMultiHighwayStage(highwayList, vocalNotes, vocalPhrases, parsedMidi, currentTimeSec, windowSec = 1.8, beatTimesSec = [], offsetMs = 0, showTopVocals = true) {
        if (!this.hwCanvas) return;
        const ctx = this.hwCanvas.getContext('2d');
        const W = this.hwCanvas.width;
        const H = this.hwCanvas.height;
        if (W === 0 || H === 0) return;

        ctx.clearRect(0, 0, W, H);

        // Fondo de escenario: Video sincronizado > Imagen de fondo > Iluminacion radial de estudio
        const bg = ctx.createRadialGradient(W * 0.5, H * 0.25, 10, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
        bg.addColorStop(0, '#0f1a31');
        bg.addColorStop(0.55, '#070c17');
        bg.addColorStop(1, '#03050a');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        if (this.stageMediaEnabled) {
            const drawCover = (src, sw, sh) => {
                if (!sw || !sh) return;
                const scale = Math.max(W / sw, H / sh);
                const dw = sw * scale;
                const dh = sh * scale;
                const dx = (W - dw) / 2;
                const dy = (H - dh) / 2;
                ctx.drawImage(src, dx, dy, dw, dh);
                ctx.fillStyle = `rgba(3, 6, 14, ${Math.max(0.15, Math.min(0.92, this.stageMediaDim))})`;
                ctx.fillRect(0, 0, W, H);
            };

            if (this.stageVideoEl && this.stageVideoEl.readyState >= 2 && this.stageVideoEl.videoWidth > 0) {
                drawCover(this.stageVideoEl, this.stageVideoEl.videoWidth, this.stageVideoEl.videoHeight);
            } else if (this.stageBackgroundImg && this.stageBackgroundImg.complete && this.stageBackgroundImg.naturalWidth > 0) {
                drawCover(this.stageBackgroundImg, this.stageBackgroundImg.naturalWidth, this.stageBackgroundImg.naturalHeight);
            }
        }

        const chartTimeSec = currentTimeSec - (offsetMs || 0) / 1000;
        const hasVocals = showTopVocals && Array.isArray(vocalNotes) && vocalNotes.length > 0 && parsedMidi;
        const vocalHeaderH = hasVocals ? Math.round(H * 0.19) : 0;
        this.highwayHitBoxes = [];

        // 1. Barra Vocal Superior estilo Rock Band / YARG (si hay vocales activas)
        if (hasVocals) {
            this.drawCompactVocalStrip(ctx, 0, 0, W, vocalHeaderH, vocalNotes, vocalPhrases, parsedMidi, chartTimeSec);
        }

        const list = (highwayList && highwayList.length > 0) ? highwayList.slice(0, 4) : [];
        if (list.length === 0) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = `600 ${Math.round(H * 0.036)}px Inter, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Abre un archivo MIDI, un chart existente o pulsa Demo para ver las pistas 3D aqui', W / 2, H * 0.55);
            return;
        }

        // 2. Dividir escenario en N carriles 3D limpios lado a lado
        const count = list.length;
        const stageTop = vocalHeaderH + 8;
        const stageH = H - stageTop;
        const colW = W / count;

        list.forEach((item, idx) => {
            const x0 = idx * colW;
            if (idx > 0) {
                ctx.strokeStyle = 'rgba(51, 65, 85, 0.32)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x0, stageTop + 12);
                ctx.lineTo(x0, H - 12);
                ctx.stroke();
            }

            this.drawSingleHighwayViewport(
                ctx,
                x0,
                stageTop,
                colW,
                stageH,
                item,
                chartTimeSec,
                windowSec,
                beatTimesSec,
                count > 1
            );
        });
    }

    drawSingleHighwayViewport(ctx, x0, y0, vw, vh, item, chartTimeSec, windowSec, beatTimesSec, isMultiMode) {
        const trackData = item.trackData || null;
        const notes = trackData && trackData.notes ? trackData.notes : [];
        const starPower = trackData && trackData.starPower ? trackData.starPower : [];
        const instMeta = item.instMeta || { lanes: 5, isGhl: false, category: 'fretted', label: 'Guitarra' };

        const isGhl = !!instMeta.isGhl;
        const isDrums = instMeta.category === 'drums';
        const laneCount = isDrums ? 4 : (instMeta.lanes || 5);
        const visualLanes = isGhl ? 3 : laneCount;

        // Geometria 3D proporcional adaptada a 1 pista o hasta 4 pistas simultaneas
        const maxBoardW = isMultiMode
            ? Math.min(vw * 0.88, vh * 0.82)
            : Math.min(vw * 0.72, vh * 1.04);
        const topWidth = maxBoardW * 0.33;
        const bottomWidth = maxBoardW * 0.92;
        const horizonY = y0 + vh * 0.11;
        const strikeY = y0 + vh * 0.88;
        const centerX = x0 + vw * 0.5;

        const projectY = (tSec) => {
            const norm = Math.max(0, Math.min(1, (tSec - chartTimeSec) / windowSec));
            const persp = 1 - Math.pow(norm, 0.76);
            return horizonY + persp * (strikeY - horizonY);
        };

        const widthAtY = (y) => {
            const t = (y - horizonY) / (strikeY - horizonY);
            return topWidth + t * (bottomWidth - topWidth);
        };

        // Etiqueta superior limpia del instrumento y dificultad
        const titleText = `${(item.label || instMeta.label).split(' (')[0].toUpperCase()}  |  ${(item.diff || 'Expert').toUpperCase()}`;
        const pillFont = Math.max(10, Math.round(vh * (isMultiMode ? 0.025 : 0.028)));
        ctx.font = `700 ${pillFont}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = ctx.measureText(titleText).width + 20;
        const pillH = pillFont + 10;
        const pillY = y0 + Math.max(4, (horizonY - y0 - pillH) * 0.45);

        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = isDrums ? 'rgba(245, 158, 11, 0.5)' : 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(centerX - tw / 2, pillY, tw, pillH, 6);
        else ctx.rect(centerX - tw / 2, pillY, tw, pillH);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(titleText, centerX, pillY + pillH / 2 + 0.5);

        // Resplandor Star Power activo
        const inStarPower = starPower.some(sp => chartTimeSec >= (sp.timeSec ?? -1) && chartTimeSec <= (sp.endSec ?? -1));

        // 1. Superficie del diapason con degradado profundo
        const grad = ctx.createLinearGradient(0, horizonY, 0, strikeY);
        if (inStarPower) {
            grad.addColorStop(0, '#071b2d');
            grad.addColorStop(0.6, '#0d2944');
            grad.addColorStop(1, '#103759');
        } else {
            grad.addColorStop(0, '#070b14');
            grad.addColorStop(0.5, '#101829');
            grad.addColorStop(1, '#162136');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(centerX - topWidth / 2, horizonY);
        ctx.lineTo(centerX + topWidth / 2, horizonY);
        ctx.lineTo(centerX + bottomWidth / 2, strikeY);
        ctx.lineTo(centerX - bottomWidth / 2, strikeY);
        ctx.closePath();
        ctx.fill();

        // Tinte ultra-sutil por carril
        for (let i = 0; i < visualLanes; i++) {
            const r1 = i / visualLanes - 0.5;
            const r2 = (i + 1) / visualLanes - 0.5;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.08)';
            ctx.beginPath();
            ctx.moveTo(centerX + r1 * topWidth, horizonY);
            ctx.lineTo(centerX + r2 * topWidth, horizonY);
            ctx.lineTo(centerX + r2 * bottomWidth, strikeY);
            ctx.lineTo(centerX + r1 * bottomWidth, strikeY);
            ctx.closePath();
            ctx.fill();
        }

        // Lineas divisorias de carril
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1;
        for (let i = 1; i < visualLanes; i++) {
            const ratio = i / visualLanes - 0.5;
            ctx.beginPath();
            ctx.moveTo(centerX + ratio * topWidth, horizonY);
            ctx.lineTo(centerX + ratio * bottomWidth, strikeY);
            ctx.stroke();
        }

        // Rieles metalicos laterales con brillo neon
        ctx.save();
        ctx.strokeStyle = inStarPower ? '#22d3ee' : (isDrums ? '#f59e0b' : '#38bdf8');
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = inStarPower ? 14 : 8;
        ctx.lineWidth = Math.max(2, bottomWidth * 0.009);
        ctx.beginPath();
        ctx.moveTo(centerX - topWidth / 2, horizonY);
        ctx.lineTo(centerX - bottomWidth / 2, strikeY);
        ctx.moveTo(centerX + topWidth / 2, horizonY);
        ctx.lineTo(centerX + bottomWidth / 2, strikeY);
        ctx.stroke();
        ctx.restore();

        // 2. Lineas de compas y pulso
        if (Array.isArray(beatTimesSec) && beatTimesSec.length > 0) {
            for (let b = 0; b < beatTimesSec.length; b++) {
                const bt = beatTimesSec[b];
                if (bt < chartTimeSec) continue;
                if (bt > chartTimeSec + windowSec) break;
                const y = projectY(bt);
                const bw = widthAtY(y);
                const isMeasure = (b % 4 === 0);
                ctx.strokeStyle = isMeasure ? 'rgba(248, 250, 252, 0.42)' : 'rgba(148, 163, 184, 0.14)';
                ctx.lineWidth = isMeasure ? 2 : 1;
                ctx.beginPath();
                ctx.moveTo(centerX - bw / 2, y);
                ctx.lineTo(centerX + bw / 2, y);
                ctx.stroke();
            }
        }

        // 3. Linea de golpeo y Receptores 3D
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(centerX - bottomWidth / 2, strikeY);
        ctx.lineTo(centerX + bottomWidth / 2, strikeY);
        ctx.stroke();

        for (let i = 0; i < visualLanes; i++) {
            const laneRatio = (i + 0.5) / visualLanes - 0.5;
            const rx = centerX + laneRatio * bottomWidth;
            const rRadiusX = (bottomWidth / visualLanes) * 0.35;
            const rRadiusY = rRadiusX * 0.44;
            const col = isDrums
                ? this.DRUM_COLORS[i + 1]
                : (isGhl ? '#cbd5e1' : (this.FRET_COLORS_5[i] || '#38bdf8'));

            ctx.fillStyle = '#090f1d';
            ctx.beginPath();
            ctx.ellipse(rx, strikeY, rRadiusX, rRadiusY, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = col;
            ctx.lineWidth = Math.max(2, bottomWidth * 0.008);
            ctx.stroke();

            ctx.fillStyle = col;
            ctx.globalAlpha = 0.25;
            ctx.beginPath();
            ctx.ellipse(rx, strikeY, rRadiusX * 0.5, rRadiusY * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }

        // 4. Notas, Sustains y Destellos 3D
        for (let i = 0; i < notes.length; i++) {
            const n = notes[i];
            const noteEndSec = n.timeSec + (n.sustainSec || 0);
            if (noteEndSec < chartTimeSec - 0.05) continue;
            if (n.timeSec > chartTimeSec + windowSec) break;

            const clampedHeadTime = Math.max(chartTimeSec, n.timeSec);
            const headY = projectY(clampedHeadTime);
            const boardWAtHead = widthAtY(headY);
            const depthScale = (headY - horizonY) / (strikeY - horizonY);

            const isSelectedNote = !!(
                this.selectedHighwayNote &&
                this.selectedHighwayNote.instKey === item.instKey &&
                this.selectedHighwayNote.diff === item.diff &&
                this.selectedHighwayNote.noteIndex === i
            );

            // Nota abierta o Bombo
            if ((!isDrums && n.fret === 7) || (isDrums && n.fret === 0)) {
                const barColor = isDrums ? '#f59e0b' : '#c084fc';
                const barH = Math.max(5, vh * 0.02 * (0.35 + 0.65 * depthScale));
                this.highwayHitBoxes.push({
                    instKey: item.instKey, diff: item.diff, noteIndex: i,
                    x: centerX, y: headY, rx: boardWAtHead * 0.47, ry: Math.max(10, barH)
                });
                ctx.save();
                ctx.shadowColor = isSelectedNote ? '#fde047' : barColor;
                ctx.shadowBlur = isSelectedNote ? 18 : 10;
                ctx.fillStyle = barColor;
                ctx.fillRect(centerX - boardWAtHead * 0.47, headY - barH / 2, boardWAtHead * 0.94, barH);
                ctx.fillStyle = 'rgba(255,255,255,0.55)';
                ctx.fillRect(centerX - boardWAtHead * 0.45, headY - barH * 0.28, boardWAtHead * 0.90, barH * 0.26);
                if (isSelectedNote) {
                    ctx.strokeStyle = '#fde047';
                    ctx.lineWidth = 2.5;
                    ctx.strokeRect(centerX - boardWAtHead * 0.49, headY - barH * 0.8, boardWAtHead * 0.98, barH * 1.6);
                }
                ctx.restore();
                continue;
            }

            const laneIdx = isDrums
                ? Math.max(0, Math.min(3, n.fret - 1))
                : (isGhl ? (n.fret % 3) : Math.min(visualLanes - 1, n.fret));
            const laneRatio = (laneIdx + 0.5) / visualLanes - 0.5;
            const xHead = centerX + laneRatio * boardWAtHead;
            const color = inStarPower
                ? '#22d3ee'
                : (isDrums
                    ? (this.DRUM_COLORS[Math.min(4, n.fret)] || '#38bdf8')
                    : (isGhl ? this.FRET_COLORS_6[n.fret % 6] : (this.FRET_COLORS_5[laneIdx] || '#38bdf8')));

            // Haz de Sustain con brillo exterior
            if (n.sustainSec > 0.04) {
                const tailTime = Math.min(chartTimeSec + windowSec, noteEndSec);
                const tailY = projectY(tailTime);
                const boardWAtTail = widthAtY(tailY);
                const xTail = centerX + laneRatio * boardWAtTail;
                const tailW = Math.max(4, (boardWAtHead / visualLanes) * 0.22);

                ctx.save();
                ctx.strokeStyle = color;
                ctx.shadowColor = color;
                ctx.shadowBlur = 8;
                ctx.globalAlpha = 0.85;
                ctx.lineWidth = tailW;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(xHead, headY);
                ctx.lineTo(xTail, tailY);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(255,255,255,0.55)';
                ctx.lineWidth = Math.max(1.5, tailW * 0.32);
                ctx.stroke();
                ctx.restore();
            }

            // Destello de impacto al cruzar strikeline
            if (Math.abs(n.timeSec - chartTimeSec) < 0.06) {
                const fxR = (bottomWidth / visualLanes) * 0.56;
                const glow = ctx.createRadialGradient(xHead, strikeY, 2, xHead, strikeY, fxR);
                glow.addColorStop(0, '#ffffff');
                glow.addColorStop(0.35, color);
                glow.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = glow;
                ctx.beginPath();
                ctx.arc(xHead, strikeY, fxR, 0, Math.PI * 2);
                ctx.fill();
            }

            // Gema 3D brillante con reflejo especular
            if (n.timeSec >= chartTimeSec - 0.03) {
                const rx = (boardWAtHead / visualLanes) * 0.35;
                const ry = rx * 0.52;
                this.highwayHitBoxes.push({
                    instKey: item.instKey, diff: item.diff, noteIndex: i,
                    x: xHead, y: headY, rx: Math.max(12, rx * 1.15), ry: Math.max(10, ry * 1.35)
                });

                ctx.save();
                ctx.shadowColor = isSelectedNote ? '#fde047' : color;
                ctx.shadowBlur = isSelectedNote ? 18 : 7;

                if (isSelectedNote) {
                    ctx.strokeStyle = '#fde047';
                    ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.ellipse(xHead, headY, rx * 1.32, ry * 1.4, 0, 0, Math.PI * 2);
                    ctx.stroke();
                }

                if (isDrums && n.cymbalFlag) {
                    // Platillo Pro Drums metalico
                    ctx.fillStyle = color;
                    ctx.beginPath();
                    ctx.ellipse(xHead, headY, rx * 1.1, ry * 0.72, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = Math.max(1.5, rx * 0.12);
                    ctx.stroke();
                    ctx.fillStyle = '#090e1a';
                    ctx.beginPath();
                    ctx.ellipse(xHead, headY, rx * 0.28, ry * 0.26, 0, 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    // Base oscura 3D (efecto volumen)
                    ctx.fillStyle = '#04070e';
                    ctx.beginPath();
                    ctx.ellipse(xHead, headY + ry * 0.18, rx * 1.02, ry * 0.98, 0, 0, Math.PI * 2);
                    ctx.fill();

                    // Cuerpo de la gema
                    ctx.fillStyle = color;
                    ctx.beginPath();
                    ctx.ellipse(xHead, headY, rx, ry, 0, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.strokeStyle = 'rgba(255,255,255,0.78)';
                    ctx.lineWidth = Math.max(1.2, rx * 0.09);
                    ctx.stroke();

                    // Nucleo (HOPO blanco, Tap cian, Normal negro brillante)
                    ctx.fillStyle = n.isTap ? '#22d3ee' : (n.isHopo ? '#ffffff' : '#0b1222');
                    ctx.beginPath();
                    ctx.ellipse(xHead, headY - ry * 0.04, rx * 0.48, ry * 0.45, 0, 0, Math.PI * 2);
                    ctx.fill();

                    // Reflejo especular superior
                    ctx.fillStyle = 'rgba(255,255,255,0.48)';
                    ctx.beginPath();
                    ctx.ellipse(xHead - rx * 0.14, headY - ry * 0.34, rx * 0.34, ry * 0.18, -0.15, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }
        }
    }

    /**
     * Barra Vocal superior compacta estilo YARG / Rock Band para el escenario Multi-Pista
     */
    drawCompactVocalStrip(ctx, x0, y0, W, H, vocalNotes, vocalPhrases, parsedMidi, chartTimeSec) {
        ctx.fillStyle = 'rgba(8, 12, 22, 0.94)';
        ctx.fillRect(x0, y0, W, H);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, y0 + H);
        ctx.lineTo(x0 + W, y0 + H);
        ctx.stroke();

        const pitchAreaH = H * 0.58;
        const lyricY = y0 + H * 0.80;
        const nowX = x0 + W * 0.22;
        const winSec = 5.5;
        const startSec = chartTimeSec - winSec * 0.22;
        const endSec = startSec + winSec;

        // Rango de tonos visible
        let minP = 54, maxP = 82;
        vocalNotes.forEach(n => {
            if (n.pitch < minP) minP = n.pitch;
            if (n.pitch > maxP) maxP = n.pitch;
        });
        const range = Math.max(12, maxP - minP + 4);
        const pToY = (p) => y0 + 8 + (pitchAreaH - 14) - ((p - minP) / range) * (pitchAreaH - 14);

        // Conectores slide (+) y tubos tonales en movimiento
        for (let i = 0; i < vocalNotes.length; i++) {
            const vn = vocalNotes[i];
            const t1 = parsedMidi.tickToSeconds(vn.tick);
            const t2 = parsedMidi.tickToSeconds(vn.tick + vn.durationTicks);
            if (t2 < startSec - 0.5 || t1 > endSec + 0.5) continue;

            const nx1 = x0 + ((t1 - startSec) / winSec) * W;
            const nx2 = Math.max(nx1 + 8, x0 + ((t2 - startSec) / winSec) * W);
            const ny = pToY(vn.pitch);

            if (vn.isSlide && i > 0) {
                const prev = vocalNotes[i - 1];
                const pt2 = parsedMidi.tickToSeconds(prev.tick + prev.durationTicks);
                const px2 = x0 + ((pt2 - startSec) / winSec) * W;
                const py = pToY(prev.pitch);
                ctx.strokeStyle = vn.isWhistle ? '#e879f9' : '#38bdf8';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(px2, py);
                ctx.bezierCurveTo(px2 + (nx1 - px2) * 0.5, py, px2 + (nx1 - px2) * 0.5, ny, nx1, ny);
                ctx.stroke();
            }

            const isActive = chartTimeSec >= t1 && chartTimeSec <= t2;
            ctx.fillStyle = isActive ? '#38bdf8' : (vn.isWhistle ? '#8b5cf6' : (vn.isTalkie || vn.isLenientTalkie ? '#d97706' : '#0284c7'));
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(nx1, ny - 4, nx2 - nx1, 8, 4);
            else ctx.rect(nx1, ny - 4, nx2 - nx1, 8);
            ctx.fill();
        }

        // Linea "Ahora" vertical
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(nowX, y0 + 2);
        ctx.lineTo(nowX, y0 + pitchAreaH + 2);
        ctx.stroke();

        // Texto Karaoke de la frase activa con silaba iluminada
        this.drawKaraokePhraseLine(ctx, W * 0.5, lyricY, W * 0.92, vocalNotes, vocalPhrases, parsedMidi, chartTimeSec, Math.max(13, Math.round(H * 0.21)), false);
    }

    /**
     * Escenario Vocal Karaoke dedicada en la Sala Vocales (estilo YARG / Rock Band en vivo!)
     */
    renderLiveVocalStage(vocalNotes, vocalPhrases, parsedMidi, currentTimeSec, offsetMs = 0) {
        if (!this.vsCanvas) return;
        const ctx = this.vsCanvas.getContext('2d');
        const W = this.vsCanvas.width;
        const H = this.vsCanvas.height;
        if (W === 0 || H === 0) return;

        ctx.clearRect(0, 0, W, H);
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, '#0a1224');
        grad.addColorStop(1, '#060a14');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        if (!vocalNotes || vocalNotes.length === 0 || !parsedMidi) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = `600 ${Math.round(H * 0.14)}px Inter, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Vista Previa Karaoke Vocal (YARG / Rock Band) — sincroniza o selecciona una pista vocal para previsualizar aqui', W / 2, H / 2);
            return;
        }

        const chartSec = currentTimeSec - (offsetMs || 0) / 1000;
        const pitchH = H * 0.54;
        const nowX = W * 0.20;
        const winSec = 5.0;
        const startSec = chartSec - winSec * 0.20;
        const endSec = startSec + winSec;

        // Pentagrama sutil
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = 1;
        for (let r = 1; r <= 4; r++) {
            const ly = (pitchH / 5) * r;
            ctx.beginPath();
            ctx.moveTo(0, ly);
            ctx.lineTo(W, ly);
            ctx.stroke();
        }

        let minP = 54, maxP = 84;
        vocalNotes.forEach(n => {
            if (n.pitch < minP) minP = n.pitch;
            if (n.pitch > maxP) maxP = n.pitch;
        });
        const range = Math.max(12, maxP - minP + 4);
        const pToY = (p) => 10 + (pitchH - 20) - ((p - minP) / range) * (pitchH - 20);

        // Tubos deslizantes + conectores de slide + onda de vibrato
        for (let i = 0; i < vocalNotes.length; i++) {
            const vn = vocalNotes[i];
            const t1 = parsedMidi.tickToSeconds(vn.tick);
            const t2 = parsedMidi.tickToSeconds(vn.tick + vn.durationTicks);
            if (t2 < startSec - 0.5 || t1 > endSec + 0.5) continue;

            const x1 = ((t1 - startSec) / winSec) * W;
            const x2 = Math.max(x1 + 10, ((t2 - startSec) / winSec) * W);
            const y = pToY(vn.pitch);

            if (vn.isSlide && i > 0) {
                const prev = vocalNotes[i - 1];
                const pt2 = parsedMidi.tickToSeconds(prev.tick + prev.durationTicks);
                const px2 = ((pt2 - startSec) / winSec) * W;
                const py = pToY(prev.pitch);
                ctx.strokeStyle = vn.isWhistle ? '#e879f9' : '#38bdf8';
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(px2, py);
                ctx.bezierCurveTo(px2 + (x1 - px2) * 0.45, py, px2 + (x1 - px2) * 0.55, y, x1, y);
                ctx.stroke();
            }

            const isActive = chartSec >= t1 && chartSec <= t2;
            const isPast = chartSec > t2;
            ctx.save();
            if (isActive) {
                ctx.shadowColor = vn.isWhistle ? '#e879f9' : '#38bdf8';
                ctx.shadowBlur = 12;
            }
            ctx.fillStyle = isActive
                ? '#f0f9ff'
                : (isPast ? 'rgba(56, 189, 248, 0.38)' : (vn.isWhistle ? '#8b5cf6' : (vn.isTalkie || vn.isLenientTalkie ? '#d97706' : '#0284c7')));
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(x1, y - 5, x2 - x1, 10, 5);
            else ctx.rect(x1, y - 5, x2 - x1, 10);
            ctx.fill();
            ctx.restore();
        }

        // Linea de canto activa + aguja tonal brillante cuando hay nota activa
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(nowX, 4);
        ctx.lineTo(nowX, pitchH);
        ctx.stroke();

        const activeNote = vocalNotes.find(vn => {
            const t1 = parsedMidi.tickToSeconds(vn.tick);
            const t2 = parsedMidi.tickToSeconds(vn.tick + vn.durationTicks);
            return chartSec >= t1 && chartSec <= t2;
        });
        if (activeNote) {
            const ny = pToY(activeNote.pitch);
            ctx.save();
            ctx.shadowColor = activeNote.isWhistle ? '#e879f9' : '#38bdf8';
            ctx.shadowBlur = 14;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(nowX, ny, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // Insignia en vivo del tono y tecnica vocal activa (esquina superior derecha)
            const pName = MidiParser.pitchToNoteName(activeNote.pitch);
            let techLabel = pName;
            let badgeBg = 'rgba(14, 165, 233, 0.25)';
            let badgeFg = '#7dd3fc';
            if (activeNote.isWhistle) { techLabel = `${pName}  WHISTLE`; badgeBg = 'rgba(167, 139, 250, 0.32)'; badgeFg = '#f0abfc'; }
            else if (activeNote.isSlide) { techLabel = `${pName}  SLIDE +`; badgeBg = 'rgba(34, 211, 238, 0.28)'; badgeFg = '#67e8f9'; }
            else if (activeNote.isVibrato) { techLabel = `${pName}  VIBRATO`; badgeBg = 'rgba(56, 189, 248, 0.28)'; badgeFg = '#bae6fd'; }
            else if (activeNote.isTalkie || activeNote.isLenientTalkie) { techLabel = `TALKIE`; badgeBg = 'rgba(245, 158, 11, 0.28)'; badgeFg = '#fde68a'; }

            ctx.font = `700 ${Math.max(10, Math.round(H * 0.11))}px JetBrains Mono, monospace`;
            const bw = ctx.measureText(techLabel).width + 14;
            const bh = Math.max(16, Math.round(H * 0.19));
            ctx.fillStyle = badgeBg;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(W - bw - 8, 6, bw, bh, 5);
            else ctx.rect(W - bw - 8, 6, bw, bh);
            ctx.fill();
            ctx.fillStyle = badgeFg;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(techLabel, W - bw / 2 - 8, 6 + bh / 2);
        }

        // Separador entre tubos y Karaoke
        ctx.strokeStyle = 'rgba(30, 41, 59, 0.9)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, pitchH + 2);
        ctx.lineTo(W, pitchH + 2);
        ctx.stroke();

        // 2 lineas de Karaoke (frase actual iluminada + siguiente frase en vista previa)
        this.drawKaraokePhraseLine(ctx, W * 0.5, pitchH + (H - pitchH) * 0.36, W * 0.94, vocalNotes, vocalPhrases, parsedMidi, chartSec, Math.max(15, Math.round(H * 0.165)), true);
    }

    drawKaraokePhraseLine(ctx, centerX, yMain, maxW, vocalNotes, vocalPhrases, parsedMidi, chartSec, fontSize, showNextPhrase) {
        if (!vocalPhrases || vocalPhrases.length === 0) return;

        // Buscar frase actual o la proxima mas cercana
        let activeIdx = vocalPhrases.findIndex(ph => {
            const s = parsedMidi.tickToSeconds(ph.startTick);
            const e = parsedMidi.tickToSeconds(ph.endTick);
            return chartSec >= s - 0.35 && chartSec <= e + 0.45;
        });
        if (activeIdx < 0) {
            activeIdx = vocalPhrases.findIndex(ph => parsedMidi.tickToSeconds(ph.startTick) >= chartSec);
        }
        if (activeIdx < 0) activeIdx = vocalPhrases.length - 1;

        const activePh = vocalPhrases[activeIdx];
        const phraseNotes = vocalNotes.filter(n => n.phraseIdx === activePh.phraseIdx);

        ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
        ctx.textBaseline = 'middle';

        // Construir piezas visuales uniendo guiones '-' sin espacio extra
        const segments = [];
        phraseNotes.forEach(n => {
            if (n.isSlide) {
                if (segments.length > 0) {
                    segments[segments.length - 1].endSec = parsedMidi.tickToSeconds(n.tick + n.durationTicks);
                }
                return;
            }
            const raw = LyricsAligner.formatSyllableToken(n);
            const t1 = parsedMidi.tickToSeconds(n.tick);
            const t2 = parsedMidi.tickToSeconds(n.tick + n.durationTicks);
            const endsHyphen = raw.endsWith('-') || raw.includes('-#') || raw.includes('-^');
            const display = raw.replace(/[#\^%]/g, '').replace(/-$/, '').replace(/=$/, '-');
            segments.push({
                text: endsHyphen ? display : `${display} `,
                startSec: t1,
                endSec: t2,
                isWhistle: n.isWhistle
            });
        });

        const totalW = Math.min(maxW, segments.reduce((a, s) => a + ctx.measureText(s.text).width, 0));
        let curX = centerX - totalW / 2;
        ctx.textAlign = 'left';

        segments.forEach(seg => {
            const sw = ctx.measureText(seg.text).width;
            const isNow = chartSec >= seg.startSec && chartSec <= seg.endSec;
            const isSung = chartSec > seg.endSec;

            if (isNow) {
                const dur = Math.max(0.05, seg.endSec - seg.startSec);
                const prog = Math.max(0, Math.min(1, (chartSec - seg.startSec) / dur));

                // Fondo sutil de la silaba activa
                ctx.fillStyle = seg.isWhistle ? 'rgba(167, 139, 250, 0.22)' : 'rgba(56, 189, 248, 0.20)';
                ctx.fillRect(curX - 2, yMain - fontSize * 0.62, sw + 2, fontSize * 1.24);

                // Capa base (por cantar)
                ctx.fillStyle = '#e2e8f0';
                ctx.fillText(seg.text, curX, yMain);

                // Barrido progresivo Karaoke izquierda -> derecha con recorte preciso
                ctx.save();
                ctx.beginPath();
                ctx.rect(curX - 2, yMain - fontSize * 0.8, (sw + 2) * prog, fontSize * 1.6);
                ctx.clip();
                ctx.fillStyle = seg.isWhistle ? '#f0abfc' : '#38bdf8';
                ctx.fillText(seg.text, curX, yMain);
                ctx.restore();

                // Linea inferior de progreso Karaoke
                ctx.fillStyle = seg.isWhistle ? '#e879f9' : '#38bdf8';
                ctx.fillRect(curX, yMain + fontSize * 0.56, sw * prog, 2.5);
            } else if (isSung) {
                ctx.fillStyle = '#38bdf8';
                ctx.fillText(seg.text, curX, yMain);
            } else {
                ctx.fillStyle = '#cbd5e1';
                ctx.fillText(seg.text, curX, yMain);
            }
            curX += sw;
        });

        // Mostrar siguiente frase tenue debajo para poder cantar con anticipacion
        if (showNextPhrase && activeIdx + 1 < vocalPhrases.length) {
            const nextPh = vocalPhrases[activeIdx + 1];
            const nextNotes = vocalNotes.filter(n => n.phraseIdx === nextPh.phraseIdx && !n.isSlide);
            const nextText = nextNotes.map(n => {
                const raw = LyricsAligner.formatSyllableToken(n);
                const endsH = raw.endsWith('-') || raw.includes('-#') || raw.includes('-^');
                const disp = raw.replace(/[#\^%]/g, '').replace(/-$/, '').replace(/=$/, '-');
                return endsH ? disp : `${disp} `;
            }).join('').trim();

            ctx.font = `500 ${Math.round(fontSize * 0.72)}px Inter, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillStyle = '#64748b';
            ctx.fillText(`Siguiente: ${nextText.slice(0, 80)}`, centerX, yMain + fontSize * 1.25);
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

        ctx.fillStyle = '#060a14';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, H / 2);
        ctx.lineTo(W, H / 2);
        ctx.stroke();

        // 1. Forma de Onda
        if (peaks && peaks.length > 0 && durationSec > 0) {
            const wfGrad = ctx.createLinearGradient(0, 0, 0, H);
            wfGrad.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
            wfGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.34)');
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
            ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
            ctx.font = `500 ${Math.max(11, Math.round(H * 0.095))}px Inter, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Sin audio cargado (sube song.ogg / .mp3 / .wav en el panel Audio / Stems para ver la forma de onda)', W / 2, H * 0.52);
        }

        // 2. Compases y Pulsos MIDI
        if (Array.isArray(beatTimesSec)) {
            ctx.font = `700 ${Math.max(10, Math.round(H * 0.085))}px JetBrains Mono, monospace`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';

            for (let i = 0; i < beatTimesSec.length; i++) {
                const beatT = beatTimesSec[i] + offsetSec;
                if (beatT < startSec) continue;
                if (beatT > endSec) break;

                const x = ((beatT - startSec) / zoomSec) * W;
                const isMeasure = (i % 4 === 0);
                ctx.strokeStyle = isMeasure ? 'rgba(245, 158, 11, 0.85)' : 'rgba(148, 163, 184, 0.24)';
                ctx.lineWidth = isMeasure ? 2 : 1;
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x, H);
                ctx.stroke();

                if (isMeasure) {
                    ctx.fillStyle = '#fbbf24';
                    ctx.fillText(`M${Math.floor(i / 4) + 1}`, x + 4, 5);
                }
            }
        }

        // 3. Primera nota MIDI (etiqueta arriba para nunca chocar con el texto de ayuda inferior)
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

            ctx.font = `700 ${Math.max(10, Math.round(H * 0.085))}px Inter, system-ui, sans-serif`;
            const lbl = '1a Nota';
            const lw = ctx.measureText(lbl).width + 10;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
            ctx.fillRect(fx + 4, 18, lw, 16);
            ctx.fillStyle = '#c4b5fd';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(lbl, fx + 9, 20);
        }

        // 4. Cabezal central
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(W / 2, 0);
        ctx.lineTo(W / 2, H);
        ctx.stroke();
    }

    /**
     * Piano Roll Vocal Interactivo con forma de onda de audio translucida de fondo
     * y soporte completo de arrastre para mover inicio, tono y duracion con precision.
     */
    renderVocalRibbon(vocalNotes, phrases, parsedMidi, scrollNorm = 0, totalDurationSec = 60, currentTimeSec = 0, isPlaying = false, zoomSec = 10, audioPeaks = null, offsetMs = 0) {
        if (!this.vcCanvas) return;
        const ctx = this.vcCanvas.getContext('2d');
        const W = this.vcCanvas.width;
        const H = this.vcCanvas.height;
        if (W === 0 || H === 0) return;

        ctx.clearRect(0, 0, W, H);
        this.vocalHitBoxes = [];

        const winSec = Math.max(4, zoomSec || 10);
        const startSec = isPlaying
            ? Math.max(0, currentTimeSec - winSec * 0.25)
            : scrollNorm * Math.max(1, totalDurationSec - winSec);
        const endSec = startSec + winSec;

        ctx.fillStyle = '#060a14';
        ctx.fillRect(0, 0, W, H);

        // 0. Forma de onda del audio translucida de fondo (para alinear vocales con exactitud visual!)
        if (audioPeaks && audioPeaks.length > 0 && totalDurationSec > 0) {
            const offsetSec = (offsetMs || 0) / 1000;
            ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
            for (let x = 0; x < W; x += 2) {
                const chartT = startSec + (x / W) * winSec;
                const audioT = chartT + offsetSec;
                if (audioT < 0 || audioT > totalDurationSec) continue;
                const idx = Math.floor((audioT / totalDurationSec) * audioPeaks.length);
                const amp = audioPeaks[idx] || 0;
                const barH = amp * (H * 0.72);
                ctx.fillRect(x, (H - barH) / 2, 1.5, barH);
            }
        }

        if (!vocalNotes || vocalNotes.length === 0 || !parsedMidi) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = `500 ${Math.round(H * 0.095)}px Inter, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Selecciona una pista vocal, pega una letra LRC o pulsa Tap-Sync para editar tubos y slides (+)', W / 2, H / 2);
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

        const padTop = H * 0.15;
        const padBot = H * 0.17;
        const usableH = H - padTop - padBot;
        const pitchToY = (p) => padTop + usableH - ((p - minP) / range) * usableH;

        this._vcLastState = { startSec, winSec, minP, maxP, padTop, usableH };

        // Zona Whistle (C5+)
        if (maxP >= 82) {
            const whistleY = pitchToY(82);
            ctx.fillStyle = 'rgba(167, 139, 250, 0.09)';
            ctx.fillRect(0, padTop, W, Math.max(0, whistleY - padTop));
            ctx.strokeStyle = 'rgba(167, 139, 250, 0.34)';
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(0, whistleY);
            ctx.lineTo(W, whistleY);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = 'rgba(196, 181, 253, 0.8)';
            ctx.font = `700 ${Math.max(10, Math.round(H * 0.052))}px JetBrains Mono, monospace`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            ctx.fillText('WHISTLE (C5+)', W - 8, padTop + 3);
        }

        // Rejilla tonal
        ctx.font = `600 ${Math.max(10, Math.round(H * 0.052))}px JetBrains Mono, monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (let p = 36; p <= 96; p += 6) {
            if (p < minP || p > maxP) continue;
            const y = pitchToY(p);
            const isC = (p % 12 === 0);
            ctx.strokeStyle = isC ? 'rgba(148, 163, 184, 0.2)' : 'rgba(148, 163, 184, 0.07)';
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

        // Corchetes de Frases (Nota 105) y Overdrive (Nota 116)
        (phrases || []).forEach((ph, pIdx) => {
            const pStart = parsedMidi.tickToSeconds(ph.startTick);
            const pEnd = parsedMidi.tickToSeconds(ph.endTick);
            if (pEnd < startSec || pStart > endSec) return;

            const x1 = ((pStart - startSec) / winSec) * W;
            const x2 = ((pEnd - startSec) / winSec) * W;
            ctx.fillStyle = ph.isOverdrive ? 'rgba(34, 211, 238, 0.2)' : 'rgba(148, 163, 184, 0.08)';
            ctx.fillRect(x1, 2, Math.max(4, x2 - x1), padTop - 6);

            ctx.strokeStyle = ph.isOverdrive ? '#22d3ee' : '#475569';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x1, 4);
            ctx.lineTo(x2, 4);
            ctx.stroke();

            ctx.fillStyle = ph.isOverdrive ? '#67e8f9' : '#94a3b8';
            ctx.font = `700 ${Math.max(10, Math.round(H * 0.05))}px JetBrains Mono, monospace`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(ph.isOverdrive ? `F${pIdx + 1} [OD]` : `F${pIdx + 1}`, Math.max(4, x1 + 4), 6);
        });

        // Conectores de Slide (+)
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

            ctx.strokeStyle = cur.isWhistle ? '#e879f9' : '#38bdf8';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.bezierCurveTo(x1 + (x2 - x1) * 0.45, y1, x1 + (x2 - x1) * 0.55, y2, x2, y2);
            ctx.stroke();
        }

        // Tubos Vocales + Tirador de duracion + Etiquetas limpias
        const tubeH = Math.max(14, Math.round(H * 0.075));
        ctx.font = `600 ${Math.max(11, Math.round(H * 0.064))}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        vocalNotes.forEach((vn, idx) => {
            const tStart = parsedMidi.tickToSeconds(vn.tick);
            const tEnd = parsedMidi.tickToSeconds(vn.tick + vn.durationTicks);
            if (tEnd < startSec || tStart > endSec) return;

            const x = ((tStart - startSec) / winSec) * W;
            const w = Math.max(16, ((tEnd - tStart) / winSec) * W);
            const cy = pitchToY(vn.pitch);
            const y = cy - tubeH / 2;

            this.vocalHitBoxes.push({ index: idx, x, y, w, h: tubeH, tStart, tDur: tEnd - tStart, pitch: vn.pitch });

            const isSelected = (idx === this.selectedVocalIndex);
            let fill = '#0284c7';
            let stroke = '#38bdf8';
            if (vn.isTalkie || vn.isLenientTalkie) { fill = '#b45309'; stroke = '#fbbf24'; }
            else if (vn.isWhistle) { fill = '#7c3aed'; stroke = '#e879f9'; }
            else if (vn.isSlide) { fill = '#0369a1'; stroke = '#67e8f9'; }
            else if (vn.isOverdrive) { fill = '#0e7490'; stroke = '#22d3ee'; }

            ctx.fillStyle = fill;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(x, y, w, tubeH, 5);
            else ctx.rect(x, y, w, tubeH);
            ctx.fill();

            ctx.strokeStyle = isSelected ? '#ffffff' : stroke;
            ctx.lineWidth = isSelected ? 2.8 : 1.4;
            ctx.stroke();

            // Tirador derecho de redimensionamiento en nota seleccionada
            if (isSelected) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(x + w - 4, y + 3, 2.5, tubeH - 6);
            }

            // Onda de vibrato
            if (vn.isVibrato && w > 18) {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
                ctx.lineWidth = 1.5;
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

            // Etiqueta de silaba con fondo sutil para legibilidad limpia
            const label = LyricsAligner.formatSyllableToken(vn);
            const lw = ctx.measureText(label).width;
            ctx.fillStyle = 'rgba(6, 10, 20, 0.82)';
            ctx.fillRect(x, y + tubeH + 2, lw + 6, Math.round(H * 0.08));
            ctx.fillStyle = isSelected ? '#fde047' : '#f8fafc';
            ctx.fillText(label, x + 3, y + tubeH + 4);
        });

        // Cabezal de reproduccion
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
