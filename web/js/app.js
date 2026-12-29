/**
 * Chart-Lab Studio - Controlador Principal Unificado
 * Vista Multi-Pista (Banda Completa), Importador Universal, Estudio Vocal Karaoke y Piano Roll Arrastrable
 * Autor: Ey-Liam
 */
document.addEventListener('DOMContentLoaded', () => {
    const audioManager = new AudioManager();
    const visualizer = new HighwayVisualizer('highwayCanvas', 'waveformSyncCanvas', 'vocalPreviewCanvas', 'vocalStageCanvas');
    const historyManager = new HistoryManager(60);

    let projectMode = 'empty'; // 'empty' | 'midi' | 'imported'
    let parsedMidi = null;
    let loadedFileName = '';
    let trackAnalysis = { suggestions: {}, details: {} };
    let trackAssignments = {};
    let generatedCharts = {};
    let perInstrumentTunings = {}; // Ajuste especifico MIDI -> Notas por instrumento
    let committedBaseTuning = CharterEngine.normalizeTuning();
    let vocalNotes = [];
    let vocalPhrases = [];
    let lyricEvents = [];
    let selectedVocalIdx = -1;
    let selectedHwNote = null; // { instKey, diff, noteIndex }
    let sections = [{ tick: 0, name: 'Intro' }];

    let activeRoomId = 'room-project';
    let stageViewMode = 'single'; // 'single' | 'band'
    let selectedMultiInsts = [];
    let selectedHighwayDiff = 'Expert';
    let selectedExportFormat = 'dual';
    let tapSyncActive = false;
    let tapTempoTimestamps = [];
    let vocalDragUndoCaptured = false;

    // ==================== HISTORIAL UNDO / REDO (CTRL+Z / CTRL+Y) ====================
    const captureProjectSnapshot = () => ({
        projectMode,
        trackAssignments: JSON.parse(JSON.stringify(trackAssignments || {})),
        perInstrumentTunings: JSON.parse(JSON.stringify(perInstrumentTunings || {})),
        baseTuning: JSON.parse(JSON.stringify(committedBaseTuning || CharterEngine.DEFAULT_TUNING)),
        generatedCharts: JSON.parse(JSON.stringify(generatedCharts || {})),
        vocalNotes: JSON.parse(JSON.stringify(vocalNotes || [])),
        lyricsText: document.getElementById('lyricsTextInput')?.value || '',
        sections: JSON.parse(JSON.stringify(sections || [])),
        audioOffsetMs: audioManager.offsetMs || 0,
        previewStart: document.getElementById('metaPreviewStart')?.value || '15000',
        leadInTicks: parsedMidi ? (parsedMidi.leadInTicks || 0) : 0,
        tempos: parsedMidi ? JSON.parse(JSON.stringify(parsedMidi.tempos || [])) : [],
        timeSignatures: parsedMidi ? JSON.parse(JSON.stringify(parsedMidi.timeSignatures || [])) : []
    });

    const pushHistory = (label) => {
        if (!parsedMidi) return;
        historyManager.push(label, captureProjectSnapshot());
    };

    const restoreProjectSnapshot = (snap) => {
        if (!snap) return;
        // Revertir desplazamiento Lead-In sobre pistas MIDI base antes de restaurar notas/charts
        if (parsedMidi && typeof snap.leadInTicks === 'number') {
            const dLead = snap.leadInTicks - (parsedMidi.leadInTicks || 0);
            if (dLead !== 0) {
                parsedMidi.shiftAllTicks(dLead);
                parsedMidi.leadInTicks = snap.leadInTicks;
            }
        }
        trackAssignments = snap.trackAssignments || {};
        perInstrumentTunings = snap.perInstrumentTunings || {};
        generatedCharts = snap.generatedCharts || {};
        vocalNotes = snap.vocalNotes || [];
        sections = snap.sections || [{ tick: 0, name: 'Intro' }];

        if (snap.baseTuning) {
            committedBaseTuning = CharterEngine.normalizeTuning(snap.baseTuning);
            applyTuningToUI(committedBaseTuning);
        }
        if (snap.previewStart !== undefined) {
            const prevEl = document.getElementById('metaPreviewStart');
            if (prevEl) prevEl.value = String(snap.previewStart);
        }
        const lyrEl = document.getElementById('lyricsTextInput');
        if (lyrEl) lyrEl.value = snap.lyricsText || '';

        if (parsedMidi && snap.tempos && snap.tempos.length) {
            parsedMidi.tempos = snap.tempos;
            if (snap.timeSignatures && snap.timeSignatures.length) parsedMidi.timeSignatures = snap.timeSignatures;
            MidiParser.attachTimeHelpers(parsedMidi);
            audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
            renderTempoMapTable();
        }
        if (typeof snap.audioOffsetMs === 'number') {
            audioManager.offsetMs = snap.audioOffsetMs;
            const offEl = document.getElementById('audioOffsetMs');
            if (offEl) offEl.value = snap.audioOffsetMs;
        }

        selectedVocalIdx = -1;
        visualizer.selectedVocalIndex = -1;
        selectedHwNote = null;
        visualizer.selectedHighwayNote = null;
        updateHighwayNoteBar();

        if (projectMode === 'midi') renderMidiRoutingTable();
        else if (projectMode === 'imported') renderImportedChartTable();

        updateActiveInstrumentSelectors();
        updateDifficultyComparisonUI();
        updateMetricsPanel();
        rebuildVocalExports();
        updateSelectedVocalInspector();
        renderSectionsTable();
        syncSuggestedTiersToMatrix();
        updateTopbarSummary();
    };

    const updateHistoryButtonsUI = (info) => {
        const uBtn = document.getElementById('btnUndo');
        const rBtn = document.getElementById('btnRedo');
        if (uBtn) {
            uBtn.disabled = !info.undoCount;
            uBtn.title = info.undoCount ? `Deshacer: ${info.undoLabel} (Ctrl+Z) [${info.undoCount}]` : 'Sin acciones para deshacer (Ctrl+Z)';
        }
        if (rBtn) {
            rBtn.disabled = !info.redoCount;
            rBtn.title = info.redoCount ? `Rehacer: ${info.redoLabel} (Ctrl+Y) [${info.redoCount}]` : 'Sin acciones para rehacer (Ctrl+Y)';
        }
    };
    historyManager.onChange = updateHistoryButtonsUI;

    const performUndo = () => {
        if (!historyManager.canUndo()) return;
        const res = historyManager.undo(captureProjectSnapshot());
        if (res) {
            restoreProjectSnapshot(res.state);
            showToast(`Deshecho: ${res.label}`, 'info');
        }
    };

    const performRedo = () => {
        if (!historyManager.canRedo()) return;
        const res = historyManager.redo(captureProjectSnapshot());
        if (res) {
            restoreProjectSnapshot(res.state);
            showToast(`Rehecho: ${res.label}`, 'info');
        }
    };

    document.getElementById('btnUndo')?.addEventListener('click', performUndo);
    document.getElementById('btnRedo')?.addEventListener('click', performRedo);

    const TIER_DEFS = [
        { key: 'diffBand',       label: 'Banda Completa' },
        { key: 'diffGuitar',     label: 'Guitarra Lider' },
        { key: 'diffBass',       label: 'Bajo' },
        { key: 'diffRhythm',     label: 'Guitarra Ritmica' },
        { key: 'diffGuitarCoop', label: 'Guitarra Coop' },
        { key: 'diffDrums',      label: 'Bateria' },
        { key: 'diffDrumsReal',  label: 'Pro Drums' },
        { key: 'diffKeys',       label: 'Teclados' },
        { key: 'diffVocals',     label: 'Voz Principal' },
        { key: 'diffVocalsHarm', label: 'Armonias Vocales' },
        { key: 'diffGuitarGhl',  label: 'Guitarra GHL' },
        { key: 'diffBassGhl',    label: 'Bajo GHL' },
        { key: 'diffDance',      label: 'Baile (Dance)' }
    ];
    const diffTiers = {};
    TIER_DEFS.forEach(d => { diffTiers[d.key] = -1; });

    // ==================== TOASTS ====================
    const showToast = (msg, type = 'info') => {
        const stack = document.getElementById('toastStack');
        if (!stack) return;
        const el = document.createElement('div');
        el.className = `studio-toast ${type}`;
        el.textContent = msg;
        stack.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '0';
            el.style.transition = 'opacity 0.22s ease';
            setTimeout(() => el.remove(), 240);
        }, 3200);
    };

    // ==================== NAVEGACION ====================
    const switchRoom = (roomId) => {
        activeRoomId = roomId;
        document.querySelectorAll('.rail-btn[data-room]').forEach(b => b.classList.toggle('active', b.dataset.room === roomId));
        document.querySelectorAll('.room').forEach(r => r.classList.toggle('active', r.id === roomId));
        setTimeout(() => window.dispatchEvent(new Event('resize')), 25);
    };

    document.querySelectorAll('.rail-btn[data-room]').forEach(btn => {
        btn.addEventListener('click', () => switchRoom(btn.dataset.room));
    });

    document.getElementById('btnWelcomeOpenGuide')?.addEventListener('click', () => switchRoom('room-guide'));

    const markRoomDone = (roomId, isDone) => {
        const btn = document.querySelector(`.rail-btn[data-room="${roomId}"]`);
        if (btn) btn.classList.toggle('done', !!isDone);
    };

    const showActiveProjectWorkspace = () => {
        document.getElementById('welcomeHub')?.classList.add('hidden');
        document.getElementById('activeProjectView')?.classList.remove('hidden');
    };

    document.querySelectorAll('.inspector-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.inspector-tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.inspector-pane').forEach(p => p.classList.remove('active'));
            tab.classList.add('active');
            document.getElementById(tab.dataset.insp)?.classList.add('active');
        });
    });

    const codeModal = document.getElementById('codeModalBackdrop');
    document.getElementById('btnCloseCodeModal')?.addEventListener('click', () => codeModal?.classList.remove('open'));
    codeModal?.addEventListener('click', (e) => { if (e.target === codeModal) codeModal.classList.remove('open'); });

    // ==================== PORTADA ====================
    const albumCanvas = document.getElementById('albumArtCanvas');
    let hasCustomCover = false;

    const drawDefaultCover = (title, artist) => {
        if (!albumCanvas || hasCustomCover) return;
        const w = albumCanvas.width;
        const h = albumCanvas.height;
        const ctx = albumCanvas.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#091124');
        grad.addColorStop(0.55, '#12284a');
        grad.addColorStop(1, '#0284c7');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(10, 10, w - 20, h - 20);

        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 12px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CHART-LAB', w / 2, 42);

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 16px Inter, system-ui, sans-serif';
        ctx.fillText((title || 'Song Title').slice(0, 20), w / 2, h * 0.50);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '500 12px Inter, system-ui, sans-serif';
        ctx.fillText((artist || 'Artist').slice(0, 24), w / 2, h * 0.62);
    };

    const drawImageToCover = (srcUrl, isRemote = false, label = 'Personalizada') => {
        if (!albumCanvas || !srcUrl) return;
        const img = new Image();
        if (isRemote) img.crossOrigin = 'anonymous';
        img.onload = () => {
            hasCustomCover = true;
            const ctx = albumCanvas.getContext('2d');
            ctx.clearRect(0, 0, albumCanvas.width, albumCanvas.height);
            ctx.drawImage(img, 0, 0, albumCanvas.width, albumCanvas.height);
            const st = document.getElementById('assetCoverStatus');
            if (st) st.textContent = label;
        };
        img.onerror = () => {
            if (isRemote) showToast('No se pudo descargar la portada remota por politica CORS.', 'warning');
        };
        img.src = srcUrl;
    };

    drawDefaultCover('Song Title', 'Artist');
    document.getElementById('btnPickCover')?.addEventListener('click', () => document.getElementById('albumArtInput')?.click());
    document.getElementById('albumArtInput')?.addEventListener('change', (e) => {
        const f = e.target.files[0];
        if (!f) return;
        drawImageToCover(URL.createObjectURL(f), false, f.name);
        showToast(`Portada cargada: ${f.name}`, 'success');
    });

    // ==================== MULTIMEDIA Y MARCA: VIDEO, FONDO E ICONO DEL CHARTER ====================
    const stageVideoEl = document.getElementById('stageVideoPlayer');
    const videoMiniPreview = document.getElementById('videoMiniPreview');
    const charterIconCanvas = document.getElementById('charterIconCanvas');

    let stageVideoFile = null;
    let stageVideoUrl = null;
    let backgroundFile = null;
    let backgroundBlob = null;
    let backgroundUrl = null;
    let charterIconFile = null;
    let hasCustomCharterIcon = false;
    let lastVideoSeekSyncTs = 0;

    const getCleanIconSlug = () => {
        const raw = (document.getElementById('metaIcon')?.value || 'chartlab').trim();
        return raw.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'chartlab';
    };

    const syncIconFilenameHints = () => {
        const fname = `${getCleanIconSlug()}.png`;
        const b = document.getElementById('charterIconFileLabel');
        const h = document.getElementById('charterIconExportHint');
        if (b) b.textContent = fname;
        if (h) h.textContent = fname;
    };

    const updateMediaStatusSummary = () => {
        const parts = [];
        if (stageVideoFile) parts.push(stageVideoFile.name);
        if (backgroundFile) parts.push(backgroundFile.name);
        else if (backgroundBlob) parts.push('background.png');
        if (hasCustomCharterIcon) parts.push(`${getCleanIconSlug()}.png`);
        const el = document.getElementById('assetMediaStatus');
        if (el) el.textContent = parts.length ? parts.join(' + ') : 'Ninguno';
    };

    const loadVideoBackgroundFile = (file, silent = false) => {
        if (!file) return;
        if (stageVideoUrl) URL.revokeObjectURL(stageVideoUrl);
        stageVideoFile = file;
        stageVideoUrl = URL.createObjectURL(file);

        if (stageVideoEl) {
            stageVideoEl.src = stageVideoUrl;
            stageVideoEl.load();
            visualizer.stageVideoEl = stageVideoEl;
        }
        if (videoMiniPreview) {
            videoMiniPreview.src = stageVideoUrl;
            videoMiniPreview.classList.remove('hidden');
            videoMiniPreview.onloadeddata = () => {
                try { videoMiniPreview.currentTime = Math.min(2, (videoMiniPreview.duration || 0) * 0.15); } catch (_) {}
            };
        }
        document.getElementById('videoEmptyHint')?.classList.add('hidden');
        document.getElementById('btnRemoveVideoBg')?.classList.remove('hidden');
        const mb = (file.size / (1024 * 1024)).toFixed(1);
        const badge = document.getElementById('videoBgBadge');
        if (badge) badge.textContent = `${mb} MB`;
        updateMediaStatusSummary();
        if (!silent) showToast(`Video de fondo cargado: ${file.name} (${mb} MB). Previsualizalo en Estudio 3D.`, 'success');
    };

    const clearVideoBackground = () => {
        if (stageVideoEl) { stageVideoEl.pause(); stageVideoEl.removeAttribute('src'); stageVideoEl.load(); }
        if (videoMiniPreview) { videoMiniPreview.pause(); videoMiniPreview.removeAttribute('src'); videoMiniPreview.classList.add('hidden'); }
        if (stageVideoUrl) URL.revokeObjectURL(stageVideoUrl);
        stageVideoFile = null;
        stageVideoUrl = null;
        visualizer.stageVideoEl = null;
        document.getElementById('videoEmptyHint')?.classList.remove('hidden');
        document.getElementById('btnRemoveVideoBg')?.classList.add('hidden');
        const badge = document.getElementById('videoBgBadge');
        if (badge) badge.textContent = 'Sin video';
        updateMediaStatusSummary();
    };

    const loadImageBackgroundFromUrl = (url, label, fileObj = null, blobObj = null, silent = false) => {
        if (backgroundUrl && backgroundUrl !== url) URL.revokeObjectURL(backgroundUrl);
        backgroundUrl = url;
        backgroundFile = fileObj;
        backgroundBlob = blobObj;

        const img = new Image();
        img.onload = () => {
            visualizer.stageBackgroundImg = img;
            const prevImg = document.getElementById('imageBgPreviewImg');
            if (prevImg) { prevImg.src = url; prevImg.classList.remove('hidden'); }
            document.getElementById('imageBgEmptyHint')?.classList.add('hidden');
            document.getElementById('btnRemoveImageBg')?.classList.remove('hidden');
            const badge = document.getElementById('imageBgBadge');
            if (badge) badge.textContent = label || 'background.png';
            updateMediaStatusSummary();
            if (!silent) showToast(`Imagen de fondo lista (${label}). Visible en Estudio 3D.`, 'success');
        };
        img.src = url;
    };

    const loadImageBackgroundFile = (file, silent = false) => {
        if (!file) return;
        loadImageBackgroundFromUrl(URL.createObjectURL(file), file.name, file, null, silent);
    };

    const generateBlurredBackgroundFromCover = () => {
        if (!albumCanvas) return;
        const off = document.createElement('canvas');
        off.width = 1280;
        off.height = 720;
        const octx = off.getContext('2d');
        octx.fillStyle = '#050811';
        octx.fillRect(0, 0, off.width, off.height);

        // Dibujar portada expandida en 16:9 con blur elegante estilo Clone Hero / YARG
        octx.save();
        try { octx.filter = 'blur(24px) saturate(1.18) brightness(0.65)'; } catch (_) {}
        octx.drawImage(albumCanvas, -80, -340, 1440, 1400);
        octx.restore();

        const vig = octx.createRadialGradient(640, 360, 120, 640, 360, 760);
        vig.addColorStop(0, 'rgba(5, 8, 17, 0.12)');
        vig.addColorStop(1, 'rgba(3, 5, 11, 0.72)');
        octx.fillStyle = vig;
        octx.fillRect(0, 0, off.width, off.height);

        off.toBlob((blob) => {
            if (!blob) return;
            loadImageBackgroundFromUrl(URL.createObjectURL(blob), 'background.png (Portada)', null, blob, false);
        }, 'image/png');
    };

    const clearImageBackground = () => {
        if (backgroundUrl) URL.revokeObjectURL(backgroundUrl);
        backgroundFile = null;
        backgroundBlob = null;
        backgroundUrl = null;
        visualizer.stageBackgroundImg = null;
        const prevImg = document.getElementById('imageBgPreviewImg');
        if (prevImg) { prevImg.removeAttribute('src'); prevImg.classList.add('hidden'); }
        document.getElementById('imageBgEmptyHint')?.classList.remove('hidden');
        document.getElementById('btnRemoveImageBg')?.classList.add('hidden');
        const badge = document.getElementById('imageBgBadge');
        if (badge) badge.textContent = 'Sin fondo';
        updateMediaStatusSummary();
    };

    const loadCharterIconFile = (file, autoAdoptSlug = true, silent = false) => {
        if (!file || !charterIconCanvas) return;
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            charterIconFile = file;
            hasCustomCharterIcon = true;
            const ctx = charterIconCanvas.getContext('2d');
            ctx.clearRect(0, 0, charterIconCanvas.width, charterIconCanvas.height);
            const scale = Math.min(charterIconCanvas.width / img.width, charterIconCanvas.height / img.height);
            const dw = img.width * scale;
            const dh = img.height * scale;
            ctx.drawImage(img, (charterIconCanvas.width - dw) / 2, (charterIconCanvas.height - dh) / 2, dw, dh);
            charterIconCanvas.classList.add('has-icon');
            document.getElementById('charterIconEmptyHint')?.classList.add('hidden');
            document.getElementById('btnRemoveCharterIcon')?.classList.remove('hidden');

            // Si el archivo tiene nombre personalizado (ej. liamadg.png), adoptarlo en song.ini -> icon = liamadg
            if (autoAdoptSlug) {
                const baseSlug = file.name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]/gi, '').toLowerCase();
                const iconInput = document.getElementById('metaIcon');
                if (iconInput && baseSlug && baseSlug !== 'icon' && baseSlug !== 'charter' && (!iconInput.value || iconInput.value === 'chartlab' || iconInput.value === '0')) {
                    iconInput.value = baseSlug;
                }
            }
            syncIconFilenameHints();
            updateMediaStatusSummary();
            URL.revokeObjectURL(url);
            if (!silent) showToast(`Icono del charter cargado: se exportara como ${getCleanIconSlug()}.png`, 'success');
        };
        img.src = url;
    };

    const clearCharterIcon = () => {
        charterIconFile = null;
        hasCustomCharterIcon = false;
        if (charterIconCanvas) {
            charterIconCanvas.getContext('2d').clearRect(0, 0, charterIconCanvas.width, charterIconCanvas.height);
            charterIconCanvas.classList.remove('has-icon');
        }
        document.getElementById('charterIconEmptyHint')?.classList.remove('hidden');
        document.getElementById('btnRemoveCharterIcon')?.classList.add('hidden');
        syncIconFilenameHints();
        updateMediaStatusSummary();
    };

    // Eventos UI de Multimedia y Marca
    document.getElementById('btnPickVideoBg')?.addEventListener('click', () => document.getElementById('videoBgInput')?.click());
    document.getElementById('videoBgInput')?.addEventListener('change', (e) => { if (e.target.files[0]) loadVideoBackgroundFile(e.target.files[0]); e.target.value = ''; });
    document.getElementById('btnRemoveVideoBg')?.addEventListener('click', () => { clearVideoBackground(); showToast('Video de fondo quitado.', 'info'); });

    const nudgeVideoStartMs = (delta) => {
        const el = document.getElementById('metaVideoStartTime');
        if (!el) return;
        el.value = String((parseInt(el.value || '0', 10) || 0) + delta);
    };
    document.getElementById('btnVidStartM500')?.addEventListener('click', () => nudgeVideoStartMs(-500));
    document.getElementById('btnVidStartM50')?.addEventListener('click', () => nudgeVideoStartMs(-50));
    document.getElementById('btnVidStartP50')?.addEventListener('click', () => nudgeVideoStartMs(50));
    document.getElementById('btnVidStartP500')?.addEventListener('click', () => nudgeVideoStartMs(500));
    document.getElementById('btnSnapVideoPlayhead')?.addEventListener('click', () => {
        const ms = -Math.round(audioManager.getCurrentTimeSec() * 1000);
        const el = document.getElementById('metaVideoStartTime');
        if (el) el.value = String(ms);
        showToast(`video_start_time fijado en ${ms} ms (el video arranca en el cabezal actual).`, 'success');
    });

    document.getElementById('btnPickImageBg')?.addEventListener('click', () => document.getElementById('imageBgInput')?.click());
    document.getElementById('imageBgInput')?.addEventListener('change', (e) => { if (e.target.files[0]) loadImageBackgroundFile(e.target.files[0]); e.target.value = ''; });
    document.getElementById('btnRemoveImageBg')?.addEventListener('click', () => { clearImageBackground(); showToast('Imagen de fondo quitada.', 'info'); });
    document.getElementById('btnGenBgFromCover')?.addEventListener('click', generateBlurredBackgroundFromCover);

    document.getElementById('stageMediaDimSlider')?.addEventListener('input', (e) => {
        const pct = parseInt(e.target.value || '58', 10);
        visualizer.stageMediaDim = pct / 100;
        const lbl = document.getElementById('stageDimLabel');
        if (lbl) lbl.textContent = `${pct}%`;
    });
    document.getElementById('chkShowStageMedia')?.addEventListener('change', (e) => {
        visualizer.stageMediaEnabled = !!e.target.checked;
        if (!e.target.checked && stageVideoEl) stageVideoEl.pause();
    });

    document.getElementById('btnPickCharterIcon')?.addEventListener('click', () => document.getElementById('charterIconInput')?.click());
    document.getElementById('charterIconInput')?.addEventListener('change', (e) => { if (e.target.files[0]) loadCharterIconFile(e.target.files[0], true); e.target.value = ''; });
    document.getElementById('btnRemoveCharterIcon')?.addEventListener('click', () => { clearCharterIcon(); showToast('Icono del charter quitado.', 'info'); });
    document.getElementById('metaIcon')?.addEventListener('input', () => { syncIconFilenameHints(); updateMediaStatusSummary(); });
    syncIconFilenameHints();

    // ==================== MATRIZ DE DIFICULTADES ====================
    const renderTierMatrix = () => {
        const container = document.getElementById('tierMatrixContainer');
        if (!container) return;
        container.innerHTML = '';

        TIER_DEFS.forEach(def => {
            const val = diffTiers[def.key];
            const row = document.createElement('div');
            row.className = 'tier-row';
            let dotsHtml = `<button type="button" class="tier-dot off-btn ${val < 0 ? 'is-off' : ''}" data-key="${def.key}" data-val="-1">Off</button>`;
            for (let i = 0; i <= 6; i++) {
                dotsHtml += `<button type="button" class="tier-dot ${val >= 0 && i <= val ? 'on' : ''}" data-key="${def.key}" data-val="${i}">${i}</button>`;
            }
            row.innerHTML = `<span>${def.label}</span><div class="tier-dots">${dotsHtml}</div>`;
            container.appendChild(row);
        });

        container.querySelectorAll('.tier-dot').forEach(btn => {
            btn.addEventListener('click', () => {
                diffTiers[btn.dataset.key] = parseInt(btn.dataset.val, 10);
                renderTierMatrix();
            });
        });
    };
    renderTierMatrix();

    const syncSuggestedTiersToMatrix = () => {
        const computed = CharterEngine.computeAllSuggestedTiers(generatedCharts);
        if (vocalNotes.length > 0 && computed.diffVocals < 0) computed.diffVocals = 2;
        Object.keys(computed).forEach(k => { if (diffTiers[k] !== undefined) diffTiers[k] = computed[k]; });
        renderTierMatrix();
    };

    // ==================== ENCABEZADO Y METADATOS ====================
    const updateTopbarSummary = () => {
        const artist = document.getElementById('metaArtist')?.value?.trim();
        const name = document.getElementById('metaName')?.value?.trim();
        const titleEl = document.getElementById('topbarProjectTitle');
        if (titleEl) {
            titleEl.textContent = (name && name !== 'Song Title')
                ? `${artist && artist !== 'Artist' ? artist + ' - ' : ''}${name}`
                : (loadedFileName || 'Sin proyecto abierto');
        }

        const chip = document.getElementById('topbarModeChip');
        if (chip) {
            chip.textContent = projectMode === 'imported' ? 'Chart Importado' : (projectMode === 'midi' ? 'Desde MIDI' : 'Listo');
            chip.classList.toggle('imported', projectMode === 'imported');
        }

        const bpmEl = document.getElementById('topbarBpmChip');
        if (bpmEl && parsedMidi && parsedMidi.tempos.length) {
            const mainBpm = Math.round(parsedMidi.tempos[0].bpm * 10) / 10;
            bpmEl.textContent = `${mainBpm} BPM`;
            const nb = document.getElementById('newTempoBpm');
            if (nb) nb.value = mainBpm;
        }

        const stemCount = Object.keys(audioManager.stems).length;
        const aEl = document.getElementById('assetAudioStatus');
        if (aEl) aEl.textContent = `${stemCount} ${stemCount === 1 ? 'archivo' : 'archivos'}`;
        const vEl = document.getElementById('assetVocalsStatus');
        if (vEl) vEl.textContent = `${vocalNotes.length} notas`;
    };

    const applyMetadataObject = (info, overwrite = false) => {
        if (!info) return;
        const setVal = (id, val) => {
            const el = document.getElementById(id);
            if (!el || val === undefined || val === null || val === '') return;
            if (overwrite || !el.value || ['Song Title', 'Artist', 'Album', 'Rock'].includes(el.value)) el.value = val;
        };

        setVal('metaName', info.name);
        setVal('metaArtist', info.artist);
        setVal('metaAlbum', info.album);
        setVal('metaYear', info.year);
        setVal('metaGenre', info.genre);
        setVal('metaCharter', info.charter);
        setVal('metaAlbumTrack', info.albumTrack);
        setVal('metaPreviewStart', info.previewStart);
        setVal('metaPreviewEnd', info.previewEnd);
        setVal('metaVideoStartTime', info.videoStartTime);
        setVal('metaIcon', info.icon);
        setVal('metaLoadingPhrase', info.loadingPhrase);
        if (info.videoLoop !== undefined && document.getElementById('metaVideoLoop')) document.getElementById('metaVideoLoop').checked = !!info.videoLoop;
        syncIconFilenameHints();
        if (info.vocalGender && document.getElementById('metaVocalGender')) document.getElementById('metaVocalGender').value = info.vocalGender;
        if (info.delayMs !== undefined && !isNaN(parseInt(info.delayMs, 10))) setGlobalOffsetMs(info.delayMs);
        if (info.proDrums !== undefined && document.getElementById('metaProDrums')) document.getElementById('metaProDrums').checked = !!info.proDrums;
        if (info.fiveLaneDrums !== undefined && document.getElementById('metaFiveLaneDrums')) document.getElementById('metaFiveLaneDrums').checked = !!info.fiveLaneDrums;
        if (info.ghwtDeReady !== undefined && document.getElementById('metaGhwtDeReady')) document.getElementById('metaGhwtDeReady').checked = !!info.ghwtDeReady;

        TIER_DEFS.forEach(d => { if (info[d.key] !== undefined && !isNaN(info[d.key])) diffTiers[d.key] = info[d.key]; });
        renderTierMatrix();

        const searchIn = document.getElementById('catalogSearchInput');
        if (searchIn) {
            const q = [document.getElementById('metaArtist')?.value, document.getElementById('metaName')?.value]
                .filter(v => v && v !== 'Artist' && v !== 'Song Title').join(' ');
            if (q) searchIn.value = q;
        }
        if (info.coverUrl) drawImageToCover(info.coverUrl, false, 'Embebida (MP3)');
        else drawDefaultCover(document.getElementById('metaName')?.value, document.getElementById('metaArtist')?.value);
        updateTopbarSummary();
    };

    ['metaName', 'metaArtist'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', () => {
            drawDefaultCover(document.getElementById('metaName')?.value, document.getElementById('metaArtist')?.value);
            updateTopbarSummary();
        });
    });

    // ==================== IMPORTACION UNIVERSAL ====================
    const universalInput = document.getElementById('universalFileInput');
    const folderInput = document.getElementById('folderFileInput');
    const dropZone = document.getElementById('universalDropZone');

    const pickFiles = () => universalInput?.click();
    const pickFolder = () => folderInput?.click();

    ['btnTopImportFiles', 'btnHeroPickFiles', 'btnCardPickMidi', 'btnCardPickZip'].forEach(id => {
        document.getElementById(id)?.addEventListener('click', (e) => { e.stopPropagation(); pickFiles(); });
    });
    ['btnTopImportFolder', 'btnHeroPickFolder', 'btnCardPickFolder'].forEach(id => {
        document.getElementById(id)?.addEventListener('click', (e) => { e.stopPropagation(); pickFolder(); });
    });
    document.getElementById('cardStartMidi')?.addEventListener('click', pickFiles);
    document.getElementById('cardStartImport')?.addEventListener('click', pickFolder);

    const handleUniversalFileBatch = async (rawFileList) => {
        if (!rawFileList || !rawFileList.length) return;
        let files = [];
        for (const f of Array.from(rawFileList)) {
            if (f.name.toLowerCase().endsWith('.zip')) {
                try {
                    const unpacked = await ChartImporter.extractZipPackage(f);
                    files.push(...unpacked);
                    showToast(`ZIP abierto: ${unpacked.length} archivos extraidos.`, 'info');
                } catch (err) {
                    showToast(`Error leyendo ZIP ${f.name}: ${err.message}`, 'error');
                }
            } else {
                files.push(f);
            }
        }

        const chartFile = files.find(f => f.name.toLowerCase().endsWith('.chart'));
        const midiFile = files.find(f => /\.(mid|midi)$/i.test(f.name));
        const iniFile = files.find(f => f.name.toLowerCase().endsWith('.ini'));
        const videoFile = files.find(f => /\.(mp4|webm|ogv|mkv|mov|avi)$/i.test(f.name));
        const allImages = files.filter(f => /\.(png|jpg|jpeg|webp)$/i.test(f.name));
        const audioFiles = files.filter(f => /\.(ogg|mp3|wav|flac|opus|m4a)$/i.test(f.name));

        let importedIniMeta = null;
        if (iniFile) {
            importedIniMeta = ChartImporter.parseSongIni(await iniFile.text());
            document.getElementById('assetIniStatus').textContent = iniFile.name;
        }

        // Clasificar inteligentemente imagenes: fondo (background.*), icono (<icon>.png), portada (album.*/cover.*)
        const expectedIconSlug = (importedIniMeta?.icon || '').toLowerCase().trim();
        const bgImageFile = allImages.find(f => /^(background|bg)\./i.test(f.name) || f.name.toLowerCase().includes('background'));
        const iconImageFile = allImages.find(f => {
            if (f === bgImageFile) return false;
            const stem = f.name.replace(/\.[^.]+$/, '').toLowerCase();
            return (expectedIconSlug && expectedIconSlug !== '0' && stem === expectedIconSlug) ||
                   stem === 'icon' || stem === 'charter' || stem.includes('icon');
        });
        const imageFile = allImages.find(f => f !== bgImageFile && f !== iconImageFile && /^(album|cover)\./i.test(f.name))
            || allImages.find(f => f !== bgImageFile && f !== iconImageFile);

        if (chartFile || midiFile) {
            let parsedRawMidi = null;
            let midiIsAuthored = false;
            if (midiFile) {
                try {
                    const buf = await midiFile.arrayBuffer();
                    parsedRawMidi = MidiParser.parseArrayBuffer(buf);
                    midiIsAuthored = ChartImporter.isAuthoredRhythmMidi(parsedRawMidi);
                } catch (err) {
                    showToast(`Error leyendo MIDI ${midiFile.name}: ${err.message}`, 'error');
                }
            }

            if (chartFile || midiIsAuthored) {
                let chartImport = chartFile ? ChartImporter.parseChartFile(await chartFile.text()) : null;
                let midiImport = (parsedRawMidi && midiIsAuthored) ? ChartImporter.parseAuthoredNotesMid(parsedRawMidi) : null;

                const base = midiImport && Object.keys(midiImport.generatedCharts).length > 0 ? midiImport : chartImport;
                if (chartImport && midiImport) {
                    Object.entries(chartImport.generatedCharts).forEach(([k, v]) => { if (!base.generatedCharts[k]) base.generatedCharts[k] = v; });
                    if (midiImport.vocalNotes.length > 0) base.vocalNotes = midiImport.vocalNotes;
                    base.metadata = { ...chartImport.metadata, ...midiImport.metadata };
                }

                projectMode = 'imported';
                hasCustomCover = false;
                parsedMidi = base.parsedMidi;
                loadedFileName = chartFile ? chartFile.name : midiFile.name;
                generatedCharts = base.generatedCharts;
                perInstrumentTunings = {};
                vocalNotes = base.vocalNotes || [];
                sections = base.sections && base.sections.length ? base.sections : LyricsAligner.autoGenerateSections(parsedMidi);
                selectedVocalIdx = -1;
                visualizer.selectedVocalIndex = -1;
                selectedHwNote = null;
                visualizer.selectedHighwayNote = null;
                updateHighwayNoteBar();
                historyManager.clear();

                if (!parsedMidi.tracks || !parsedMidi.tracks.length) {
                    ChartImporter.hydrateChartTimestampsAndSynthTracks(parsedMidi, generatedCharts);
                }

                showActiveProjectWorkspace();
                document.getElementById('assetMainSource').textContent = chartFile && midiFile ? `${chartFile.name} + ${midiFile.name}` : loadedFileName;

                const inferred = MetadataResolver.inferFromFileAndMidi(loadedFileName, parsedMidi);
                applyMetadataObject({ ...inferred, ...base.metadata, ...(importedIniMeta || {}) }, true);

                const audit = ChartValidator.validateAndRepair(generatedCharts, parsedMidi.resolution);
                document.getElementById('auditBadge').textContent = audit.fixesApplied > 0 ? `Auditoria: ${audit.fixesApplied} ajustes` : 'Auditoria: 0 errores';

                if (!importedIniMeta || Object.keys(importedIniMeta).every(k => !k.startsWith('diff'))) {
                    syncSuggestedTiersToMatrix();
                }

                renderImportedChartTable();
                renderTempoMapTable();
                renderSectionsTable();
                populateVocalTrackDropdown();
                rebuildVocalExports();
                updateActiveInstrumentSelectors();
                updateMetricsPanel();

                audioManager.setMidiPlaybackData(parsedMidi, {});
                markRoomDone('room-project', true);
                showToast(`Chart importado: ${Object.keys(generatedCharts).length} instrumentos y ${vocalNotes.length} notas vocales.`, 'success');
            } else if (parsedRawMidi) {
                loadRawMusicalMidi(parsedRawMidi, midiFile.name);
                if (importedIniMeta) applyMetadataObject(importedIniMeta, true);
            }
        } else if (importedIniMeta) {
            applyMetadataObject(importedIniMeta, true);
            showToast(`Metadatos cargados desde ${iniFile.name}.`, 'success');
        }

        if (imageFile) drawImageToCover(URL.createObjectURL(imageFile), false, imageFile.name);
        if (bgImageFile) loadImageBackgroundFile(bgImageFile, true);
        if (iconImageFile) loadCharterIconFile(iconImageFile, !expectedIconSlug, true);
        if (videoFile) loadVideoBackgroundFile(videoFile, true);
        if (videoFile || bgImageFile || iconImageFile) {
            const loadedM = [videoFile?.name, bgImageFile?.name, iconImageFile?.name].filter(Boolean).join(', ');
            showToast(`Multimedia cargada automaticamente: ${loadedM}`, 'success');
        }
        const audioSlots = ChartImporter.assignUniqueAudioStemSlots(audioFiles);
        for (const { slot, file: af } of audioSlots) {
            await handleStemUpload(slot, af, true);
        }
        if (audioSlots.length > 0) showToast(`${audioSlots.length} pista(s) de audio cargadas en slots individuales.`, 'success');
        updateTopbarSummary();
    };

    const loadRawMusicalMidi = (midiObj, displayName, demoLyricsText = null) => {
        projectMode = 'midi';
        hasCustomCover = false;
        parsedMidi = midiObj;
        loadedFileName = displayName;
        perInstrumentTunings = {};
        selectedVocalIdx = -1;
        visualizer.selectedVocalIndex = -1;
        selectedHwNote = null;
        visualizer.selectedHighwayNote = null;
        updateHighwayNoteBar();
        historyManager.clear();

        showActiveProjectWorkspace();
        document.getElementById('assetMainSource').textContent = displayName;
        document.getElementById('importedChartBanner')?.classList.add('hidden');
        document.getElementById('midiTrackToolbar')?.classList.remove('hidden');
        document.getElementById('midiGenerationSection')?.classList.remove('hidden');

        applyMetadataObject(MetadataResolver.inferFromFileAndMidi(displayName, parsedMidi), true);

        trackAnalysis = CharterEngine.analyzeAndSuggestTracks(parsedMidi);
        trackAssignments = { ...trackAnalysis.suggestions };

        sections = LyricsAligner.autoGenerateSections(parsedMidi);
        renderSectionsTable();
        renderMidiRoutingTable();
        populateVocalTrackDropdown();
        renderTempoMapTable();

        loadVocalNotesFromSelectedTrack(true);
        if (demoLyricsText) {
            document.getElementById('lyricsTextInput').value = demoLyricsText;
            alignCurrentLyrics(false);
        } else if (parsedMidi.embeddedLyrics && parsedMidi.embeddedLyrics.length > 0) {
            document.getElementById('lyricsTextInput').value = parsedMidi.embeddedLyrics.map(l => l.text).join(' ');
            rebuildVocalExports();
        }

        audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
        rebuildMidiGeneratedCharts();
        markRoomDone('room-project', true);
        updateTopbarSummary();
    };

    universalInput?.addEventListener('change', (e) => { handleUniversalFileBatch(e.target.files); e.target.value = ''; });
    folderInput?.addEventListener('change', (e) => { handleUniversalFileBatch(e.target.files); e.target.value = ''; });
    if (dropZone) {
        dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('hover'); });
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('hover'));
        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('hover');
            handleUniversalFileBatch(e.dataTransfer.files);
        });
    }

    const loadDemoSong = (goToStudio = false) => {
        const demo = MidiParser.createDemoSong();
        loadRawMusicalMidi(demo, 'Chart-Lab - Neon Horizon (Demo).mid', demo.demoLyrics);
        applyMetadataObject({ name: 'Neon Horizon', artist: 'Chart-Lab Demo', album: 'Studio Session', genre: 'Synth Pop', charter: 'Chart-Lab' }, true);
        if (goToStudio) {
            setStageViewMode('band');
            switchRoom('room-studio');
        }
        showToast('Cancion Demo cargada con 4 instrumentos + vocales con Whistle Note.', 'success');
    };

    document.getElementById('btnLoadDemo')?.addEventListener('click', () => loadDemoSong(false));
    document.getElementById('btnHeroDemo')?.addEventListener('click', (e) => { e.stopPropagation(); loadDemoSong(true); });
    document.getElementById('cardStartDemo')?.addEventListener('click', () => loadDemoSong(true));
    document.getElementById('btnGuideStartDemo')?.addEventListener('click', () => loadDemoSong(true));

    document.getElementById('btnOpenStudioQuick')?.addEventListener('click', () => switchRoom('room-studio'));
    document.getElementById('btnGoToStudioFromBanner')?.addEventListener('click', () => switchRoom('room-studio'));

    // Auto-Ajustar Todo
    document.getElementById('btnAutoPilot')?.addEventListener('click', () => {
        if (!parsedMidi) { loadDemoSong(true); return; }
        pushHistory('Auto-Ajustar proyecto');
        if (audioManager.getPrimaryAudioBuffer()) {
            const onsetMs = audioManager.detectAudioOnsetMs();
            if (onsetMs !== null && onsetMs > 0) setGlobalOffsetMs(onsetMs);
        }
        if (projectMode === 'imported') {
            const added = CharterEngine.generateMissingLowerDifficulties(parsedMidi, generatedCharts, false);
            const polished = CharterEngine.polishImportedCharts(parsedMidi, generatedCharts, 16);
            ChartValidator.validateAndRepair(generatedCharts, parsedMidi.resolution);
            syncSuggestedTiersToMatrix();
            renderImportedChartTable();
            updateActiveInstrumentSelectors();
            updateMetricsPanel();
            showToast(`Auto-Ajuste listo: +${added} dificultades y ${polished} sustains pulidos.`, 'success');
        } else {
            trackAnalysis = CharterEngine.analyzeAndSuggestTracks(parsedMidi);
            trackAssignments = { ...trackAnalysis.suggestions };
            ['chkDiffExpert', 'chkDiffHard', 'chkDiffMedium', 'chkDiffEasy'].forEach(id => { const el = document.getElementById(id); if (el) el.checked = true; });
            sections = LyricsAligner.autoGenerateSections(parsedMidi);
            renderSectionsTable();
            renderMidiRoutingTable();
            populateVocalTrackDropdown();
            loadVocalNotesFromSelectedTrack(true);
            audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
            rebuildMidiGeneratedCharts();
            syncSuggestedTiersToMatrix();
            showToast('Auto-Ajuste listo: pistas, 4 dificultades y vocales sincronizados.', 'success');
        }
        switchRoom('room-studio');
    });

    // ==================== MULTI-HIGHWAY (1 PISTA vs BANDA COMPLETA) ====================
    const setStageViewMode = (mode) => {
        stageViewMode = mode;
        document.querySelectorAll('#stageViewModeSeg button').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
        document.getElementById('highwayInstSelect')?.classList.toggle('hidden', mode === 'band');
        document.getElementById('multiTrackSelectorBar')?.classList.toggle('hidden', mode !== 'band');
        renderMultiTrackPills();
    };

    document.querySelectorAll('#stageViewModeSeg button').forEach(btn => {
        btn.addEventListener('click', () => setStageViewMode(btn.dataset.mode));
    });

    const getPlayableHighwayInstruments = () => {
        return Object.keys(generatedCharts).filter(k => CharterEngine.INSTRUMENTS[k]?.category !== 'vocals');
    };

    const renderMultiTrackPills = () => {
        const container = document.getElementById('multiTrackPills');
        if (!container) return;
        const available = getPlayableHighwayInstruments();
        selectedMultiInsts = selectedMultiInsts.filter(k => available.includes(k));
        if (selectedMultiInsts.length === 0 && available.length > 0) {
            selectedMultiInsts = available.slice(0, 4);
        }

        container.innerHTML = '';
        available.forEach(instKey => {
            const active = selectedMultiInsts.includes(instKey);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `chip-btn ${active ? 'active' : ''}`;
            btn.textContent = (CharterEngine.INSTRUMENTS[instKey]?.label || instKey).split(' (')[0];
            btn.addEventListener('click', () => {
                if (selectedMultiInsts.includes(instKey)) {
                    if (selectedMultiInsts.length === 1) { showToast('Debe quedar al menos 1 instrumento visible.', 'warning'); return; }
                    selectedMultiInsts = selectedMultiInsts.filter(k => k !== instKey);
                } else {
                    if (selectedMultiInsts.length >= 4) { showToast('Maximo 4 autopistas simultaneas en pantalla.', 'warning'); return; }
                    selectedMultiInsts.push(instKey);
                }
                renderMultiTrackPills();
            });
            container.appendChild(btn);
        });
    };

    // ==================== TABLAS DE PISTAS ====================
    const renderMidiRoutingTable = () => {
        document.getElementById('tracksPanelTitle').textContent = 'Pistas MIDI y Sugerencias Automaticas';
        document.getElementById('tracksPanelSub').textContent = 'Escucha cada pista por separado o asigna varias al mismo instrumento para combinarlas.';
        document.getElementById('tracksTableHead').innerHTML = '<tr><th>Pista / Ch</th><th>Nombre y GM</th><th>Notas / Rango</th><th>Sugerencia</th><th>Escuchar</th><th>Instrumento Destino</th></tr>';

        const tbody = document.getElementById('trackRoutingBody');
        if (!tbody || !parsedMidi) return;
        tbody.innerHTML = '';

        parsedMidi.tracks.forEach(trk => {
            const tr = document.createElement('tr');
            const rangeStr = `${MidiParser.pitchToNoteName(trk.minPitch)}-${MidiParser.pitchToNoteName(trk.maxPitch)}`;
            const det = trackAnalysis.details[trk.id] || { bestInst: 'none', confidence: 0, reason: '', recommendedInst: 'none' };
            const recInst = det.recommendedInst || det.bestInst || 'none';
            const recLabel = recInst !== 'none' && CharterEngine.INSTRUMENTS[recInst] ? CharterEngine.INSTRUMENTS[recInst].label.split(' (')[0] : 'Secundaria';

            let optionsHtml = '<option value="none">Ignorar</option>';
            Object.values(CharterEngine.INSTRUMENTS).forEach(inst => {
                optionsHtml += `<option value="${inst.id}" ${trackAssignments[trk.id] === inst.id ? 'selected' : ''}>${inst.label}</option>`;
            });

            const bendTag = (trk.pitchBends && trk.pitchBends.length > 10) ? `<span class="badge badge-violet">${trk.pitchBends.length} bends</span>` : '';
            const suggestHtml = recInst !== 'none'
                ? `<div style="display:flex; flex-direction:column; gap:2px;"><div class="row-inline" style="flex-wrap:nowrap; gap:5px;"><span class="badge badge-green">${recLabel} ${det.confidence}%</span><button class="btn btn-xs btn-ghost btn-apply-one-sug" data-trk="${trk.id}" data-inst="${recInst}" style="color:var(--accent); white-space:nowrap;">Aplicar</button></div><span class="subtext" style="font-size:10.5px;">${det.reason}</span></div>`
                : `<span class="subtext">${det.reason || 'Acompanamiento'}</span>`;

            tr.innerHTML = `
                <td class="mono muted">Ch.${trk.channel + 1} #${trk.id + 1}</td>
                <td><div style="font-weight:600;">${trk.name}</div><div class="subtext" style="font-size:11px;">${trk.gmName}</div></td>
                <td><div class="row-inline"><span class="badge badge-cyan">${trk.notes.length}</span>${bendTag}</div><div class="mono subtext" style="font-size:11px; margin-top:2px;">${rangeStr}</div></td>
                <td>${suggestHtml}</td>
                <td><button class="btn btn-xs btn-preview-trk" data-trk="${trk.id}">Escuchar</button></td>
                <td><select class="select select-sm trk-assign-select" data-trk="${trk.id}">${optionsHtml}</select></td>`;
            tbody.appendChild(tr);
        });

        tbody.querySelectorAll('.btn-apply-one-sug').forEach(btn => {
            btn.addEventListener('click', () => {
                trackAssignments[parseInt(btn.dataset.trk, 10)] = btn.dataset.inst;
                renderMidiRoutingTable();
                audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
                rebuildMidiGeneratedCharts();
                populateVocalTrackDropdown();
            });
        });

        tbody.querySelectorAll('.btn-preview-trk').forEach(btn => {
            btn.addEventListener('click', () => {
                const trkId = parseInt(btn.dataset.trk, 10);
                if (audioManager.isPlaying && audioManager.previewTrackIndex === trkId) {
                    audioManager.pause();
                    btn.textContent = 'Escuchar';
                } else {
                    tbody.querySelectorAll('.btn-preview-trk').forEach(b => b.textContent = 'Escuchar');
                    const firstSec = parsedMidi.tracks[trkId].notes[0] ? parsedMidi.tickToSeconds(parsedMidi.tracks[trkId].notes[0].tick) : 0;
                    audioManager.seek(Math.max(0, firstSec - 0.15));
                    audioManager.play(trkId);
                    btn.textContent = 'Detener';
                }
                updatePlayButtonLabels();
            });
        });

        tbody.querySelectorAll('.trk-assign-select').forEach(sel => {
            sel.addEventListener('change', () => {
                trackAssignments[parseInt(sel.dataset.trk, 10)] = sel.value;
                audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
                rebuildMidiGeneratedCharts();
                populateVocalTrackDropdown();
                if (sel.value === 'vocals') loadVocalNotesFromSelectedTrack(true);
            });
        });
    };

    const renderImportedChartTable = () => {
        document.getElementById('importedChartBanner')?.classList.remove('hidden');
        document.getElementById('midiTrackToolbar')?.classList.add('hidden');
        document.getElementById('midiGenerationSection')?.classList.add('hidden');
        document.getElementById('tracksPanelTitle').textContent = 'Instrumentos del Chart Importado';
        document.getElementById('tracksPanelSub').textContent = 'Todas las notas originales se conservan intactas. Genera dificultades faltantes o abre la vista Banda Completa.';
        document.getElementById('tracksTableHead').innerHTML = '<tr><th>Instrumento</th><th>Dificultades</th><th>Notas (Expert)</th><th>NPS / Tier</th><th>Acciones</th></tr>';

        const tbody = document.getElementById('trackRoutingBody');
        if (!tbody) return;
        tbody.innerHTML = '';

        const keys = Object.keys(generatedCharts);
        keys.forEach(instKey => {
            const instDef = CharterEngine.INSTRUMENTS[instKey];
            const diffsObj = generatedCharts[instKey];
            const present = ['Easy', 'Medium', 'Hard', 'Expert'].map(d => {
                const has = diffsObj[d] && diffsObj[d].notes && diffsObj[d].notes.length > 0;
                return `<span class="badge ${has ? 'badge-green' : 'badge-amber'}" style="opacity:${has ? 1 : 0.4};">${d[0]}</span>`;
            }).join(' ');
            const best = diffsObj.Expert || diffsObj.Hard || diffsObj.Medium || diffsObj.Easy;
            const st = CharterEngine.computeTrackStats(best);
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-weight:700;">${instDef ? instDef.label : instKey}</td>
                <td><div class="row-inline">${present}</div></td>
                <td class="mono">${st.totalNotes}</td>
                <td class="mono">${st.avgNps} NPS <span class="badge badge-cyan">Tier ${st.suggestedTier}</span></td>
                <td><div class="row-inline"><button class="btn btn-xs btn-primary btn-view-inst" data-inst="${instKey}">Ver</button><button class="btn btn-xs btn-danger btn-del-inst" data-inst="${instKey}">Quitar</button></div></td>`;
            tbody.appendChild(tr);
        });

        tbody.querySelectorAll('.btn-view-inst').forEach(btn => {
            btn.addEventListener('click', () => {
                const sel = document.getElementById('highwayInstSelect');
                if (sel) sel.value = btn.dataset.inst;
                switchRoom('room-studio');
            });
        });
        tbody.querySelectorAll('.btn-del-inst').forEach(btn => {
            btn.addEventListener('click', () => {
                delete generatedCharts[btn.dataset.inst];
                renderImportedChartTable();
                updateActiveInstrumentSelectors();
                updateMetricsPanel();
                syncSuggestedTiersToMatrix();
            });
        });
    };

    const runGenerateLowerDiffs = () => {
        if (!parsedMidi || !Object.keys(generatedCharts).length) { showToast('Abre un proyecto primero.', 'warning'); return; }
        pushHistory('Regenerar dificultades H/M/E');
        const created = CharterEngine.generateMissingLowerDifficulties(parsedMidi, generatedCharts, true, getTuningParams());
        ChartValidator.validateAndRepair(generatedCharts, parsedMidi.resolution);
        if (projectMode === 'imported') renderImportedChartTable();
        syncSuggestedTiersToMatrix();
        updateDifficultyComparisonUI();
        updateMetricsPanel();
        showToast(`Dificultades Hard, Medium y Easy regeneradas (${created} pistas) con cascada CSC.`, 'success');
    };

    const runPolishImported = () => {
        if (!parsedMidi || !Object.keys(generatedCharts).length) return;
        pushHistory('Normalizar sustains y Star Power');
        const gapMs = parseInt(document.getElementById('tuningSustainGapMs')?.value || '70', 10);
        const count = CharterEngine.polishImportedCharts(parsedMidi, generatedCharts, parseInt(document.getElementById('tuningStarPower')?.value || '16', 10), gapMs);
        const audit = ChartValidator.validateAndRepair(generatedCharts, parsedMidi.resolution);
        document.getElementById('auditBadge').textContent = `Auditoria: ${audit.fixesApplied} corregidos`;
        updateDifficultyComparisonUI();
        updateMetricsPanel();
        showToast(`Sustains recortados a ${gapMs}ms (${count}) y Star Power verificado.`, 'success');
    };

    document.getElementById('btnGenMissingDiffs')?.addEventListener('click', runGenerateLowerDiffs);
    document.getElementById('btnInspGenLower')?.addEventListener('click', runGenerateLowerDiffs);
    document.getElementById('btnPolishImported')?.addEventListener('click', runPolishImported);
    document.getElementById('btnInspPolish')?.addEventListener('click', runPolishImported);

    document.getElementById('btnAutoAssign')?.addEventListener('click', () => {
        if (!parsedMidi || projectMode !== 'midi') return;
        pushHistory('Aplicar sugerencias MIDI');
        trackAnalysis = CharterEngine.analyzeAndSuggestTracks(parsedMidi);
        trackAssignments = { ...trackAnalysis.suggestions };
        renderMidiRoutingTable();
        audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
        rebuildMidiGeneratedCharts();
        populateVocalTrackDropdown();
        loadVocalNotesFromSelectedTrack(true);
        showToast('Sugerencias aplicadas.', 'success');
    });

    document.getElementById('btnStopMidiPreview')?.addEventListener('click', () => {
        audioManager.pause();
        document.querySelectorAll('.btn-preview-trk').forEach(b => b.textContent = 'Escuchar');
        updatePlayButtonLabels();
    });

    // ==================== GENERACION DESDE MIDI + PERFIL POR INSTRUMENTO ====================
    const getActiveTuningInstKey = () => {
        const sel = document.getElementById('highwayInstSelect');
        const playable = getPlayableHighwayInstruments();
        return (sel && sel.value && generatedCharts[sel.value]) ? sel.value : (playable[0] || 'guitar');
    };

    const getTuningParams = () => ({
        frets: document.getElementById('tuningFrets')?.value || '5',
        maxChords: document.getElementById('tuningMaxChords')?.value || '2',
        style: document.getElementById('tuningStyle')?.value || 'balanced',
        hopoThreshold: document.getElementById('tuningHopoThreshold')?.value || '65',
        minSustain: document.getElementById('tuningMinSustain')?.value || '0.5',
        sustainGapMs: document.getElementById('tuningSustainGapMs')?.value || '70',
        starPower: document.getElementById('tuningStarPower')?.value || '16',
        drumPedal: document.getElementById('tuningDrumPedal')?.value || 'pro_single',
        drumMaxHands: document.getElementById('tuningDrumMaxHands')?.value || '2',
        openNotesMode: document.getElementById('tuningOpenNotesMode')?.value || 'bass_only',
        density: document.getElementById('tuningDensity')?.value || '100',
        quantizeGrid: document.getElementById('tuningQuantizeGrid')?.value || '16',
        semitoneStep: document.getElementById('tuningSemitoneStep')?.value || '2',
        fretBias: document.getElementById('tuningFretBias')?.value || '0',
        trackOffsetSteps: document.getElementById('tuningTrackOffsetSteps')?.value || '0',
        minVelocity: document.getElementById('tuningMinVelocity')?.value || '1',
        minPitch: document.getElementById('tuningMinPitch')?.value || '0',
        maxPitch: document.getElementById('tuningMaxPitch')?.value || '127',
        avoidStretch: document.getElementById('tuningAvoidStretch')?.checked ?? true,
        mergeRepeated: document.getElementById('tuningMergeRepeated')?.checked ?? false,
        diffCurve: document.getElementById('tuningDiffCurve')?.value || 'standard',
        easyNoChords: document.getElementById('tuningEasyNoChords')?.checked ?? true
    });

    const applyTuningToUI = (raw) => {
        const t = CharterEngine.normalizeTuning(raw);
        const valMap = {
            tuningFrets: t.frets, tuningMaxChords: t.maxChords, tuningStyle: t.style,
            tuningHopoThreshold: t.hopoThreshold, tuningMinSustain: t.minSustain,
            tuningSustainGapMs: t.sustainGapMs, tuningStarPower: t.starPower,
            tuningDrumPedal: t.drumPedal, tuningDrumMaxHands: t.drumMaxHands,
            tuningOpenNotesMode: t.openNotesMode, tuningDensity: t.density,
            tuningQuantizeGrid: t.quantizeGrid, tuningSemitoneStep: t.semitoneStep,
            tuningFretBias: t.fretBias, tuningTrackOffsetSteps: t.trackOffsetSteps,
            tuningMinVelocity: t.minVelocity, tuningMinPitch: t.minPitch,
            tuningMaxPitch: t.maxPitch, tuningDiffCurve: t.diffCurve
        };
        Object.entries(valMap).forEach(([id, val]) => { const el = document.getElementById(id); if (el) el.value = String(val); });
        const chkStretch = document.getElementById('tuningAvoidStretch');
        if (chkStretch) chkStretch.checked = t.avoidStretch !== false;
        const chkMerge = document.getElementById('tuningMergeRepeated');
        if (chkMerge) chkMerge.checked = !!t.mergeRepeated;
        const chkEasy = document.getElementById('tuningEasyNoChords');
        if (chkEasy) chkEasy.checked = t.easyNoChords !== false;
        const densLbl = document.getElementById('densityLabel');
        if (densLbl) densLbl.textContent = `${t.density}%`;
        const velLbl = document.getElementById('minVelocityLabel');
        if (velLbl) velLbl.textContent = `${t.minVelocity}`;
    };

    const updateDifficultyComparisonUI = () => {
        const instKey = getActiveTuningInstKey();
        const badge = document.getElementById('inspActiveInstBadge');
        if (badge) badge.textContent = (CharterEngine.INSTRUMENTS[instKey]?.label || instKey).split(' (')[0];

        const diffsObj = generatedCharts[instKey] || {};
        const bd = CharterEngine.computeDifficultyBreakdown(diffsObj);
        document.querySelectorAll('#diffCompareGrid .diff-stat-card').forEach(card => {
            const d = card.dataset.diff;
            const st = bd[d] || { totalNotes: 0, avgNps: 0 };
            card.classList.toggle('active', d === selectedHighwayDiff);
            const nEl = card.querySelector('.ds-n');
            const npsEl = card.querySelector('.ds-nps');
            if (nEl) nEl.textContent = st.totalNotes;
            if (npsEl) npsEl.textContent = `${st.avgNps} NPS`;
        });
    };

    const setActiveHighwayDiff = (diff) => {
        selectedHighwayDiff = diff;
        document.querySelectorAll('#diffSegmented button').forEach(b => b.classList.toggle('active', b.dataset.diff === diff));
        updateDifficultyComparisonUI();
    };

    document.querySelectorAll('#diffCompareGrid .diff-stat-card').forEach(card => {
        card.addEventListener('click', () => setActiveHighwayDiff(card.dataset.diff));
    });

    document.querySelectorAll('#presetPillBar .chip-btn').forEach(pill => {
        pill.addEventListener('click', () => {
            const preset = CharterEngine.PRESETS[pill.dataset.preset];
            if (!preset) return;
            pushHistory(`Aplicar perfil ${pill.textContent}`);
            document.querySelectorAll('#presetPillBar .chip-btn').forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            applyTuningToUI(preset);
            committedBaseTuning = getTuningParams();
            perInstrumentTunings[getActiveTuningInstKey()] = { ...committedBaseTuning };
            if (projectMode === 'midi') rebuildMidiGeneratedCharts();
        });
    });

    const getEnabledDifficulties = () => {
        const list = [];
        if (document.getElementById('chkDiffExpert')?.checked) list.push('Expert');
        if (document.getElementById('chkDiffHard')?.checked) list.push('Hard');
        if (document.getElementById('chkDiffMedium')?.checked) list.push('Medium');
        if (document.getElementById('chkDiffEasy')?.checked) list.push('Easy');
        return list.length ? list : ['Expert'];
    };

    const rebuildMidiGeneratedCharts = () => {
        if (!parsedMidi || projectMode !== 'midi') return;
        generatedCharts = CharterEngine.generateAllDifficulties(
            parsedMidi, trackAssignments, getTuningParams(), getEnabledDifficulties(), perInstrumentTunings
        );
        CharterEngine.shiftAndRefreshCharts(parsedMidi, generatedCharts, 0);
        const audit = ChartValidator.validateAndRepair(generatedCharts, parsedMidi.resolution);
        document.getElementById('auditBadge').textContent = audit.fixesApplied > 0 ? `Auditoria: ${audit.fixesApplied} corregidos` : 'Auditoria: 0 errores';
        updateActiveInstrumentSelectors();
        updateDifficultyComparisonUI();
        updateMetricsPanel();
        if (document.getElementById('chkAutoSyncTiers')?.checked) syncSuggestedTiersToMatrix();
    };

    const onPerInstrumentTuningChange = (label) => {
        if (!parsedMidi) return;
        const instKey = getActiveTuningInstKey();
        pushHistory(label || `Ajustar MIDI (${instKey})`);
        committedBaseTuning = getTuningParams();
        perInstrumentTunings[instKey] = { ...committedBaseTuning };
        if (projectMode === 'midi') {
            rebuildMidiGeneratedCharts();
        } else {
            // En chart importado, permitir regenerar H/M/E al cambiar curva o Easy sin acordes
            if (label === 'Cambiar curva de dificultad') {
                CharterEngine.generateMissingLowerDifficulties(parsedMidi, generatedCharts, true, committedBaseTuning);
                updateDifficultyComparisonUI();
                updateMetricsPanel();
            }
        }
    };

    document.getElementById('btnApplyTuningAll')?.addEventListener('click', () => {
        if (!parsedMidi || projectMode !== 'midi') return;
        pushHistory('Aplicar perfil MIDI a todos los instrumentos');
        committedBaseTuning = getTuningParams();
        perInstrumentTunings = {};
        getPlayableHighwayInstruments().forEach(k => { perInstrumentTunings[k] = { ...committedBaseTuning }; });
        rebuildMidiGeneratedCharts();
        showToast('Ajuste MIDI aplicado a todos los instrumentos.', 'success');
    });

    document.getElementById('btnReRoll')?.addEventListener('click', () => {
        if (projectMode === 'midi') {
            pushHistory('Recalcular chart MIDI');
            perInstrumentTunings[getActiveTuningInstKey()] = getTuningParams();
            rebuildMidiGeneratedCharts();
            showToast('Chart recalculado con tus ajustes MIDI.', 'success');
        }
    });

    [
        'tuningFrets', 'tuningMaxChords', 'tuningStyle', 'tuningHopoThreshold', 'tuningMinSustain',
        'tuningSustainGapMs', 'tuningStarPower', 'tuningDrumPedal', 'tuningDrumMaxHands',
        'tuningOpenNotesMode', 'tuningQuantizeGrid', 'tuningSemitoneStep', 'tuningFretBias',
        'tuningTrackOffsetSteps', 'tuningMinPitch', 'tuningMaxPitch', 'tuningAvoidStretch',
        'tuningMergeRepeated', 'chkDiffExpert', 'chkDiffHard', 'chkDiffMedium', 'chkDiffEasy'
    ].forEach(id => {
        document.getElementById(id)?.addEventListener('change', () => onPerInstrumentTuningChange('Ajustar conversion MIDI'));
    });

    ['tuningDiffCurve', 'tuningEasyNoChords'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', () => onPerInstrumentTuningChange('Cambiar curva de dificultad'));
    });

    document.getElementById('tuningDensity')?.addEventListener('input', (e) => {
        document.getElementById('densityLabel').textContent = `${e.target.value}%`;
    });
    document.getElementById('tuningDensity')?.addEventListener('change', () => onPerInstrumentTuningChange('Cambiar densidad de notas'));

    document.getElementById('tuningMinVelocity')?.addEventListener('input', (e) => {
        const lbl = document.getElementById('minVelocityLabel');
        if (lbl) lbl.textContent = `${e.target.value}`;
    });
    document.getElementById('tuningMinVelocity')?.addEventListener('change', () => onPerInstrumentTuningChange('Filtrar velocidad MIDI'));

    document.getElementById('highwayInstSelect')?.addEventListener('change', () => {
        const instKey = getActiveTuningInstKey();
        if (perInstrumentTunings[instKey]) applyTuningToUI(perInstrumentTunings[instKey]);
        updateDifficultyComparisonUI();
    });

    // ==================== EDICION DIRECTA DE NOTAS EN LA AUTOPISTA 3D ====================
    const getSelectedHwNoteRef = () => {
        if (!selectedHwNote) return null;
        const td = generatedCharts[selectedHwNote.instKey]?.[selectedHwNote.diff];
        if (!td || !td.notes || !td.notes[selectedHwNote.noteIndex]) return null;
        return { td, note: td.notes[selectedHwNote.noteIndex] };
    };

    const updateHighwayNoteBar = () => {
        const bar = document.getElementById('highwayNoteBar');
        const ref = getSelectedHwNoteRef();
        if (!bar) return;
        if (!ref) {
            bar.classList.add('hidden');
            return;
        }
        bar.classList.remove('hidden');
        const { note } = ref;
        const instLbl = (CharterEngine.INSTRUMENTS[selectedHwNote.instKey]?.label || selectedHwNote.instKey).split(' (')[0];
        const fretNames = { 0: 'Verde (G)', 1: 'Rojo (R)', 2: 'Amarillo (Y)', 3: 'Azul (B)', 4: 'Naranja (O)', 7: 'Abierta' };
        const sum = document.getElementById('selectedHwNoteSummary');
        if (sum) sum.textContent = `${instLbl} | ${selectedHwNote.diff} | ${note.timeSec.toFixed(2)}s | ${fretNames[note.fret] || `Traste ${note.fret}`}`;

        bar.querySelectorAll('.fret-btn').forEach(btn => {
            btn.classList.toggle('active', parseInt(btn.dataset.fret, 10) === note.fret);
        });
        document.getElementById('btnHwToggleHopo')?.classList.toggle('is-active', !!note.isHopo);
        document.getElementById('btnHwToggleTap')?.classList.toggle('is-active', !!note.isTap);
    };

    visualizer.onHighwayNoteClick = (hit) => {
        selectedHwNote = hit;
        updateHighwayNoteBar();
    };

    const setSelectedHwNoteFret = (newFret) => {
        const ref = getSelectedHwNoteRef();
        if (!ref) return;
        pushHistory('Cambiar traste de nota 3D');
        ref.note.fret = newFret;
        ref.note.rawChartFret = newFret;
        updateHighwayNoteBar();
        updateDifficultyComparisonUI();
    };

    document.querySelectorAll('#highwayNoteBar .fret-btn').forEach(btn => {
        btn.addEventListener('click', () => setSelectedHwNoteFret(parseInt(btn.dataset.fret, 10)));
    });
    document.getElementById('btnHwToggleHopo')?.addEventListener('click', () => {
        const ref = getSelectedHwNoteRef();
        if (!ref) return;
        pushHistory('Alternar HOPO');
        ref.note.isHopo = !ref.note.isHopo;
        if (ref.note.isHopo) ref.note.isTap = false;
        updateHighwayNoteBar();
    });
    document.getElementById('btnHwToggleTap')?.addEventListener('click', () => {
        const ref = getSelectedHwNoteRef();
        if (!ref) return;
        pushHistory('Alternar Tap');
        ref.note.isTap = !ref.note.isTap;
        if (ref.note.isTap) ref.note.isHopo = false;
        updateHighwayNoteBar();
    });
    const adjustHwNoteSustain = (deltaSteps) => {
        const ref = getSelectedHwNoteRef();
        if (!ref || !parsedMidi) return;
        pushHistory('Ajustar sustain de nota 3D');
        const stepTicks = Math.round((parsedMidi.resolution || 480) / 4);
        ref.note.sustainTicks = Math.max(0, (ref.note.sustainTicks || 0) + deltaSteps * stepTicks);
        ref.note.sustainSec = ref.note.sustainTicks > 0
            ? Math.max(0, parsedMidi.tickToSeconds(ref.note.tick + ref.note.sustainTicks) - ref.note.timeSec)
            : 0;
        updateHighwayNoteBar();
    };
    document.getElementById('btnHwSustainMinus')?.addEventListener('click', () => adjustHwNoteSustain(-1));
    document.getElementById('btnHwSustainPlus')?.addEventListener('click', () => adjustHwNoteSustain(1));

    const copySelectedHwNote = () => {
        const ref = getSelectedHwNoteRef();
        if (!ref) return false;
        historyManager.setClipboard('chartNote', { instKey: selectedHwNote.instKey, diff: selectedHwNote.diff, note: ref.note });
        showToast('Nota 3D copiada (Ctrl+V para pegar en el cabezal).', 'info');
        return true;
    };
    const pasteHwNoteAtPlayhead = () => {
        const clip = historyManager.getClipboard();
        if (!clip || clip.kind !== 'chartNote' || !parsedMidi) return false;
        const targetInst = selectedHwNote?.instKey || getActiveTuningInstKey();
        const targetDiff = selectedHwNote?.diff || selectedHighwayDiff;
        const td = generatedCharts[targetInst]?.[targetDiff];
        if (!td) return false;
        pushHistory('Pegar nota 3D');
        const res = parsedMidi.resolution || 480;
        const grid = Math.max(15, Math.round(res / 4));
        const chartSec = Math.max(0, audioManager.getCurrentTimeSec() - (audioManager.offsetMs || 0) / 1000);
        const tick = Math.max(0, Math.round(parsedMidi.secondsToTick(chartSec) / grid) * grid);
        const timeSec = parsedMidi.tickToSeconds(tick);
        const cloned = {
            ...clip.data.note,
            tick,
            timeSec,
            sustainSec: clip.data.note.sustainTicks > 0
                ? Math.max(0, parsedMidi.tickToSeconds(tick + clip.data.note.sustainTicks) - timeSec)
                : 0
        };
        td.notes.push(cloned);
        td.notes.sort((a, b) => a.tick - b.tick || a.fret - b.fret);
        const newIdx = td.notes.indexOf(cloned);
        selectedHwNote = { instKey: targetInst, diff: targetDiff, noteIndex: newIdx };
        visualizer.selectedHighwayNote = selectedHwNote;
        updateHighwayNoteBar();
        updateDifficultyComparisonUI();
        showToast('Nota 3D pegada en el cabezal.', 'success');
        return true;
    };
    const deleteSelectedHwNote = () => {
        const ref = getSelectedHwNoteRef();
        if (!ref) return false;
        pushHistory('Borrar nota 3D');
        ref.td.notes.splice(selectedHwNote.noteIndex, 1);
        selectedHwNote = null;
        visualizer.selectedHighwayNote = null;
        updateHighwayNoteBar();
        updateDifficultyComparisonUI();
        updateMetricsPanel();
        showToast('Nota 3D eliminada (Ctrl+Z para deshacer).', 'info');
        return true;
    };
    document.getElementById('btnHwCopyNote')?.addEventListener('click', copySelectedHwNote);
    document.getElementById('btnHwPasteNote')?.addEventListener('click', pasteHwNoteAtPlayhead);
    document.getElementById('btnHwDeleteNote')?.addEventListener('click', deleteSelectedHwNote);
    document.getElementById('btnHwCloseBar')?.addEventListener('click', () => {
        selectedHwNote = null;
        visualizer.selectedHighwayNote = null;
        updateHighwayNoteBar();
    });

    const updateActiveInstrumentSelectors = () => {
        const playable = getPlayableHighwayInstruments();
        ['statsInstSelect', 'highwayInstSelect'].forEach(selId => {
            const sel = document.getElementById(selId);
            if (!sel) return;
            const prev = sel.value;
            sel.innerHTML = '';
            playable.forEach(k => {
                const opt = document.createElement('option');
                opt.value = k;
                opt.textContent = CharterEngine.INSTRUMENTS[k]?.label || k;
                sel.appendChild(opt);
            });
            if (playable.includes(prev)) sel.value = prev;
        });
        selectedMultiInsts = playable.slice(0, 4);
        renderMultiTrackPills();
        updateDifficultyComparisonUI();
    };

    const updateMetricsPanel = () => {
        const inst = document.getElementById('statsInstSelect')?.value || getPlayableHighwayInstruments()[0];
        const diffsObj = generatedCharts[inst];
        const td = diffsObj ? (diffsObj.Expert || diffsObj.Hard || diffsObj.Medium || diffsObj.Easy) : null;
        const stats = CharterEngine.computeTrackStats(td);
        document.getElementById('statTotalNotes').textContent = stats.totalNotes;
        document.getElementById('statNpsAvg').textContent = stats.avgNps;
        document.getElementById('statNpsPeak').textContent = `${stats.peakNps} / ${stats.spCount} SP`;
        document.getElementById('statSuggestedDiff').textContent = stats.totalNotes ? `Tier ${stats.suggestedTier}` : '-';
    };

    document.getElementById('statsInstSelect')?.addEventListener('change', updateMetricsPanel);
    document.getElementById('btnApplySuggestedDiff')?.addEventListener('click', () => { syncSuggestedTiersToMatrix(); showToast('Dificultades 0-6 actualizadas.', 'success'); });

    document.querySelectorAll('#diffSegmented button').forEach(btn => {
        btn.addEventListener('click', () => setActiveHighwayDiff(btn.dataset.diff));
    });

    // ==================== INICIO, TEMPOS Y AUDIO ====================
    const refreshAfterTimelineChange = () => {
        if (!parsedMidi) return;
        parsedMidi.rebuildTempoMap();
        updateTopbarSummary();
        renderTempoMapTable();
        audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
        if (projectMode === 'midi') rebuildMidiGeneratedCharts();
        else CharterEngine.shiftAndRefreshCharts(parsedMidi, generatedCharts, 0);
        rebuildVocalExports();
        renderSectionsTable();
    };

    const setGlobalOffsetMs = (val) => {
        const clean = Math.round(parseInt(val || '0', 10));
        audioManager.offsetMs = clean;
        const inp = document.getElementById('audioOffsetMs');
        if (inp) inp.value = clean;
    };

    visualizer.onWaveformOffsetDrag = (ms) => setGlobalOffsetMs(ms);
    visualizer.onWaveformSeek = (sec) => audioManager.seek(sec);

    document.getElementById('audioOffsetMs')?.addEventListener('input', (e) => { audioManager.offsetMs = parseInt(e.target.value || '0', 10); });
    const nudgeOffset = (d) => { pushHistory(`Ajustar offset (${d > 0 ? '+' : ''}${d}ms)`); setGlobalOffsetMs((audioManager.offsetMs || 0) + d); };
    document.getElementById('btnOffsetM100')?.addEventListener('click', () => nudgeOffset(-100));
    document.getElementById('btnOffsetM25')?.addEventListener('click', () => nudgeOffset(-25));
    document.getElementById('btnOffsetM5')?.addEventListener('click', () => nudgeOffset(-5));
    document.getElementById('btnOffsetP5')?.addEventListener('click', () => nudgeOffset(5));
    document.getElementById('btnOffsetP25')?.addEventListener('click', () => nudgeOffset(25));
    document.getElementById('btnOffsetP100')?.addEventListener('click', () => nudgeOffset(100));
    document.getElementById('btnOffsetZero')?.addEventListener('click', () => { pushHistory('Restablecer offset a 0ms'); setGlobalOffsetMs(0); });

    document.getElementById('btnDetectAudioOnset')?.addEventListener('click', () => {
        const onset = audioManager.detectAudioOnsetMs();
        if (onset === null) { showToast('Sube un audio en Audio / Stems primero.', 'warning'); return; }
        pushHistory('Detectar silencio inicial');
        setGlobalOffsetMs(onset);
        showToast(`Offset calibrado: ${onset} ms.`, 'success');
    });
    document.getElementById('btnSnapOffsetPlayhead')?.addEventListener('click', () => {
        const ms = Math.round(audioManager.getCurrentTimeSec() * 1000);
        pushHistory('Fijar inicio en cabezal');
        setGlobalOffsetMs(ms);
        showToast(`Inicio fijado en ${ms} ms.`, 'success');
    });

    const shiftChartStart = (deltaTicks, label) => {
        if (!parsedMidi) return;
        pushHistory(`Mover inicio (${label})`);
        const actual = parsedMidi.shiftAllTicks(deltaTicks);
        if (actual !== 0) {
            if (projectMode === 'imported') CharterEngine.shiftAndRefreshCharts(parsedMidi, generatedCharts, actual);
            vocalNotes.forEach(vn => { vn.tick = Math.max(0, vn.tick + actual); });
            sections.forEach(s => { if (s.tick > 0 || actual > 0) s.tick = Math.max(0, s.tick + actual); });
            refreshAfterTimelineChange();
            showToast(`Inicio movido (${label}).`, 'info');
        } else {
            showToast('Las notas ya estan en el tick 0.', 'warning');
        }
    };

    document.getElementById('btnShiftMinus1M')?.addEventListener('click', () => parsedMidi && shiftChartStart(-parsedMidi.resolution * 4, '-1 compas'));
    document.getElementById('btnShiftMinus1B')?.addEventListener('click', () => parsedMidi && shiftChartStart(-parsedMidi.resolution, '-1 pulso'));
    document.getElementById('btnShiftPlus1B')?.addEventListener('click', () => parsedMidi && shiftChartStart(parsedMidi.resolution, '+1 pulso'));
    document.getElementById('btnShiftPlus1M')?.addEventListener('click', () => parsedMidi && shiftChartStart(parsedMidi.resolution * 4, '+1 compas'));
    document.getElementById('btnShiftPlus2M')?.addEventListener('click', () => parsedMidi && shiftChartStart(parsedMidi.resolution * 8, '+2 compases'));
    document.getElementById('btnAlignFirstNoteM2')?.addEventListener('click', () => parsedMidi && shiftChartStart((parsedMidi.resolution * 4) - parsedMidi.getFirstNoteTick(), '1a nota en M2'));
    document.getElementById('waveformZoom')?.addEventListener('input', (e) => { document.getElementById('waveformZoomLabel').textContent = `${e.target.value}s`; });

    const renderTempoMapTable = () => {
        const tbody = document.getElementById('tempoMapBody');
        if (!tbody || !parsedMidi) return;
        tbody.innerHTML = '';
        const res = parsedMidi.resolution || 480;
        parsedMidi.tempos.slice(0, 120).forEach((t, idx) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="mono subtext">M${(t.tick / (res * 4) + 1).toFixed(1)}</td>
                <td><input type="number" class="input input-sm mono tempo-bpm-input" data-idx="${idx}" value="${t.bpm}" step="0.5" min="25" max="360" style="width:76px;"></td>
                <td style="text-align:right;">${idx === 0 ? '<span class="subtext">Base</span>' : `<button class="btn btn-xs btn-danger btn-del-tempo" data-idx="${idx}">X</button>`}</td>`;
            tbody.appendChild(tr);
        });
        tbody.querySelectorAll('.tempo-bpm-input').forEach(inp => {
            inp.addEventListener('change', () => {
                const val = parseFloat(inp.value);
                if (!isNaN(val) && val >= 25 && val <= 360) {
                    pushHistory('Editar BPM');
                    parsedMidi.tempos[parseInt(inp.dataset.idx, 10)].bpm = val;
                    refreshAfterTimelineChange();
                }
            });
        });
        tbody.querySelectorAll('.btn-del-tempo').forEach(btn => {
            btn.addEventListener('click', () => {
                const i = parseInt(btn.dataset.idx, 10);
                if (i > 0) { pushHistory('Borrar marcador de tempo'); parsedMidi.tempos.splice(i, 1); refreshAfterTimelineChange(); }
            });
        });
    };

    document.getElementById('btnAddTempoMarker')?.addEventListener('click', () => {
        if (!parsedMidi) return;
        const m = Math.max(1, parseInt(document.getElementById('newTempoMeasure')?.value || '1', 10));
        const bpm = Math.max(25, Math.min(360, parseFloat(document.getElementById('newTempoBpm')?.value || '120')));
        const [num, den] = (document.getElementById('newTempoTs')?.value || '4/4').split('/').map(Number);
        const tick = (m - 1) * parsedMidi.resolution * 4;
        parsedMidi.tempos.push({ tick, bpm, usPerQuarter: Math.round(60000000 / bpm) });
        parsedMidi.timeSignatures = parsedMidi.timeSignatures.filter(ts => ts.tick !== tick);
        parsedMidi.timeSignatures.push({ tick, numerator: num || 4, denominator: den || 4 });
        refreshAfterTimelineChange();
        showToast(`Tempo fijado en M${m}: ${bpm} BPM.`, 'success');
    });

    document.getElementById('btnHalfBpm')?.addEventListener('click', () => { if (parsedMidi) { parsedMidi.scaleAllTempos(0.5); refreshAfterTimelineChange(); } });
    document.getElementById('btnDoubleBpm')?.addEventListener('click', () => { if (parsedMidi) { parsedMidi.scaleAllTempos(2.0); refreshAfterTimelineChange(); } });
    document.getElementById('btnFlattenTempo')?.addEventListener('click', () => {
        if (!parsedMidi || !parsedMidi.tempos.length) return;
        const avg = Math.round((parsedMidi.tempos.reduce((a, t) => a + t.bpm, 0) / parsedMidi.tempos.length) * 10) / 10;
        parsedMidi.flattenTempo(avg);
        refreshAfterTimelineChange();
        showToast(`BPM aplanado a ${avg}.`, 'success');
    });
    document.getElementById('btnDetectAudioBpm')?.addEventListener('click', () => {
        const bpm = audioManager.estimateAudioBpm();
        if (!bpm) { showToast('Sube un audio primero.', 'warning'); return; }
        document.getElementById('newTempoBpm').value = bpm;
        if (parsedMidi) { parsedMidi.flattenTempo(bpm); refreshAfterTimelineChange(); }
        showToast(`BPM detectado: ${bpm}.`, 'success');
    });
    document.getElementById('btnTapTempo')?.addEventListener('click', () => {
        const now = performance.now();
        if (tapTempoTimestamps.length && now - tapTempoTimestamps[tapTempoTimestamps.length - 1] > 2200) tapTempoTimestamps = [];
        tapTempoTimestamps.push(now);
        if (tapTempoTimestamps.length > 8) tapTempoTimestamps.shift();
        const r = document.getElementById('tapTempoReadout');
        if (tapTempoTimestamps.length >= 2) {
            let sum = 0;
            for (let i = 1; i < tapTempoTimestamps.length; i++) sum += tapTempoTimestamps[i] - tapTempoTimestamps[i - 1];
            const bpm = Math.round((60000 / (sum / (tapTempoTimestamps.length - 1))) * 10) / 10;
            document.getElementById('newTempoBpm').value = bpm;
            if (r) r.textContent = `Tap Tempo: ${bpm} BPM (${tapTempoTimestamps.length} pulsos).`;
        } else if (r) r.textContent = 'Sigue pulsando al ritmo...';
    });

    const ALL_STEM_SLOTS = [
        'song', 'guitar', 'rhythm', 'bass', 'drums', 'keys', 'vocals',
        'drums_1', 'drums_2', 'drums_3', 'drums_4', 'vocals_1', 'vocals_2', 'crowd', 'preview'
    ];
    const ADVANCED_STEM_SLOTS = new Set(['drums_1', 'drums_2', 'drums_3', 'drums_4', 'vocals_1', 'vocals_2', 'crowd', 'preview']);

    const refreshStemsCounterUI = () => {
        const count = Object.keys(audioManager.stems).length;
        const badge = document.getElementById('stemsLoadedCounter');
        if (badge) badge.textContent = `${count} / 15 stems`;
        const assetAudio = document.getElementById('assetAudioStatus');
        if (assetAudio) assetAudio.textContent = `${count} archivo${count === 1 ? '' : 's'}`;
    };

    const handleStemUpload = async (key, file, silent = false) => {
        const lbl = document.getElementById(`stemName_${key}`);
        if (lbl) lbl.textContent = `Cargando ${file.name}...`;
        try {
            const { duration, decoded } = await audioManager.loadStemFile(key, file);
            if (lbl) lbl.textContent = decoded ? `${file.name} (${duration.toFixed(1)}s)` : `${file.name} (listo para ZIP)`;
            if (ADVANCED_STEM_SLOTS.has(key)) {
                const det = document.getElementById('advancedStemsDetails');
                if (det) det.open = true;
            }
            markRoomDone('room-studio', true);
            refreshStemsCounterUI();
            updateTopbarSummary();
            if (file.name.toLowerCase().endsWith('.mp3')) {
                const id3 = await MetadataResolver.extractId3FromAudioFile(file);
                if (id3) { applyMetadataObject(id3, false); if (!silent) showToast(`Audio + etiquetas ID3v2 leidas de ${file.name}.`, 'success'); return; }
            }
            if (!silent) {
                showToast(
                    decoded ? `Audio cargado en ${key}.` : `${file.name} guardado en ${key} para ZIP (codec no reproducible en navegador).`,
                    decoded ? 'success' : 'info'
                );
            }
        } catch (err) {
            if (lbl) lbl.textContent = 'Error leyendo archivo';
            if (!silent) showToast(`Error leyendo ${file.name}.`, 'error');
        }
    };

    document.getElementById('btnBatchUploadStems')?.addEventListener('click', () => document.getElementById('batchStemsInput')?.click());
    document.getElementById('batchStemsInput')?.addEventListener('change', async (e) => {
        const pairs = ChartImporter.assignUniqueAudioStemSlots(e.target.files);
        for (const { slot, file } of pairs) {
            await handleStemUpload(slot, file, true);
        }
        e.target.value = '';
        if (pairs.length > 0) showToast(`${pairs.length} stem(s) asignados automaticamente.`, 'success');
    });

    ALL_STEM_SLOTS.forEach(key => {
        document.getElementById(`stemFile_${key}`)?.addEventListener('change', (e) => {
            if (e.target.files[0]) handleStemUpload(key, e.target.files[0]);
            e.target.value = '';
        });
        const mBtn = document.getElementById(`stemMute_${key}`);
        const sBtn = document.getElementById(`stemSolo_${key}`);
        const cBtn = document.getElementById(`stemClear_${key}`);
        mBtn?.addEventListener('click', () => {
            if (!audioManager.stems[key]) return;
            audioManager.stems[key].mute = !audioManager.stems[key].mute;
            mBtn.classList.toggle('active-mute', audioManager.stems[key].mute);
            if (audioManager.isPlaying) audioManager.seek(audioManager.getCurrentTimeSec());
        });
        sBtn?.addEventListener('click', () => {
            if (!audioManager.stems[key]) return;
            audioManager.stems[key].solo = !audioManager.stems[key].solo;
            sBtn.classList.toggle('active-solo', audioManager.stems[key].solo);
            if (audioManager.isPlaying) audioManager.seek(audioManager.getCurrentTimeSec());
        });
        cBtn?.addEventListener('click', () => {
            if (!audioManager.stems[key]) return;
            audioManager.removeStem(key);
            const lbl = document.getElementById(`stemName_${key}`);
            if (lbl) lbl.textContent = 'Sin audio';
            mBtn?.classList.remove('active-mute');
            sBtn?.classList.remove('active-solo');
            refreshStemsCounterUI();
            updateTopbarSummary();
            showToast(`Stem ${key} quitado.`, 'info');
        });
    });

    // ==================== SALA 3: ESTUDIO VOCAL KARAOKE + ARRASTRE FINO ====================
    const populateVocalTrackDropdown = () => {
        const sel = document.getElementById('vocalTrackSelect');
        if (!sel || !parsedMidi) return;
        sel.innerHTML = '';
        if (projectMode === 'imported' && vocalNotes.length > 0) {
            const opt = document.createElement('option');
            opt.value = 'imported_vocals';
            opt.textContent = `Vocales Importadas (${vocalNotes.length})`;
            opt.selected = true;
            sel.appendChild(opt);
        }
        (parsedMidi.tracks || []).forEach(trk => {
            const opt = document.createElement('option');
            opt.value = trk.id;
            opt.textContent = `#${trk.id + 1}: ${trk.name} (${trk.notes.length})`;
            if (projectMode === 'midi' && trackAssignments[trk.id] === 'vocals') opt.selected = true;
            sel.appendChild(opt);
        });
    };

    const loadVocalNotesFromSelectedTrack = (detectExpressions = true) => {
        if (!parsedMidi) return;
        const val = document.getElementById('vocalTrackSelect')?.value;
        if (val === 'imported_vocals') return;
        const trk = parsedMidi.tracks[parseInt(val || '0', 10)];
        if (!trk) { vocalNotes = []; rebuildVocalExports(); return; }
        vocalNotes = LyricsAligner.extractVocalNotesFromTrack(parsedMidi, trk, { detectBends: detectExpressions, detectWhistles: detectExpressions });
        selectedVocalIdx = -1;
        visualizer.selectedVocalIndex = -1;
        updateSelectedVocalInspector();
        rebuildVocalExports();
    };

    document.getElementById('vocalTrackSelect')?.addEventListener('change', () => {
        loadVocalNotesFromSelectedTrack(true);
        if (document.getElementById('lyricsTextInput')?.value.trim()) alignCurrentLyrics();
    });

    const rebuildVocalExports = () => {
        const compiled = LyricsAligner.buildExportEvents(vocalNotes, parsedMidi);
        lyricEvents = compiled.events;
        vocalPhrases = compiled.phrases;
        const slideCount = vocalNotes.filter(n => n.isSlide).length;
        const whistleCount = vocalNotes.filter(n => n.isWhistle).length;
        document.getElementById('vocalStatsCounter').textContent = `Notas: ${vocalNotes.length - slideCount} | Slides: ${slideCount} | Whistles: ${whistleCount}`;
        document.getElementById('lyricCountLabel').textContent = lyricEvents.length;
        updateSyllableCounter();
        renderVisualPhraseCards();
        renderLyricsEventsTable();
        updateTopbarSummary();
        if (vocalNotes.length > 0) markRoomDone('room-vocals', true);
    };

    // ==================== EDITOR VISUAL INTUITIVO DE LETRAS POR FRASES ====================
    document.querySelectorAll('#lyricsViewModeSeg button').forEach(btn => {
        btn.addEventListener('click', () => {
            const mode = btn.dataset.lmode;
            document.querySelectorAll('#lyricsViewModeSeg button').forEach(b => b.classList.toggle('active', b.dataset.lmode === mode));
            document.getElementById('vocalPhraseCardsWrap')?.classList.toggle('hidden', mode !== 'visual');
            document.getElementById('vocalRawTextWrap')?.classList.toggle('hidden', mode !== 'raw');
        });
    });

    const formatPhraseReadableText = (notesInPhrase) => {
        return notesInPhrase
            .filter(n => !n.isSlide)
            .map(n => {
                const raw = LyricsAligner.formatSyllableToken(n);
                const endsH = raw.endsWith('-') || raw.includes('-#') || raw.includes('-^');
                const disp = raw.replace(/[#\^%]/g, '').replace(/-$/, '').replace(/=$/, '-');
                return endsH ? disp : `${disp} `;
            }).join('').trim();
    };

    const syncTextareaFromVocalNotes = () => {
        const area = document.getElementById('lyricsTextInput');
        if (!area || !vocalNotes.length) return;
        const groups = new Map();
        vocalNotes.forEach(n => {
            if (!groups.has(n.phraseIdx)) groups.set(n.phraseIdx, []);
            groups.get(n.phraseIdx).push(n);
        });
        const lines = Array.from(groups.keys()).sort((a, b) => a - b).map(k => {
            return groups.get(k).filter(n => !n.isSlide).map(n => LyricsAligner.formatSyllableToken(n)).join(' ');
        });
        area.value = lines.join('\n');
    };

    const updateSinglePhraseFromText = (phraseIdx, rawLineText) => {
        if (!parsedMidi || !vocalNotes.length) return;
        const phraseIndices = [];
        vocalNotes.forEach((n, idx) => { if (n.phraseIdx === phraseIdx) phraseIndices.push(idx); });
        if (!phraseIndices.length) return;

        pushHistory(`Editar Frase ${phraseIdx + 1}`);
        const mode = document.getElementById('lyricsModeSelect')?.value || 'syllables';
        const tokens = (LyricsAligner.tokenizeTextToLines(rawLineText, mode)[0]) || [];
        const res = parsedMidi.resolution || 480;
        const gapTicks = Math.max(8, Math.round(res / 16));

        const subNotes = phraseIndices.map(i => ({ ...vocalNotes[i] }));
        const nonSlides = () => subNotes.filter(n => !n.isSlide);

        // Si hay mas silabas que notas en esta frase, subdividir las notas mas largas dentro de esta frase
        let safety = 0;
        while (nonSlides().length < tokens.length && safety < 16) {
            safety++;
            let longestIdx = -1, maxD = 0;
            for (let i = 0; i < subNotes.length; i++) {
                if (subNotes[i].durationTicks > maxD) { maxD = subNotes[i].durationTicks; longestIdx = i; }
            }
            if (longestIdx < 0 || maxD < Math.round(res / 6)) break;
            const t = subNotes[longestIdx];
            const half = Math.max(Math.round(res / 16), Math.floor((t.durationTicks - gapTicks) / 2));
            const s2 = t.tick + half + gapTicks;
            const d2 = Math.max(Math.round(res / 16), (t.tick + t.durationTicks) - s2);
            t.durationTicks = half;
            subNotes.splice(longestIdx + 1, 0, { ...t, id: LyricsAligner.makeId(), tick: s2, durationTicks: d2, isSlide: false, syllable: '' });
        }

        // Si sobran notas en esta frase, marcar los melismas extra como slide (+)
        const avail = nonSlides();
        const extra = avail.length - tokens.length;
        if (extra > 0 && tokens.length > 0) {
            const cands = [];
            for (let i = 1; i < subNotes.length; i++) {
                if (subNotes[i].isSlide) continue;
                const g = Math.max(0, subNotes[i].tick - (subNotes[i - 1].tick + subNotes[i - 1].durationTicks));
                cands.push({ idx: i, g });
            }
            cands.sort((a, b) => a.g - b.g);
            cands.slice(0, extra).forEach(c => { subNotes[c.idx].isSlide = true; subNotes[c.idx].syllable = '+'; });
        }

        let cur = 0;
        subNotes.forEach(n => {
            n.phraseIdx = phraseIdx;
            if (n.isSlide) { n.syllable = '+'; return; }
            if (cur < tokens.length) {
                LyricsAligner.applyRawTokenToNote(n, tokens[cur++]);
                n.phraseIdx = phraseIdx;
            } else {
                n.isSlide = true;
                n.syllable = '+';
            }
        });

        // Reemplazar solo esa frase en vocalNotes
        const before = vocalNotes.slice(0, phraseIndices[0]);
        const after = vocalNotes.slice(phraseIndices[phraseIndices.length - 1] + 1);
        vocalNotes = [...before, ...subNotes, ...after];
        syncTextareaFromVocalNotes();
        rebuildVocalExports();
        updateSelectedVocalInspector();
        showToast(`Frase ${phraseIdx + 1} actualizada (${tokens.length} silabas).`, 'success');
    };

    const renderVisualPhraseCards = () => {
        const wrap = document.getElementById('vocalPhraseCardsWrap');
        if (!wrap) return;
        wrap.innerHTML = '';

        if (!vocalNotes.length || !parsedMidi) {
            wrap.innerHTML = '<div class="muted" style="text-align:center; padding:18px; font-size:12px;">Carga un MIDI o la cancion Demo para editar cada frase con pastillas visuales aqui.</div>';
            return;
        }

        const groups = new Map();
        vocalNotes.forEach((vn, idx) => {
            if (!groups.has(vn.phraseIdx)) groups.set(vn.phraseIdx, []);
            groups.get(vn.phraseIdx).push({ vn, idx });
        });

        const selectedPhraseIdx = (selectedVocalIdx >= 0 && vocalNotes[selectedVocalIdx]) ? vocalNotes[selectedVocalIdx].phraseIdx : -1;

        Array.from(groups.keys()).sort((a, b) => a - b).forEach((pIdx, displayNum) => {
            const entries = groups.get(pIdx);
            const firstSec = parsedMidi.tickToSeconds(entries[0].vn.tick);
            const mainNotes = entries.filter(e => !e.vn.isSlide);
            const hasWhistle = entries.some(e => e.vn.isWhistle);
            const readable = formatPhraseReadableText(entries.map(e => e.vn));

            const card = document.createElement('div');
            card.className = `phrase-card ${pIdx === selectedPhraseIdx ? 'active-phrase' : ''}`;

            const head = document.createElement('div');
            head.className = 'phrase-card-head';
            head.innerHTML = `
                <div class="row-inline" style="gap:5px;">
                    <span class="badge badge-cyan">F${displayNum + 1}</span>
                    <span class="mono subtext">${formatTime(firstSec)}</span>
                    <span class="subtext">${mainNotes.length} sil.</span>
                    ${hasWhistle ? '<span class="badge badge-violet">Whistle</span>' : ''}
                </div>
                <div class="row-inline" style="gap:3px;">
                    <button type="button" class="btn btn-xs btn-ph-play" title="Escuchar esta frase">Oir</button>
                    <button type="button" class="btn btn-xs btn-ph-back" title="Adelantar frase 25ms">-25</button>
                    <button type="button" class="btn btn-xs btn-ph-fwd" title="Atrasar frase 25ms">+25</button>
                    <button type="button" class="btn btn-xs btn-ph-copy" title="Copiar frase completa">Copiar</button>
                </div>`;

            head.querySelector('.btn-ph-play').addEventListener('click', () => {
                selectVocalNote(entries[0].idx, false);
                const val = document.getElementById('vocalTrackSelect')?.value;
                const trkId = val === 'imported_vocals' ? null : parseInt(val || '0', 10);
                audioManager.seek(Math.max(0, firstSec - 0.15));
                audioManager.play(trkId);
                updatePlayButtonLabels();
            });
            head.querySelector('.btn-ph-back').addEventListener('click', () => {
                selectVocalNote(entries[0].idx, false);
                pushHistory(`Adelantar Frase ${displayNum + 1}`);
                const bpm = parsedMidi.tempos[0]?.bpm || 120;
                const dt = Math.round((-25 / 1000) * (bpm / 60) * (parsedMidi.resolution || 480));
                LyricsAligner.nudgeVocalTiming(vocalNotes, dt, 'phrase', entries[0].idx);
                rebuildVocalExports();
                updateSelectedVocalInspector();
            });
            head.querySelector('.btn-ph-fwd').addEventListener('click', () => {
                selectVocalNote(entries[0].idx, false);
                pushHistory(`Atrasar Frase ${displayNum + 1}`);
                const bpm = parsedMidi.tempos[0]?.bpm || 120;
                const dt = Math.round((25 / 1000) * (bpm / 60) * (parsedMidi.resolution || 480));
                LyricsAligner.nudgeVocalTiming(vocalNotes, dt, 'phrase', entries[0].idx);
                rebuildVocalExports();
                updateSelectedVocalInspector();
            });
            head.querySelector('.btn-ph-copy').addEventListener('click', () => {
                historyManager.setClipboard('vocalPhrase', entries.map(e => e.vn));
                showToast(`Frase F${displayNum + 1} copiada (${entries.length} notas). Usa Ctrl+V para pegarla en el cabezal.`, 'info');
            });

            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'phrase-card-input';
            input.value = readable;
            input.placeholder = 'Escribe esta frase naturalmente y pulsa Enter...';
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    input.blur();
                }
            });
            input.addEventListener('change', () => {
                if (input.value.trim() !== readable) {
                    updateSinglePhraseFromText(pIdx, input.value);
                }
            });

            const chipsRow = document.createElement('div');
            chipsRow.className = 'phrase-chips-row';
            entries.forEach(({ vn, idx }) => {
                const chip = document.createElement('button');
                chip.type = 'button';
                let cls = 'syl-chip';
                if (idx === selectedVocalIdx) cls += ' selected';
                else if (vn.isWhistle) cls += ' is-whistle';
                else if (vn.isSlide) cls += ' is-slide';
                else if (vn.isTalkie || vn.isLenientTalkie) cls += ' is-talkie';
                chip.className = cls;
                const lbl = LyricsAligner.formatSyllableToken(vn) || '?';
                const pName = MidiParser.pitchToNoteName(vn.pitch);
                chip.innerHTML = `<span>${lbl}</span><span class="chip-pitch">${pName}</span>`;
                chip.addEventListener('click', () => {
                    const tSec = parsedMidi.tickToSeconds(vn.tick);
                    audioManager.seek(Math.max(0, tSec + 0.02));
                    selectVocalNote(idx, true);
                    renderVisualPhraseCards();
                });
                chipsRow.appendChild(chip);
            });

            card.appendChild(head);
            card.appendChild(input);
            card.appendChild(chipsRow);
            wrap.appendChild(card);
        });
    };

    const renderLyricsEventsTable = () => {
        const tbody = document.getElementById('lyricsEventsBody');
        if (!tbody) return;
        tbody.innerHTML = '';
        if (!lyricEvents.length) {
            tbody.innerHTML = '<tr><td colspan="3" class="muted" style="text-align:center; padding:20px;">Sin eventos vocales.</td></tr>';
            return;
        }
        lyricEvents.slice(0, 350).forEach(ev => {
            const tr = document.createElement('tr');
            tr.style.cursor = 'pointer';
            const cls = ev.type === 'lyric' ? (ev.isWhistle ? 'badge-violet' : (ev.isSlide ? 'badge-green' : 'badge-cyan')) : 'badge-amber';
            tr.innerHTML = `<td class="mono subtext">${ev.timeSec.toFixed(2)}s</td><td><span class="badge ${cls}">${ev.type}</span></td><td class="mono" style="font-weight:600;">${ev.text}</td>`;
            tr.addEventListener('click', () => {
                audioManager.seek(Math.max(0, ev.timeSec - 0.1));
                const idx = vocalNotes.findIndex(v => v.tick === ev.tick);
                if (idx >= 0) selectVocalNote(idx, true);
            });
            tbody.appendChild(tr);
        });
    };

    const selectVocalNote = (idx, preview = true) => {
        if (idx < 0 || idx >= vocalNotes.length) {
            selectedVocalIdx = -1;
            visualizer.selectedVocalIndex = -1;
            updateSelectedVocalInspector();
            renderVisualPhraseCards();
            return;
        }
        selectedVocalIdx = idx;
        visualizer.selectedVocalIndex = idx;
        updateSelectedVocalInspector();
        renderVisualPhraseCards();
        if (preview && parsedMidi) {
            const vn = vocalNotes[idx];
            const next = vocalNotes[idx + 1];
            const durSec = Math.max(0.25, parsedMidi.tickToSeconds(vn.tick + vn.durationTicks) - parsedMidi.tickToSeconds(vn.tick));
            audioManager.previewSinglePitch(vn.pitch, durSec, (next && next.isSlide) ? next.pitch : null, vn.isVibrato);
        }
    };

    visualizer.onVocalNoteClick = (idx) => selectVocalNote(idx, true);

    // Arrastre directo de tubos vocales sobre el Piano Roll (mover tiempo/tono o estirar duracion!)
    visualizer.onVocalNoteDrag = (idx, payload) => {
        if (!parsedMidi || !vocalNotes[idx]) return;
        const vn = vocalNotes[idx];
        const res = parsedMidi.resolution || 480;
        const snap = Math.max(15, Math.round(res / 16)); // precision 1/64

        if (payload.mode === 'move') {
            if (!vocalDragUndoCaptured) { pushHistory('Mover tubo vocal'); vocalDragUndoCaptured = true; }
            const rawTick = parsedMidi.secondsToTick(payload.newStartSec);
            vn.tick = Math.max(0, Math.round(rawTick / snap) * snap);
            vn.pitch = payload.newPitch;
            vn.isWhistle = vn.pitch >= 82;
            selectedVocalIdx = idx;
            updateSelectedVocalInspector();
        } else if (payload.mode === 'resize') {
            if (!vocalDragUndoCaptured) { pushHistory('Cambiar duracion vocal'); vocalDragUndoCaptured = true; }
            const endSec = parsedMidi.tickToSeconds(vn.tick) + payload.newDurSec;
            const endTick = parsedMidi.secondsToTick(endSec);
            vn.durationTicks = Math.max(snap, Math.round((endTick - vn.tick) / snap) * snap);
            selectedVocalIdx = idx;
            updateSelectedVocalInspector();
        } else if (payload.mode === 'commit') {
            vocalDragUndoCaptured = false;
            const movedId = vn.id;
            vocalNotes.sort((a, b) => a.tick - b.tick);
            selectedVocalIdx = vocalNotes.findIndex(n => n.id === movedId);
            visualizer.selectedVocalIndex = selectedVocalIdx;
            rebuildVocalExports();
            if (selectedVocalIdx >= 0) audioManager.previewSinglePitch(vocalNotes[selectedVocalIdx].pitch, 0.25);
        }
    };

    // Ajuste fino -25ms / +25ms sobre nota, frase o todas las vocales
    const nudgeVocalMs = (deltaMs) => {
        if (!parsedMidi || !vocalNotes.length) return;
        const scope = document.getElementById('vocalNudgeScope')?.value || 'note';
        if (scope !== 'all' && selectedVocalIdx < 0) {
            showToast('Selecciona una nota vocal primero (o elige Todas las Vocales).', 'warning');
            return;
        }
        pushHistory(`Ajustar tiempo vocal (${deltaMs > 0 ? '+' : ''}${deltaMs}ms)`);
        const bpm = parsedMidi.tempos[0]?.bpm || 120;
        const deltaTicks = Math.round((deltaMs / 1000) * (bpm / 60) * (parsedMidi.resolution || 480));
        LyricsAligner.nudgeVocalTiming(vocalNotes, deltaTicks, scope, selectedVocalIdx);
        rebuildVocalExports();
        updateSelectedVocalInspector();
    };
    document.getElementById('btnVocalNudgeBack')?.addEventListener('click', () => nudgeVocalMs(-25));
    document.getElementById('btnVocalNudgeFwd')?.addEventListener('click', () => nudgeVocalMs(25));

    const updateSelectedVocalInspector = () => {
        const bar = document.getElementById('vocalInspectorBar');
        const controls = document.getElementById('vocalEditControls');
        const summary = document.getElementById('selectedVocalSummary');
        const sylIn = document.getElementById('editVocalSyllable');
        const pitchLbl = document.getElementById('editVocalPitchName');

        if (selectedVocalIdx < 0 || selectedVocalIdx >= vocalNotes.length) {
            bar?.classList.remove('has-selection');
            if (controls) { controls.style.opacity = '0.4'; controls.style.pointerEvents = 'none'; }
            if (summary) summary.textContent = 'Haz clic o arrastra cualquier tubo del Piano Roll para moverlo al milisegundo y aplicar expresiones vocales.';
            if (sylIn) sylIn.value = '';
            if (pitchLbl) pitchLbl.textContent = '--';
            return;
        }

        const vn = vocalNotes[selectedVocalIdx];
        const tSec = parsedMidi ? parsedMidi.tickToSeconds(vn.tick).toFixed(2) : '0.00';
        const pName = MidiParser.pitchToNoteName(vn.pitch);
        const tags = [];
        if (vn.isSlide) tags.push('SLIDE +');
        if (vn.isWhistle) tags.push('WHISTLE');
        if (vn.isVibrato) tags.push('VIBRATO');
        if (vn.isTalkie) tags.push('TALKIE #');
        if (vn.isLenientTalkie) tags.push('TALKIE ^');
        if (vn.hasRangeDivider) tags.push('RANGO %');
        if (vn.isOverdrive) tags.push('OD');

        bar?.classList.add('has-selection');
        if (controls) { controls.style.opacity = '1'; controls.style.pointerEvents = 'auto'; }
        if (summary) summary.textContent = `Nota #${selectedVocalIdx + 1} | ${pName} (${tSec}s) | Frase ${vn.phraseIdx + 1}` + (tags.length ? ` | [${tags.join(' / ')}]` : '');
        if (sylIn) sylIn.value = LyricsAligner.formatSyllableToken(vn);
        if (pitchLbl) pitchLbl.textContent = pName;
    };

    document.getElementById('editVocalSyllable')?.addEventListener('change', (e) => {
        if (selectedVocalIdx < 0 || !vocalNotes[selectedVocalIdx]) return;
        pushHistory('Editar silaba vocal');
        LyricsAligner.applyRawTokenToNote(vocalNotes[selectedVocalIdx], e.target.value);
        syncTextareaFromVocalNotes();
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });

    const shiftPitch = (delta) => {
        if (selectedVocalIdx < 0 || !vocalNotes[selectedVocalIdx]) return;
        pushHistory('Cambiar tono vocal');
        const vn = vocalNotes[selectedVocalIdx];
        vn.pitch = Math.max(36, Math.min(96, vn.pitch + delta));
        vn.isWhistle = vn.pitch >= 82;
        audioManager.previewSinglePitch(vn.pitch, 0.32, null, vn.isVibrato);
        updateSelectedVocalInspector();
        rebuildVocalExports();
    };
    document.getElementById('btnPitchDown')?.addEventListener('click', () => shiftPitch(-1));
    document.getElementById('btnPitchUp')?.addEventListener('click', () => shiftPitch(1));
    document.getElementById('btnPitchOctDown')?.addEventListener('click', () => shiftPitch(-12));
    document.getElementById('btnPitchOctUp')?.addEventListener('click', () => shiftPitch(12));

    const getSlideGapDiv = () => parseInt(document.getElementById('slideSpeedSelect')?.value || '16', 10);
    document.getElementById('btnToggleSlide')?.addEventListener('click', () => {
        if (selectedVocalIdx <= 0) { showToast('El slide (+) une con la nota anterior.', 'warning'); return; }
        pushHistory('Alternar Slide (+)');
        LyricsAligner.toggleSlide(vocalNotes, selectedVocalIdx, parsedMidi?.resolution || 480, getSlideGapDiv());
        selectVocalNote(selectedVocalIdx - 1, true);
        selectVocalNote(selectedVocalIdx + 1, false);
        rebuildVocalExports();
    });
    document.getElementById('btnSplitSlideUp')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        pushHistory('Dividir con Slide (+2 st)');
        LyricsAligner.splitNoteWithSlide(vocalNotes, selectedVocalIdx, 2, parsedMidi?.resolution || 480, getSlideGapDiv());
        selectVocalNote(selectedVocalIdx, true);
        rebuildVocalExports();
    });
    document.getElementById('btnSplitSlideDown')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        pushHistory('Dividir con Slide (-2 st)');
        LyricsAligner.splitNoteWithSlide(vocalNotes, selectedVocalIdx, -2, parsedMidi?.resolution || 480, getSlideGapDiv());
        selectVocalNote(selectedVocalIdx, true);
        rebuildVocalExports();
    });
    document.getElementById('btnApplyWhistle')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        pushHistory('Aplicar Whistle Note');
        const baseIdx = selectedVocalIdx;
        const newIdx = LyricsAligner.applyWhistleEffect(vocalNotes, baseIdx, parsedMidi?.resolution || 480, 12);
        if (newIdx >= 0) {
            audioManager.previewSinglePitch(vocalNotes[baseIdx].pitch, 0.72, vocalNotes[newIdx].pitch, false);
            selectVocalNote(newIdx, false);
            rebuildVocalExports();
            showToast('Whistle Note aplicado con slide (+) y divisor %.', 'success');
        }
    });
    document.getElementById('btnApplyVibrato')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        pushHistory('Aplicar Vibrato');
        LyricsAligner.applyVibratoEffect(vocalNotes, selectedVocalIdx, parsedMidi?.resolution || 480, 2, 1);
        audioManager.previewSinglePitch(vocalNotes[selectedVocalIdx].pitch, 0.65, null, true);
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });
    document.getElementById('btnToggleTalkie')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        pushHistory('Alternar Talkie #');
        const vn = vocalNotes[selectedVocalIdx];
        vn.isTalkie = !vn.isTalkie;
        if (vn.isTalkie) { vn.isLenientTalkie = false; vn.isSlide = false; }
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });
    document.getElementById('btnToggleLenientTalkie')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        pushHistory('Alternar Talkie ^');
        const vn = vocalNotes[selectedVocalIdx];
        vn.isLenientTalkie = !vn.isLenientTalkie;
        if (vn.isLenientTalkie) { vn.isTalkie = false; vn.isSlide = false; }
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });
    document.getElementById('btnToggleRangeDiv')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        pushHistory('Alternar Divisor de Rango %');
        vocalNotes[selectedVocalIdx].hasRangeDivider = !vocalNotes[selectedVocalIdx].hasRangeDivider;
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });
    document.getElementById('btnToggleVocalOd')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        pushHistory('Alternar Overdrive vocal');
        const ph = vocalNotes[selectedVocalIdx].phraseIdx;
        const nextSt = !vocalNotes[selectedVocalIdx].isOverdrive;
        vocalNotes.forEach(vn => { if (vn.phraseIdx === ph) vn.isOverdrive = nextSt; });
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });

    const copySelectedVocalNote = () => {
        if (selectedVocalIdx < 0 || !vocalNotes[selectedVocalIdx]) return false;
        historyManager.setClipboard('vocalNote', vocalNotes[selectedVocalIdx]);
        showToast(`Nota vocal "${LyricsAligner.formatSyllableToken(vocalNotes[selectedVocalIdx])}" copiada (Ctrl+V para pegar).`, 'info');
        return true;
    };

    const pasteVocalFromClipboard = () => {
        const clip = historyManager.getClipboard();
        if (!clip || !parsedMidi) return false;
        const res = parsedMidi.resolution || 480;
        const chartSec = Math.max(0, audioManager.getCurrentTimeSec() - (audioManager.offsetMs || 0) / 1000);
        const curTick = parsedMidi.secondsToTick(chartSec);

        if (clip.kind === 'vocalNote') {
            pushHistory('Pegar nota vocal');
            const src = clip.data;
            const targetTick = (selectedVocalIdx >= 0 && vocalNotes[selectedVocalIdx] && Math.abs(curTick - vocalNotes[selectedVocalIdx].tick) < res / 4)
                ? vocalNotes[selectedVocalIdx].tick + vocalNotes[selectedVocalIdx].durationTicks + Math.round(res / 8)
                : curTick;
            const pasted = { ...src, id: LyricsAligner.makeId(), tick: Math.max(0, targetTick) };
            vocalNotes.push(pasted);
            vocalNotes.sort((a, b) => a.tick - b.tick);
            LyricsAligner.recomputePhrasesAndDividers(vocalNotes, parsedMidi);
            selectVocalNote(vocalNotes.findIndex(n => n.id === pasted.id), true);
            rebuildVocalExports();
            showToast('Nota vocal pegada (Ctrl+Z para deshacer).', 'success');
            return true;
        }
        if (clip.kind === 'vocalPhrase' && Array.isArray(clip.data) && clip.data.length) {
            pushHistory('Pegar frase vocal');
            const baseTick = clip.data[0].tick;
            const maxPhrase = vocalNotes.reduce((m, n) => Math.max(m, n.phraseIdx || 0), -1) + 1;
            const pastedList = clip.data.map(src => ({
                ...src,
                id: LyricsAligner.makeId(),
                tick: Math.max(0, curTick + (src.tick - baseTick)),
                phraseIdx: maxPhrase
            }));
            vocalNotes.push(...pastedList);
            vocalNotes.sort((a, b) => a.tick - b.tick);
            selectVocalNote(vocalNotes.findIndex(n => n.id === pastedList[0].id), true);
            rebuildVocalExports();
            showToast(`Frase vocal pegada (${pastedList.length} notas).`, 'success');
            return true;
        }
        return false;
    };

    const duplicateSelectedVocalNote = () => {
        if (selectedVocalIdx < 0 || !vocalNotes[selectedVocalIdx] || !parsedMidi) return false;
        pushHistory('Duplicar nota vocal');
        const src = vocalNotes[selectedVocalIdx];
        const res = parsedMidi.resolution || 480;
        const dup = {
            ...src,
            id: LyricsAligner.makeId(),
            tick: src.tick + src.durationTicks + Math.round(res / 12)
        };
        vocalNotes.push(dup);
        vocalNotes.sort((a, b) => a.tick - b.tick);
        selectVocalNote(vocalNotes.findIndex(n => n.id === dup.id), true);
        rebuildVocalExports();
        showToast('Nota vocal duplicada.', 'success');
        return true;
    };

    const deleteSelectedVocalNote = () => {
        if (selectedVocalIdx < 0 || !vocalNotes[selectedVocalIdx]) return false;
        pushHistory('Borrar nota vocal');
        vocalNotes.splice(selectedVocalIdx, 1);
        selectVocalNote(-1, false);
        rebuildVocalExports();
        showToast('Nota vocal borrada (Ctrl+Z para deshacer).', 'info');
        return true;
    };

    document.getElementById('btnCopyVocalNote')?.addEventListener('click', copySelectedVocalNote);
    document.getElementById('btnPasteVocalNote')?.addEventListener('click', pasteVocalFromClipboard);
    document.getElementById('btnDupVocalNote')?.addEventListener('click', duplicateSelectedVocalNote);
    document.getElementById('btnDeleteVocalNote')?.addEventListener('click', deleteSelectedVocalNote);

    document.getElementById('btnAddVocalNote')?.addEventListener('click', () => {
        if (!parsedMidi) { showToast('Abre un proyecto o la Demo primero.', 'warning'); return; }
        pushHistory('Insertar nota vocal');
        const tick = parsedMidi.secondsToTick(audioManager.getCurrentTimeSec());
        const res = parsedMidi.resolution || 480;
        const vn = {
            id: LyricsAligner.makeId(), tick, durationTicks: Math.round(res * 0.75), pitch: 67, syllable: 'la',
            isSlide: false, isWhistle: false, isVibrato: false, isTalkie: false, isLenientTalkie: false,
            hasRangeDivider: false, phraseIdx: vocalNotes.length ? vocalNotes[vocalNotes.length - 1].phraseIdx : 0, isOverdrive: false
        };
        vocalNotes.push(vn);
        vocalNotes.sort((a, b) => a.tick - b.tick);
        LyricsAligner.recomputePhrasesAndDividers(vocalNotes, parsedMidi);
        selectVocalNote(vocalNotes.findIndex(n => n.id === vn.id), true);
        rebuildVocalExports();
    });

    document.getElementById('btnAutoVocalExpressions')?.addEventListener('click', () => {
        if (!parsedMidi) return;
        if (document.getElementById('vocalTrackSelect')?.value === 'imported_vocals') {
            LyricsAligner.recomputePhrasesAndDividers(vocalNotes, parsedMidi);
            rebuildVocalExports();
            showToast('Frases y divisores recalculados.', 'success');
            return;
        }
        loadVocalNotesFromSelectedTrack(true);
        if (document.getElementById('lyricsTextInput')?.value.trim()) alignCurrentLyrics();
        showToast('Slides, Whistle Notes y Vibratos detectados del MIDI.', 'success');
    });

    document.getElementById('btnSmoothVibrato')?.addEventListener('click', () => {
        if (!vocalNotes.length) return;
        const before = vocalNotes.length;
        vocalNotes = LyricsAligner.smoothMicroVibrato(vocalNotes, parsedMidi?.resolution || 480);
        LyricsAligner.recomputePhrasesAndDividers(vocalNotes, parsedMidi);
        selectVocalNote(-1, false);
        rebuildVocalExports();
        showToast(`Micro-vibrato suavizado: ${before} -> ${vocalNotes.length} tubos.`, 'success');
    });

    document.getElementById('btnPlayVocalPreview')?.addEventListener('click', () => {
        if (!parsedMidi) return;
        if (audioManager.isPlaying) { audioManager.pause(); }
        else {
            const val = document.getElementById('vocalTrackSelect')?.value;
            const trkId = val === 'imported_vocals' ? null : parseInt(val || '0', 10);
            let startTick = vocalNotes[0]?.tick || 0;
            if (selectedVocalIdx >= 0 && vocalNotes[selectedVocalIdx]) {
                const ph = vocalNotes[selectedVocalIdx].phraseIdx;
                const firstOfPhrase = vocalNotes.find(n => n.phraseIdx === ph);
                startTick = firstOfPhrase ? firstOfPhrase.tick : vocalNotes[selectedVocalIdx].tick;
            }
            audioManager.seek(Math.max(0, parsedMidi.tickToSeconds(startTick) - 0.25));
            audioManager.play(trkId);
        }
        updatePlayButtonLabels();
    });

    const tapBtn = document.getElementById('btnTapSyncMode');
    tapBtn?.addEventListener('click', () => {
        tapSyncActive = !tapSyncActive;
        tapBtn.textContent = `Tap-Sync (T): ${tapSyncActive ? 'ACTIVO' : 'OFF'}`;
        tapBtn.classList.toggle('is-active', tapSyncActive);
        if (tapSyncActive) showToast('Tap-Sync activo: reproduce y pulsa T en cada silaba cantada.', 'info');
    });

    const updateSyllableCounter = () => {
        const raw = document.getElementById('lyricsTextInput')?.value || '';
        const mode = document.getElementById('lyricsModeSelect')?.value || 'syllables';
        const lines = LyricsAligner.tokenizeTextToLines(raw, mode);
        const total = lines.reduce((a, l) => a + l.length, 0);
        const phrasesCnt = vocalPhrases.length || 0;
        const el = document.getElementById('syllableMatchBadge');
        if (el) el.textContent = `${lines.length} frases (${total} sil.) / ${phrasesCnt} frases MIDI`;
    };

    document.getElementById('lyricsTextInput')?.addEventListener('input', updateSyllableCounter);
    document.getElementById('lyricsModeSelect')?.addEventListener('change', updateSyllableCounter);
    document.getElementById('btnPreviewSyllables')?.addEventListener('click', () => {
        const area = document.getElementById('lyricsTextInput');
        if (area && area.value.trim()) {
            area.value = LyricsAligner.previewSyllableBreakdown(area.value, document.getElementById('lyricsModeSelect')?.value || 'syllables');
            updateSyllableCounter();
        }
    });
    document.getElementById('btnImportMidiLyrics')?.addEventListener('click', () => {
        if (!parsedMidi || !parsedMidi.embeddedLyrics.length) { showToast('No hay letras incrustadas.', 'warning'); return; }
        document.getElementById('lyricsTextInput').value = parsedMidi.embeddedLyrics.map(e => e.text).join(' ');
        updateSyllableCounter();
    });

    const alignCurrentLyrics = (recordUndo = true) => {
        if (!parsedMidi) return;
        const raw = document.getElementById('lyricsTextInput')?.value || '';
        const mode = document.getElementById('lyricsModeSelect')?.value || 'syllables';
        const respectSlides = document.getElementById('chkRespectSlides')?.checked ?? true;
        if (!vocalNotes.length) loadVocalNotesFromSelectedTrack(true);
        if (!vocalNotes.length) { showToast('No hay notas vocales. Usa LRC o Tap-Sync.', 'warning'); return; }
        if (recordUndo) pushHistory('Alinear letras por frases');
        LyricsAligner.alignLyricsPhraseAccurate(vocalNotes, raw, mode, parsedMidi, respectSlides);
        rebuildVocalExports();
        updateSelectedVocalInspector();
        if (recordUndo) showToast('Letras alineadas por frases musicales exactas (cero desfase).', 'success');
    };
    document.getElementById('btnAlignLyrics')?.addEventListener('click', () => alignCurrentLyrics(true));

    document.getElementById('btnApplyLrc')?.addEventListener('click', () => {
        const raw = document.getElementById('lyricsTextInput')?.value || '';
        const res = LyricsAligner.parseLrcAndAlign(raw, parsedMidi, vocalNotes, document.getElementById('lyricsModeSelect')?.value || 'syllables');
        if (!res) { showToast('No se encontraron marcas LRC [mm:ss.xx].', 'warning'); return; }
        pushHistory('Importar letras LRC');
        vocalNotes = res.vocalNotes;
        rebuildVocalExports();
        updateSelectedVocalInspector();
        showToast(`LRC importado: ${res.lineCount} frases sincronizadas.`, 'success');
    });

    const renderSectionsTable = () => {
        const tbody = document.getElementById('sectionsListBody');
        if (!tbody) return;
        tbody.innerHTML = '';
        sections.sort((a, b) => a.tick - b.tick);
        sections.forEach((sec, idx) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td class="mono subtext">${sec.tick}</td><td>${sec.name}</td><td style="text-align:right;"><button class="btn btn-xs btn-danger btn-del-sec" data-idx="${idx}">X</button></td>`;
            tbody.appendChild(tr);
        });
        tbody.querySelectorAll('.btn-del-sec').forEach(btn => {
            btn.addEventListener('click', () => { sections.splice(parseInt(btn.dataset.idx, 10), 1); renderSectionsTable(); });
        });
    };
    document.getElementById('btnAutoSections')?.addEventListener('click', () => { sections = LyricsAligner.autoGenerateSections(parsedMidi); renderSectionsTable(); showToast(`${sections.length} secciones generadas.`, 'success'); });
    document.getElementById('btnAddSection')?.addEventListener('click', () => {
        const m = Math.max(1, parseInt(document.getElementById('newSectionMeasure')?.value || '1', 10));
        const name = (document.getElementById('newSectionName')?.value || '').trim();
        if (!name) return;
        sections.push({ tick: (m - 1) * (parsedMidi ? parsedMidi.resolution : 480) * 4, name });
        document.getElementById('newSectionName').value = '';
        renderSectionsTable();
    });

    // ==================== TRANSPORTE Y BUCLE 60 FPS ====================
    const updatePlayButtonLabels = () => {
        const btn = document.getElementById('btnPlayPause');
        if (btn) btn.textContent = audioManager.isPlaying ? 'Pausar' : 'Reproducir';
    };
    const toggleMainPlayback = () => {
        if (audioManager.isPlaying) audioManager.pause();
        else audioManager.play(null);
        updatePlayButtonLabels();
    };
    document.getElementById('btnPlayPause')?.addEventListener('click', toggleMainPlayback);
    document.getElementById('btnRestartVis')?.addEventListener('click', () => audioManager.seek(0));

    const scrubber = document.getElementById('timeScrubber');
    scrubber?.addEventListener('input', () => audioManager.seek((parseFloat(scrubber.value) / 100) * audioManager.durationSec));
    document.getElementById('audioSourceMode')?.addEventListener('change', (e) => {
        audioManager.sourceMode = e.target.value;
        if (audioManager.isPlaying) audioManager.seek(audioManager.getCurrentTimeSec());
    });
    document.getElementById('midiSynthVolume')?.addEventListener('input', (e) => { audioManager.midiVolume = parseInt(e.target.value, 10) / 100; });
    document.getElementById('masterStemVolume')?.addEventListener('input', (e) => {
        audioManager.stemMasterVolume = parseInt(e.target.value, 10) / 100;
        if (audioManager.isPlaying) audioManager.seek(audioManager.getCurrentTimeSec());
    });
    document.getElementById('midiAuditionFilter')?.addEventListener('change', (e) => { audioManager.auditionRoleFilter = e.target.value; });
    document.getElementById('playbackRateSelect')?.addEventListener('change', (e) => {
        audioManager.playbackRate = parseFloat(e.target.value || '1.0');
        if (audioManager.isPlaying) audioManager.seek(audioManager.getCurrentTimeSec());
    });

    const metroBtn = document.getElementById('btnMetronomeToggle');
    metroBtn?.addEventListener('click', () => {
        audioManager.metronomeEnabled = !audioManager.metronomeEnabled;
        metroBtn.textContent = `Metronomo: ${audioManager.metronomeEnabled ? 'ON' : 'OFF'}`;
        metroBtn.classList.toggle('is-active', audioManager.metronomeEnabled);
    });

    window.addEventListener('keydown', (e) => {
        const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
        const mod = e.ctrlKey || e.metaKey;

        if (e.key === 'Escape') {
            codeModal?.classList.remove('open');
            analyzerModal?.classList.remove('open');
            selectedHwNote = null;
            visualizer.selectedHighwayNote = null;
            updateHighwayNoteBar();
            return;
        }

        // Atajos globales Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z (respetando edicion nativa dentro de inputs de texto)
        if (mod && !isTyping) {
            const k = e.key.toLowerCase();
            if (k === 'z' && !e.shiftKey) {
                e.preventDefault();
                performUndo();
                return;
            }
            if (k === 'y' || (k === 'z' && e.shiftKey)) {
                e.preventDefault();
                performRedo();
                return;
            }
            if (k === 'c') {
                if (activeRoomId === 'room-vocals' && copySelectedVocalNote()) { e.preventDefault(); return; }
                if (activeRoomId === 'room-studio' && copySelectedHwNote()) { e.preventDefault(); return; }
            }
            if (k === 'v') {
                if (activeRoomId === 'room-vocals' && pasteVocalFromClipboard()) { e.preventDefault(); return; }
                if (activeRoomId === 'room-studio' && pasteHwNoteAtPlayhead()) { e.preventDefault(); return; }
            }
            if (k === 'd') {
                if (activeRoomId === 'room-vocals' && duplicateSelectedVocalNote()) { e.preventDefault(); return; }
            }
        }

        if (isTyping) return;

        if (e.code === 'Space') { e.preventDefault(); toggleMainPlayback(); return; }

        // Borrar nota seleccionada con Supr / Backspace
        if (e.key === 'Delete' || e.key === 'Backspace') {
            if (activeRoomId === 'room-vocals' && selectedVocalIdx >= 0) {
                e.preventDefault();
                deleteSelectedVocalNote();
                return;
            }
            if (activeRoomId === 'room-studio' && selectedHwNote) {
                e.preventDefault();
                deleteSelectedHwNote();
                return;
            }
        }

        // Teclas 1-5 y 0 para cambiar traste rapido de nota 3D seleccionada en Estudio
        if (activeRoomId === 'room-studio' && selectedHwNote && !mod) {
            const fretKeyMap = { '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '0': 7 };
            if (fretKeyMap[e.key] !== undefined) {
                e.preventDefault();
                setSelectedHwNoteFret(fretKeyMap[e.key]);
                return;
            }
        }

        if (tapSyncActive && (e.key === 't' || e.key === 'T') && parsedMidi) {
            e.preventDefault();
            pushHistory('Grabar silaba Tap-Sync');
            const tick = parsedMidi.secondsToTick(audioManager.getCurrentTimeSec());
            const res = parsedMidi.resolution || 480;
            const prev = vocalNotes[vocalNotes.length - 1];
            const ph = prev && (tick - prev.tick) > res * 2 ? prev.phraseIdx + 1 : (prev ? prev.phraseIdx : 0);
            vocalNotes.push({
                id: LyricsAligner.makeId(), tick, durationTicks: Math.round(res * 0.55), pitch: 64, syllable: 'la',
                isSlide: false, isWhistle: false, isVibrato: false, isTalkie: false, isLenientTalkie: false,
                hasRangeDivider: false, phraseIdx: ph, isOverdrive: false
            });
            vocalNotes.sort((a, b) => a.tick - b.tick);
            audioManager.previewSinglePitch(64, 0.14);
            rebuildVocalExports();
        }
    });

    const formatTime = (sec) => `${Math.floor(sec / 60)}:${(sec % 60).toFixed(1).padStart(4, '0')}`;

    const renderLoop = () => {
        const curSec = audioManager.getCurrentTimeSec();
        const durSec = Math.max(1, audioManager.durationSec);

        if (scrubber && document.activeElement !== scrubber) scrubber.value = ((curSec / durSec) * 100).toFixed(2);
        const timeDisp = document.getElementById('timeDisplay');
        if (timeDisp) timeDisp.textContent = `${formatTime(curSec)} / ${formatTime(durSec)}`;

        const mDisp = document.getElementById('measureDisplay');
        if (mDisp && parsedMidi) {
            const chartSec = Math.max(0, curSec - (audioManager.offsetMs || 0) / 1000);
            const beatTotal = parsedMidi.secondsToTick(chartSec) / (parsedMidi.resolution || 480);
            mDisp.textContent = `M${Math.floor(beatTotal / 4) + 1}.${Math.floor(beatTotal % 4) + 1}`;
        }

        if (activeRoomId === 'room-studio') {
            // Sincronizar video de fondo en tiempo real con el cabezal y video_start_time
            if (stageVideoEl && stageVideoFile && visualizer.stageMediaEnabled && stageVideoEl.readyState >= 1) {
                const vidStartSec = (parseInt(document.getElementById('metaVideoStartTime')?.value || '0', 10) || 0) / 1000;
                const vidLoop = !!document.getElementById('metaVideoLoop')?.checked;
                const vDur = stageVideoEl.duration || 0;
                let targetV = curSec + vidStartSec;
                if (vidLoop && vDur > 0 && targetV >= 0) targetV = targetV % vDur;

                if (audioManager.isPlaying && targetV >= 0 && (vDur === 0 || targetV < vDur)) {
                    stageVideoEl.playbackRate = audioManager.playbackRate || 1.0;
                    if (stageVideoEl.paused) stageVideoEl.play().catch(() => {});
                    if (Math.abs((stageVideoEl.currentTime || 0) - targetV) > 0.28) {
                        try { stageVideoEl.currentTime = targetV; } catch (_) {}
                    }
                } else {
                    if (!stageVideoEl.paused) stageVideoEl.pause();
                    const clampedV = Math.max(0, vDur > 0 ? Math.min(vDur - 0.05, targetV) : Math.max(0, targetV));
                    const nowTs = performance.now();
                    if (Math.abs((stageVideoEl.currentTime || 0) - clampedV) > 0.08 && (nowTs - lastVideoSeekSyncTs) > 90) {
                        lastVideoSeekSyncTs = nowTs;
                        try { stageVideoEl.currentTime = clampedV; } catch (_) {}
                    }
                }
            } else if (stageVideoEl && !stageVideoEl.paused) {
                stageVideoEl.pause();
            }

            const visSpeed = parseFloat(document.getElementById('highwaySpeedSelect')?.value || '1.8');
            const showTopVocals = document.getElementById('chkShowTopVocals')?.checked ?? true;
            const playable = getPlayableHighwayInstruments();

            let lanesToRender = [];
            if (stageViewMode === 'band') {
                const chosen = selectedMultiInsts.length ? selectedMultiInsts : playable.slice(0, 4);
                lanesToRender = chosen.map(k => ({
                    instKey: k,
                    label: CharterEngine.INSTRUMENTS[k]?.label || k,
                    diff: selectedHighwayDiff,
                    instMeta: CharterEngine.INSTRUMENTS[k],
                    trackData: (generatedCharts[k] && generatedCharts[k][selectedHighwayDiff]) ? generatedCharts[k][selectedHighwayDiff] : null
                }));
            } else {
                const singleKey = document.getElementById('highwayInstSelect')?.value || playable[0];
                if (singleKey) {
                    lanesToRender = [{
                        instKey: singleKey,
                        label: CharterEngine.INSTRUMENTS[singleKey]?.label || singleKey,
                        diff: selectedHighwayDiff,
                        instMeta: CharterEngine.INSTRUMENTS[singleKey],
                        trackData: (generatedCharts[singleKey] && generatedCharts[singleKey][selectedHighwayDiff]) ? generatedCharts[singleKey][selectedHighwayDiff] : null
                    }];
                }
            }

            visualizer.renderMultiHighwayStage(
                lanesToRender, vocalNotes, vocalPhrases, parsedMidi,
                curSec, visSpeed, audioManager.beatTimesSec, audioManager.offsetMs, showTopVocals
            );

            const zoomSec = parseFloat(document.getElementById('waveformZoom')?.value || '8');
            const firstNoteSec = parsedMidi ? parsedMidi.tickToSeconds(parsedMidi.getFirstNoteTick()) : 0;
            visualizer.renderWaveformSync(audioManager.waveformPeaks, durSec, audioManager.beatTimesSec, curSec, audioManager.offsetMs, zoomSec, firstNoteSec);
        } else {
            if (stageVideoEl && !stageVideoEl.paused) stageVideoEl.pause();
            if (activeRoomId === 'room-vocals') {
                const vZoom = parseFloat(document.getElementById('vocalZoom')?.value || '10');
                const scrollNorm = parseFloat(document.getElementById('vocalRibbonScroll')?.value || '0') / 100;
                const chartSec = Math.max(0, curSec - (audioManager.offsetMs || 0) / 1000);

                // 1. Escenario Karaoke YARG en vivo
                visualizer.renderLiveVocalStage(vocalNotes, vocalPhrases, parsedMidi, curSec, audioManager.offsetMs);

                // 2. Piano Roll arrastrable con forma de onda de fondo
                visualizer.renderVocalRibbon(
                    vocalNotes, vocalPhrases, parsedMidi,
                    scrollNorm, durSec, chartSec, audioManager.isPlaying, vZoom,
                    audioManager.waveformPeaks, audioManager.offsetMs
                );
            }
        }

        requestAnimationFrame(renderLoop);
    };
    requestAnimationFrame(renderLoop);

    // ==================== EXPORTACION Y CATALOGO ONLINE ====================
    document.querySelectorAll('.format-card').forEach(card => {
        card.addEventListener('click', () => {
            document.querySelectorAll('.format-card').forEach(c => c.classList.remove('selected'));
            card.classList.add('selected');
            selectedExportFormat = card.dataset.format;
        });
    });

    document.getElementById('btnAutoFillLocal')?.addEventListener('click', () => {
        applyMetadataObject(MetadataResolver.inferFromFileAndMidi(loadedFileName, parsedMidi), true);
        syncSuggestedTiersToMatrix();
        showToast('Metadatos locales actualizados.', 'success');
    });

    document.getElementById('btnSearchCatalog')?.addEventListener('click', async () => {
        const query = document.getElementById('catalogSearchInput')?.value?.trim() ||
            `${document.getElementById('metaArtist')?.value || ''} ${document.getElementById('metaName')?.value || ''}`.trim();
        const statusEl = document.getElementById('catalogSearchStatus');
        const grid = document.getElementById('catalogResultsGrid');
        if (!query) { showToast('Escribe Artista y Titulo para buscar.', 'warning'); return; }
        if (statusEl) statusEl.textContent = 'Buscando en catalogo musical...';
        if (grid) grid.innerHTML = '';

        try {
            const results = await MetadataResolver.searchOnlineCatalog(query);
            if (!results.length) { if (statusEl) statusEl.textContent = 'Sin resultados.'; return; }
            if (statusEl) statusEl.textContent = `${results.length} resultados: haz clic para aplicar datos y portada 600x600.`;
            results.forEach(item => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'catalog-card';
                btn.innerHTML = `<img src="${item.artworkUrl}" alt="cover"><div style="min-width:0;"><div style="font-weight:700; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${item.name}</div><div style="font-size:11px; color:var(--accent); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${item.artist}</div><div class="subtext" style="font-size:10.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${item.album} (${item.year})</div></div>`;
                btn.addEventListener('click', () => {
                    applyMetadataObject({ name: item.name, artist: item.artist, album: item.album, year: item.year || '2026', genre: item.genre || 'Pop', albumTrack: item.albumTrack || 1 }, true);
                    if (item.artworkUrl) drawImageToCover(item.artworkUrl, true, 'Catalogo 600px');
                    grid.innerHTML = '';
                    showToast(`Datos y portada aplicados: ${item.artist} - ${item.name}`, 'success');
                });
                grid.appendChild(btn);
            });
        } catch (err) {
            if (statusEl) statusEl.textContent = 'No se pudo consultar el catalogo online.';
        }
    });

    const collectMetadata = () => ({
        name: document.getElementById('metaName')?.value || 'Song Title',
        artist: document.getElementById('metaArtist')?.value || 'Artist',
        album: document.getElementById('metaAlbum')?.value || 'Album',
        albumTrack: document.getElementById('metaAlbumTrack')?.value || '1',
        year: document.getElementById('metaYear')?.value || '2026',
        genre: document.getElementById('metaGenre')?.value || 'Rock',
        charter: document.getElementById('metaCharter')?.value || 'Chart-Lab',
        previewStart: document.getElementById('metaPreviewStart')?.value || '15000',
        previewEnd: document.getElementById('metaPreviewEnd')?.value || '',
        videoStartTime: document.getElementById('metaVideoStartTime')?.value || '0',
        videoLoop: document.getElementById('metaVideoLoop')?.checked ?? false,
        hasVideo: !!stageVideoFile,
        vocalGender: document.getElementById('metaVocalGender')?.value || 'female',
        delayMs: document.getElementById('audioOffsetMs')?.value || '0',
        icon: getCleanIconSlug(),
        loadingPhrase: document.getElementById('metaLoadingPhrase')?.value || 'Generado con Chart-Lab',
        ...diffTiers,
        proDrums: document.getElementById('metaProDrums')?.checked ?? true,
        fiveLaneDrums: document.getElementById('metaFiveLaneDrums')?.checked ?? false,
        vocalClampSafe: document.getElementById('metaVocalClampSafe')?.checked ?? true,
        sustainCutoff: document.getElementById('metaSustainCutoff')?.checked ?? false,
        ghwtDeReady: document.getElementById('metaGhwtDeReady')?.checked ?? false
    });

    const triggerExportZip = async () => {
        if (!parsedMidi) { showToast('Abre un archivo MIDI, un chart existente o la Demo antes de exportar.', 'warning'); return; }
        const meta = collectMetadata();
        const chartStr = PackageExporter.buildChartString(parsedMidi, generatedCharts, lyricEvents, sections, meta);
        const midiBytes = MidiWriter.buildNotesMid(parsedMidi, generatedCharts, vocalNotes, vocalPhrases, sections, meta);
        const iniStr = PackageExporter.buildSongIniString(meta, audioManager.durationSec * 1000);
        const mediaAssets = {
            videoFile: stageVideoFile,
            backgroundFile,
            backgroundBlob,
            charterIconFile,
            charterIconCanvas,
            hasCustomCharterIcon
        };
        if (stageVideoFile) showToast('Empaquetando carpeta completa con video... espera un momento.', 'info');
        await PackageExporter.exportZipPackage(chartStr, midiBytes, iniStr, albumCanvas, audioManager.stems, meta, selectedExportFormat, mediaAssets);
        markRoomDone('room-export', true);
        showToast('Paquete ZIP descargado listo para la carpeta Songs/.', 'success');
    };

    document.getElementById('btnExportZip')?.addEventListener('click', triggerExportZip);
    document.getElementById('btnTopExport')?.addEventListener('click', triggerExportZip);
    document.getElementById('btnExportChartOnly')?.addEventListener('click', () => {
        const str = PackageExporter.buildChartString(parsedMidi, generatedCharts, lyricEvents, sections, collectMetadata());
        PackageExporter.triggerDownload(new Blob([str], { type: 'text/plain;charset=utf-8' }), 'notes.chart');
    });
    document.getElementById('btnExportMidiOnly')?.addEventListener('click', () => {
        const bytes = MidiWriter.buildNotesMid(parsedMidi, generatedCharts, vocalNotes, vocalPhrases, sections, collectMetadata());
        PackageExporter.triggerDownload(new Blob([bytes], { type: 'audio/midi' }), 'notes.mid');
    });
    document.getElementById('btnExportIniOnly')?.addEventListener('click', () => {
        const str = PackageExporter.buildSongIniString(collectMetadata(), audioManager.durationSec * 1000);
        PackageExporter.triggerDownload(new Blob([str], { type: 'text/plain;charset=utf-8' }), 'song.ini');
    });

    const loadCodeInspector = (mode) => {
        const meta = collectMetadata();
        document.getElementById('chartTextPreview').value = mode === 'ini'
            ? PackageExporter.buildSongIniString(meta, audioManager.durationSec * 1000)
            : PackageExporter.buildChartString(parsedMidi, generatedCharts, lyricEvents, sections, meta);
    };
    document.getElementById('btnViewChartText')?.addEventListener('click', () => { loadCodeInspector('chart'); codeModal?.classList.add('open'); });
    document.getElementById('btnInspectChartTab')?.addEventListener('click', () => loadCodeInspector('chart'));
    document.getElementById('btnInspectIniTab')?.addEventListener('click', () => loadCodeInspector('ini'));
    document.getElementById('btnCopyChartText')?.addEventListener('click', () => {
        navigator.clipboard.writeText(document.getElementById('chartTextPreview')?.value || '');
        showToast('Codigo copiado al portapapeles.', 'success');
    });

    // ==================== ANALIZADOR INTELIGENTE Y AUTO-MEJORAS ====================
    const analyzerModal = document.getElementById('analyzerModalBackdrop');
    let lastAnalysisReport = null;

    document.getElementById('btnCloseAnalyzerModal')?.addEventListener('click', () => analyzerModal?.classList.remove('open'));
    analyzerModal?.addEventListener('click', (e) => { if (e.target === analyzerModal) analyzerModal.classList.remove('open'); });

    const renderAnalyzerEnergyCanvas = (energyMap) => {
        const canvas = document.getElementById('analyzerEnergyCanvas');
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.max(300, Math.round((rect.width || 760) * dpr));
        canvas.height = Math.max(64, Math.round((rect.height || 74) * dpr));

        const ctx = canvas.getContext('2d');
        const W = canvas.width;
        const H = canvas.height;
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#060a14';
        ctx.fillRect(0, 0, W, H);

        if (!energyMap || !energyMap.length) return;

        const roleColors = {
            Intro: '#64748b',
            Outro: '#64748b',
            Verse: '#38bdf8',
            Bridge: '#22d3ee',
            Chorus: '#a78bfa',
            Solo: '#f59e0b'
        };

        const padX = 8 * dpr;
        const padTop = 14 * dpr;
        const padBot = 14 * dpr;
        const usableW = W - padX * 2;
        const usableH = H - padTop - padBot;
        const barW = Math.max(2, (usableW / energyMap.length) - 1.5);

        let lastRole = '';
        ctx.font = `700 ${Math.round(9 * dpr)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        energyMap.forEach((m, idx) => {
            const x = padX + (idx / energyMap.length) * usableW;
            const h = Math.max(4 * dpr, m.energy * usableH);
            const col = roleColors[m.role] || '#38bdf8';

            ctx.fillStyle = col;
            ctx.globalAlpha = 0.85;
            ctx.fillRect(x, H - padBot - h, barW, h);
            ctx.globalAlpha = 1;

            if (m.role !== lastRole) {
                ctx.fillStyle = col;
                ctx.fillText(m.role, x, 2 * dpr);
                lastRole = m.role;
            }
        });

        ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.font = `500 ${Math.round(8.5 * dpr)}px JetBrains Mono, monospace`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${energyMap.length} compases`, W - padX, H - 2 * dpr);
    };

    const buildAnalyzerFixContext = () => ({
        parsedMidi,
        generatedCharts,
        vocalNotes,
        sections,
        audioManager,
        tuning: getTuningParams(),
        lastAnalysis: lastAnalysisReport,
        setGlobalOffsetMs,
        setPreviewStartMs: (ms) => {
            const el = document.getElementById('metaPreviewStart');
            if (el) el.value = String(ms);
        },
        applyPresetByKey: (key) => {
            const preset = CharterEngine.PRESETS[key];
            if (!preset) return;
            document.querySelectorAll('#presetPillBar .chip-btn').forEach(p => p.classList.toggle('active', p.dataset.preset === key));
            applyTuningToUI(preset);
            committedBaseTuning = getTuningParams();
            perInstrumentTunings = {};
            getPlayableHighwayInstruments().forEach(k => { perInstrumentTunings[k] = { ...committedBaseTuning }; });
            if (projectMode === 'midi') rebuildMidiGeneratedCharts();
        }
    });

    const finalizeAfterAnalyzerFixes = (flags) => {
        if (flags.refreshTimeline) {
            refreshAfterTimelineChange();
        } else {
            if (flags.refreshCharts) {
                if (projectMode === 'imported') renderImportedChartTable();
                updateActiveInstrumentSelectors();
                updateDifficultyComparisonUI();
                updateMetricsPanel();
                syncSuggestedTiersToMatrix();
            }
            if (flags.refreshVocals) {
                rebuildVocalExports();
                updateSelectedVocalInspector();
            }
            if (flags.refreshSections) {
                renderSectionsTable();
            }
        }
        updateTopbarSummary();
    };

    const runSongAnalysisAndRender = () => {
        if (!parsedMidi) {
            showToast('Abre un archivo MIDI, un chart o la Demo antes de analizar.', 'warning');
            return;
        }
        const meta = collectMetadata();
        lastAnalysisReport = SongAnalyzer.analyzeSong({
            parsedMidi, generatedCharts, vocalNotes, sections, audioManager, metadata: meta, projectMode
        });

        const r = lastAnalysisReport;
        const scoreEl = document.getElementById('analyzerScoreVal');
        if (scoreEl) {
            scoreEl.textContent = `${r.score}`;
            scoreEl.classList.remove('warn', 'critical');
            if (r.score < 60) scoreEl.classList.add('critical');
            else if (r.score < 85) scoreEl.classList.add('warn');
        }
        const gradeEl = document.getElementById('analyzerGradeLabel');
        if (gradeEl) gradeEl.textContent = `${r.grade} / 100`;
        const styleChip = document.getElementById('analyzerStyleChip');
        if (styleChip) styleChip.textContent = r.summary.style;

        document.getElementById('analyzerKpiStyle').textContent = r.summary.style;
        document.getElementById('analyzerKpiBpm').textContent = `${r.summary.bpm} BPM`;
        document.getElementById('analyzerKpiPreview').textContent = `${formatTime(r.summary.peakChorusSec)} (${Math.round(r.summary.peakChorusSec * 1000)} ms)`;
        document.getElementById('analyzerKpiStructure').textContent = `${r.summary.detectedSectionsCount} secciones / ${r.summary.measureCount} comp.`;

        const fixableIssues = r.findings.filter(f => f.canFix && f.severity !== 'good');
        const allBtn = document.getElementById('btnApplyAllFixes');
        if (allBtn) {
            allBtn.disabled = fixableIssues.length === 0;
            allBtn.textContent = fixableIssues.length > 0
                ? `Aplicar Todas las Mejoras (${fixableIssues.length})`
                : 'Cancion Optimizada';
        }

        const list = document.getElementById('analyzerFindingsList');
        if (list) {
            list.innerHTML = '';
            r.findings.forEach(f => {
                const card = document.createElement('div');
                card.className = `finding-card sev-${f.severity}`;
                const badgeCls = f.severity === 'critical' ? 'badge-amber' : (f.severity === 'warn' ? 'badge-cyan' : 'badge-green');
                const sevText = f.severity === 'critical' ? 'Prioritario' : (f.severity === 'warn' ? 'Mejora' : 'Optimo');
                card.innerHTML = `
                    <div style="min-width:0;">
                        <div class="row-inline" style="gap:6px; margin-bottom:3px;">
                            <span class="badge ${badgeCls}">${f.category}</span>
                            <span class="subtext" style="font-size:10.5px; font-weight:700;">${sevText}</span>
                        </div>
                        <div class="finding-title">${f.title}</div>
                        <div class="finding-detail">${f.detail}</div>
                    </div>
                    ${f.canFix ? `<button type="button" class="btn btn-xs ${f.severity === 'good' ? '' : 'btn-primary'} btn-apply-finding" style="flex-shrink:0;">${f.fixLabel || 'Mejorar'}</button>` : ''}`;

                const fixBtn = card.querySelector('.btn-apply-finding');
                if (fixBtn) {
                    fixBtn.addEventListener('click', () => {
                        pushHistory(`Auto-Mejora: ${f.fixLabel || f.title}`);
                        const res = SongAnalyzer.applyFix(f, buildAnalyzerFixContext());
                        if (res.applied) {
                            finalizeAfterAnalyzerFixes(res);
                            showToast(`${res.message} (Ctrl+Z para deshacer)`, 'success');
                            runSongAnalysisAndRender();
                        }
                    });
                }
                list.appendChild(card);
            });
        }

        requestAnimationFrame(() => renderAnalyzerEnergyCanvas(r.energyMap));
    };

    document.getElementById('btnOpenAnalyzer')?.addEventListener('click', () => {
        if (!parsedMidi) {
            showToast('Abre un archivo MIDI, un chart o la Demo primero para analizarla.', 'warning');
            return;
        }
        analyzerModal?.classList.add('open');
        runSongAnalysisAndRender();
    });

    document.getElementById('btnReAnalyze')?.addEventListener('click', runSongAnalysisAndRender);

    document.getElementById('btnApplyAllFixes')?.addEventListener('click', () => {
        if (!parsedMidi || !lastAnalysisReport) return;
        const fixable = lastAnalysisReport.findings.filter(f => f.canFix && f.severity !== 'good');
        if (!fixable.length) return;
        pushHistory(`Aplicar ${fixable.length} mejoras automaticas`);

        const timelineActions = new Set(['add_lead_in', 'scale_bpm', 'apply_audio_offset']);
        let appliedCount = 0;

        // Fase 1: Aplicar primero ajustes de linea de tiempo (Lead-In, BPM, Offset) y reconstruir rejilla
        const phase1 = fixable.filter(f => timelineActions.has(f.fixAction));
        if (phase1.length > 0) {
            const ctx1 = buildAnalyzerFixContext();
            const f1Flags = {};
            phase1.forEach(f => {
                const res = SongAnalyzer.applyFix(f, ctx1);
                if (res.applied) { appliedCount++; Object.assign(f1Flags, res); }
            });
            finalizeAfterAnalyzerFixes(f1Flags);
            // Re-analizar con las nuevas posiciones de compases antes de aplicar secciones, preview y Star Power
            lastAnalysisReport = SongAnalyzer.analyzeSong({
                parsedMidi, generatedCharts, vocalNotes, sections, audioManager, metadata: collectMetadata(), projectMode
            });
        }

        // Fase 2: Aplicar mejoras estructurales, ergonomicas, de dificultades, Star Power y vocales sobre el mapa actualizado
        const phase2 = lastAnalysisReport.findings.filter(f => f.canFix && f.severity !== 'good' && !timelineActions.has(f.fixAction));
        const f2Flags = {};
        const ctx2 = buildAnalyzerFixContext();
        phase2.forEach(f => {
            const res = SongAnalyzer.applyFix(f, ctx2);
            if (res.applied) { appliedCount++; Object.assign(f2Flags, res); }
        });
        finalizeAfterAnalyzerFixes(f2Flags);
        runSongAnalysisAndRender();
        showToast(`${appliedCount} mejora(s) automaticas aplicadas. Calidad actual: ${lastAnalysisReport.score}/100 (Ctrl+Z para deshacer).`, 'success');
    });
});
