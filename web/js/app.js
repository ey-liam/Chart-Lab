/**
 * Chart-Lab Studio - Controlador Principal Unificado (DAW + Importador Universal + Estudio Vocal)
 * Autor: Ey-Liam
 */
document.addEventListener('DOMContentLoaded', () => {
    const audioManager = new AudioManager();
    const visualizer = new HighwayVisualizer('highwayCanvas', 'waveformSyncCanvas', 'vocalPreviewCanvas');

    // Estado central del estudio
    let projectMode = 'empty'; // 'empty' | 'midi' | 'imported'
    let parsedMidi = null;
    let loadedFileName = '';
    let trackAnalysis = { suggestions: {}, details: {} };
    let trackAssignments = {};
    let generatedCharts = {};
    let vocalNotes = [];
    let vocalPhrases = [];
    let lyricEvents = [];
    let selectedVocalIdx = -1;
    let sections = [{ tick: 0, name: 'Intro' }];
    let activeRoomId = 'room-project';
    let selectedHighwayDiff = 'Expert';
    let selectedExportFormat = 'dual';
    let tapSyncActive = false;
    let tapTempoTimestamps = [];

    // Dificultades en song.ini (matriz visual 0-6 o -1 inactivo)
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

    // ==================== NAVEGACION DE SALAS E INSPECTOR ====================
    const switchRoom = (roomId) => {
        activeRoomId = roomId;
        document.querySelectorAll('.rail-btn[data-room]').forEach(b => b.classList.toggle('active', b.dataset.room === roomId));
        document.querySelectorAll('.room').forEach(r => r.classList.toggle('active', r.id === roomId));
        setTimeout(() => window.dispatchEvent(new Event('resize')), 20);
    };

    document.querySelectorAll('.rail-btn[data-room]').forEach(btn => {
        btn.addEventListener('click', () => switchRoom(btn.dataset.room));
    });

    const markRoomDone = (roomId, isDone) => {
        const btn = document.querySelector(`.rail-btn[data-room="${roomId}"]`);
        if (btn) btn.classList.toggle('done', !!isDone);
    };

    document.querySelectorAll('.inspector-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.inspector-tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.inspector-pane').forEach(p => p.classList.remove('active'));
            tab.classList.add('active');
            document.getElementById(tab.dataset.insp)?.classList.add('active');
        });
    });

    // Modales
    const codeModal = document.getElementById('codeModalBackdrop');
    const infoModal = document.getElementById('infoModalBackdrop');
    document.getElementById('btnOpenInfoModal')?.addEventListener('click', () => infoModal?.classList.add('open'));
    document.getElementById('btnCloseInfoModal')?.addEventListener('click', () => infoModal?.classList.remove('open'));
    document.getElementById('btnCloseCodeModal')?.addEventListener('click', () => codeModal?.classList.remove('open'));
    [codeModal, infoModal].forEach(m => {
        m?.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('open'); });
    });

    // ==================== PORTADA DEL ALBUM ====================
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
            if (isRemote) showToast('No se pudo descargar la portada remota por CORS.', 'warning');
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

    // ==================== MATRIZ VISUAL DE DIFICULTADES (0-6) ====================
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
                const isOn = val >= 0 && i <= val;
                dotsHtml += `<button type="button" class="tier-dot ${isOn ? 'on' : ''}" data-key="${def.key}" data-val="${i}">${i}</button>`;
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
        Object.keys(computed).forEach(k => {
            if (diffTiers[k] !== undefined) diffTiers[k] = computed[k];
        });
        renderTierMatrix();
    };

    // ==================== ACTUALIZADORES DE ENCABEZADO Y ACTIVOS ====================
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
            if (projectMode === 'imported') {
                chip.textContent = 'Chart Importado';
                chip.classList.add('imported');
            } else if (projectMode === 'midi') {
                chip.textContent = 'Desde MIDI';
                chip.classList.remove('imported');
            } else {
                chip.textContent = 'Listo';
                chip.classList.remove('imported');
            }
        }

        const bpmEl = document.getElementById('topbarBpmChip');
        if (bpmEl && parsedMidi && parsedMidi.tempos.length) {
            const mainBpm = Math.round(parsedMidi.tempos[0].bpm * 10) / 10;
            bpmEl.textContent = `${mainBpm} BPM`;
            const newBpm = document.getElementById('newTempoBpm');
            if (newBpm) newBpm.value = mainBpm;
        }

        const stemCount = Object.keys(audioManager.stems).length;
        const audioSt = document.getElementById('assetAudioStatus');
        if (audioSt) audioSt.textContent = `${stemCount} ${stemCount === 1 ? 'archivo' : 'archivos'}`;

        const vocalSt = document.getElementById('assetVocalsStatus');
        if (vocalSt) vocalSt.textContent = `${vocalNotes.length} notas`;
    };

    const applyMetadataObject = (info, overwrite = false) => {
        if (!info) return;
        const setVal = (id, val) => {
            const el = document.getElementById(id);
            if (!el || val === undefined || val === null || val === '') return;
            if (overwrite || !el.value || ['Song Title', 'Artist', 'Album', 'Rock'].includes(el.value)) {
                el.value = val;
            }
        };

        setVal('metaName', info.name);
        setVal('metaArtist', info.artist);
        setVal('metaAlbum', info.album);
        setVal('metaYear', info.year);
        setVal('metaGenre', info.genre);
        setVal('metaCharter', info.charter);
        setVal('metaAlbumTrack', info.albumTrack);
        setVal('metaPreviewStart', info.previewStart);
        setVal('metaIcon', info.icon);
        setVal('metaLoadingPhrase', info.loadingPhrase);
        if (info.vocalGender && document.getElementById('metaVocalGender')) {
            document.getElementById('metaVocalGender').value = info.vocalGender;
        }
        if (info.delayMs !== undefined && !isNaN(parseInt(info.delayMs, 10))) {
            setGlobalOffsetMs(info.delayMs);
        }
        if (info.proDrums !== undefined && document.getElementById('metaProDrums')) {
            document.getElementById('metaProDrums').checked = !!info.proDrums;
        }
        if (info.fiveLaneDrums !== undefined && document.getElementById('metaFiveLaneDrums')) {
            document.getElementById('metaFiveLaneDrums').checked = !!info.fiveLaneDrums;
        }
        if (info.ghwtDeReady !== undefined && document.getElementById('metaGhwtDeReady')) {
            document.getElementById('metaGhwtDeReady').checked = !!info.ghwtDeReady;
        }

        // Aplicar dificultades del song.ini importado si existen
        TIER_DEFS.forEach(d => {
            if (info[d.key] !== undefined && !isNaN(info[d.key])) {
                diffTiers[d.key] = info[d.key];
            }
        });
        renderTierMatrix();

        const searchIn = document.getElementById('catalogSearchInput');
        if (searchIn) {
            const q = [document.getElementById('metaArtist')?.value, document.getElementById('metaName')?.value]
                .filter(v => v && v !== 'Artist' && v !== 'Song Title')
                .join(' ');
            if (q) searchIn.value = q;
        }

        if (info.coverUrl) {
            drawImageToCover(info.coverUrl, false, 'Embebida (MP3)');
        } else {
            drawDefaultCover(document.getElementById('metaName')?.value, document.getElementById('metaArtist')?.value);
        }
        updateTopbarSummary();
    };

    ['metaName', 'metaArtist'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', () => {
            drawDefaultCover(document.getElementById('metaName')?.value, document.getElementById('metaArtist')?.value);
            updateTopbarSummary();
        });
    });

    // ==================== IMPORTACION UNIVERSAL (MIDI, .CHART, NOTES.MID, SONG.INI, .ZIP, CARPETA) ====================
    const universalInput = document.getElementById('universalFileInput');
    const folderInput = document.getElementById('folderFileInput');
    const dropZone = document.getElementById('universalDropZone');

    const triggerFilePick = () => universalInput?.click();
    const triggerFolderPick = () => folderInput?.click();

    document.getElementById('btnTopImportFiles')?.addEventListener('click', triggerFilePick);
    document.getElementById('btnHeroPickFiles')?.addEventListener('click', triggerFilePick);
    document.getElementById('btnTopImportFolder')?.addEventListener('click', triggerFolderPick);
    document.getElementById('btnHeroPickFolder')?.addEventListener('click', triggerFolderPick);

    const handleUniversalFileBatch = async (rawFileList) => {
        if (!rawFileList || !rawFileList.length) return;

        // 1. Expandir cualquier .zip en la seleccion
        let files = [];
        for (const f of Array.from(rawFileList)) {
            if (f.name.toLowerCase().endsWith('.zip')) {
                try {
                    const unpacked = await ChartImporter.extractZipPackage(f);
                    files.push(...unpacked);
                    showToast(`Paquete ZIP descomprimido: ${unpacked.length} archivos encontrados.`, 'info');
                } catch (err) {
                    showToast(`Error leyendo ZIP ${f.name}: ${err.message}`, 'error');
                }
            } else {
                files.push(f);
            }
        }

        // Clasificar archivos por tipo
        const chartFile = files.find(f => f.name.toLowerCase().endsWith('.chart'));
        const midiFile = files.find(f => /\.(mid|midi)$/i.test(f.name));
        const iniFile = files.find(f => f.name.toLowerCase().endsWith('.ini'));
        const imageFile = files.find(f => /\.(png|jpg|jpeg)$/i.test(f.name) && (f.name.toLowerCase().includes('album') || !f.name.toLowerCase().includes('icon')))
            || files.find(f => /\.(png|jpg|jpeg)$/i.test(f.name));
        const audioFiles = files.filter(f => /\.(ogg|mp3|wav|flac|opus|m4a)$/i.test(f.name));

        let importedIniMeta = null;
        if (iniFile) {
            const iniTxt = await iniFile.text();
            importedIniMeta = ChartImporter.parseSongIni(iniTxt);
            document.getElementById('assetIniStatus').textContent = iniFile.name;
        }

        // Caso A: Hay un archivo .chart y/o un notes.mid ya creado (chart existente!)
        let handledMain = false;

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
                // MODO EDICION DE CHART IMPORTADO!
                let chartImport = null;
                let midiImport = null;

                if (chartFile) {
                    const chartTxt = await chartFile.text();
                    chartImport = ChartImporter.parseChartFile(chartTxt);
                }
                if (parsedRawMidi && midiIsAuthored) {
                    midiImport = ChartImporter.parseAuthoredNotesMid(parsedRawMidi);
                }

                // Combinar inteligentemente: si existe notes.mid con PART VOCALS + notes.chart, conservar ambos!
                const base = midiImport && Object.keys(midiImport.generatedCharts).length > 0 ? midiImport : chartImport;
                if (chartImport && midiImport) {
                    // Preservar instrumentos del .chart que falten en .mid y viceversa, priorizando vocales tonales de notes.mid
                    Object.entries(chartImport.generatedCharts).forEach(([k, v]) => {
                        if (!base.generatedCharts[k]) base.generatedCharts[k] = v;
                    });
                    if (midiImport.vocalNotes.length > 0) base.vocalNotes = midiImport.vocalNotes;
                    base.metadata = { ...chartImport.metadata, ...midiImport.metadata };
                }

                projectMode = 'imported';
                hasCustomCover = false;
                parsedMidi = base.parsedMidi;
                loadedFileName = chartFile ? chartFile.name : midiFile.name;
                generatedCharts = base.generatedCharts;
                vocalNotes = base.vocalNotes || [];
                sections = base.sections && base.sections.length ? base.sections : LyricsAligner.autoGenerateSections(parsedMidi);
                selectedVocalIdx = -1;
                visualizer.selectedVocalIndex = -1;

                // Si no habia tracks sintetizables en midiImport, crear pistas audibles de respaldo
                if (!parsedMidi.tracks || parsedMidi.tracks.length === 0) {
                    ChartImporter.hydrateChartTimestampsAndSynthTracks(parsedMidi, generatedCharts);
                }

                document.getElementById('assetMainSource').textContent = chartFile && midiFile
                    ? `${chartFile.name} + ${midiFile.name}`
                    : loadedFileName;

                // Aplicar metadatos en orden de prioridad: inferencia -> chart -> song.ini
                const inferred = MetadataResolver.inferFromFileAndMidi(loadedFileName, parsedMidi);
                applyMetadataObject({ ...inferred, ...base.metadata, ...(importedIniMeta || {}) }, true);

                // Validar sin destruir notas validas
                const audit = ChartValidator.validateAndRepair(generatedCharts, parsedMidi.resolution);
                document.getElementById('auditBadge').textContent = audit.fixesApplied > 0
                    ? `Auditoria: ${audit.fixesApplied} ajustes`
                    : 'Auditoria: 0 errores';

                // Actualizar tiers solo si song.ini no los definio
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
                handledMain = true;

                const instCount = Object.keys(generatedCharts).length;
                showToast(`Chart importado: ${instCount} instrumentos y ${vocalNotes.length} notas vocales cargadas.`, 'success');
            } else if (parsedRawMidi) {
                // MODO MIDI MUSICAL -> AUTO-CHART
                loadRawMusicalMidi(parsedRawMidi, midiFile.name);
                if (importedIniMeta) applyMetadataObject(importedIniMeta, true);
                handledMain = true;
            }
        } else if (importedIniMeta) {
            applyMetadataObject(importedIniMeta, true);
            showToast(`Metadatos cargados desde ${iniFile.name}.`, 'success');
        }

        // Cargar portada si venia en la carpeta o ZIP
        if (imageFile) {
            drawImageToCover(URL.createObjectURL(imageFile), false, imageFile.name);
        }

        // Cargar todos los archivos de audio / stems encontrados
        for (const af of audioFiles) {
            const slot = audioFiles.length === 1 && !af.name.toLowerCase().match(/guitar|bass|drum|vocal|key/)
                ? 'song'
                : ChartImporter.guessAudioStemSlot(af.name);
            await handleStemUpload(slot, af, true);
        }

        if (audioFiles.length > 0) {
            showToast(`${audioFiles.length} pista(s) de audio cargadas en el mezclador.`, 'success');
        }
        updateTopbarSummary();
    };

    const loadRawMusicalMidi = (midiObj, displayName, demoLyricsText = null) => {
        projectMode = 'midi';
        hasCustomCover = false;
        parsedMidi = midiObj;
        loadedFileName = displayName;
        selectedVocalIdx = -1;
        visualizer.selectedVocalIndex = -1;

        document.getElementById('assetMainSource').textContent = displayName;
        document.getElementById('importedChartBanner')?.classList.add('hidden');
        document.getElementById('midiTrackToolbar')?.classList.remove('hidden');
        document.getElementById('midiGenerationSection')?.classList.remove('hidden');

        const inferred = MetadataResolver.inferFromFileAndMidi(displayName, parsedMidi);
        applyMetadataObject(inferred, true);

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
            alignCurrentLyrics();
        } else if (parsedMidi.embeddedLyrics && parsedMidi.embeddedLyrics.length > 0) {
            document.getElementById('lyricsTextInput').value = parsedMidi.embeddedLyrics.map(l => l.text).join(' ');
            rebuildVocalExports();
        }

        audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
        rebuildMidiGeneratedCharts();
        markRoomDone('room-project', true);
        updateTopbarSummary();

        showToast(`MIDI cargado: ${parsedMidi.tracks.length} pistas analizadas y sugeridas automaticamente.`, 'success');
    };

    universalInput?.addEventListener('change', (e) => {
        handleUniversalFileBatch(e.target.files);
        e.target.value = '';
    });
    folderInput?.addEventListener('change', (e) => {
        handleUniversalFileBatch(e.target.files);
        e.target.value = '';
    });

    if (dropZone) {
        dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('hover'); });
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('hover'));
        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('hover');
            handleUniversalFileBatch(e.dataTransfer.files);
        });
    }

    // Demo Loader
    const loadDemoSong = () => {
        const demo = MidiParser.createDemoSong();
        loadRawMusicalMidi(demo, 'Chart-Lab - Neon Horizon (Demo).mid', demo.demoLyrics);
        applyMetadataObject({
            name: 'Neon Horizon',
            artist: 'Chart-Lab Demo',
            album: 'Studio Session',
            genre: 'Synth Pop',
            charter: 'Chart-Lab'
        }, true);
        showToast('Cancion Demo lista: cambia a la sala Estudio o Vocales para verla en vivo.', 'success');
    };
    document.getElementById('btnLoadDemo')?.addEventListener('click', loadDemoSong);
    document.getElementById('btnHeroDemo')?.addEventListener('click', loadDemoSong);

    document.getElementById('btnOpenStudioQuick')?.addEventListener('click', () => switchRoom('room-studio'));
    document.getElementById('btnGoToStudioFromBanner')?.addEventListener('click', () => switchRoom('room-studio'));

    // Auto-Ajustar Todo (Piloto Automatico inteligente para AMBOS modos: MIDI y Chart Importado)
    document.getElementById('btnAutoPilot')?.addEventListener('click', () => {
        if (!parsedMidi) {
            loadDemoSong();
            switchRoom('room-studio');
            return;
        }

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
            showToast(`Auto-Ajuste completado: +${added} dificultades generadas y ${polished} sustains pulidos.`, 'success');
        } else {
            trackAnalysis = CharterEngine.analyzeAndSuggestTracks(parsedMidi);
            trackAssignments = { ...trackAnalysis.suggestions };
            ['chkDiffExpert', 'chkDiffHard', 'chkDiffMedium', 'chkDiffEasy'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.checked = true;
            });
            sections = LyricsAligner.autoGenerateSections(parsedMidi);
            renderSectionsTable();
            renderMidiRoutingTable();
            populateVocalTrackDropdown();
            loadVocalNotesFromSelectedTrack(true);
            audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
            rebuildMidiGeneratedCharts();
            syncSuggestedTiersToMatrix();
            showToast('Auto-Ajuste completado: pistas asignadas, 4 dificultades y vocales listos.', 'success');
        }
        switchRoom('room-studio');
    });

    // ==================== TABLAS DE PISTAS (MODO MIDI vs MODO IMPORTADO) ====================
    const renderMidiRoutingTable = () => {
        document.getElementById('tracksPanelTitle').textContent = 'Pistas MIDI y Sugerencias Automaticas';
        document.getElementById('tracksPanelSub').textContent = 'Detecta programas General MIDI, rango tonal y pitch bends. Asigna varias pistas al mismo instrumento para fusionarlas.';
        document.getElementById('tracksTableHead').innerHTML = `
            <tr>
                <th>Pista / Ch</th>
                <th>Nombre y GM</th>
                <th>Notas / Rango</th>
                <th>Sugerencia</th>
                <th>Escuchar</th>
                <th>Instrumento Destino</th>
            </tr>`;

        const tbody = document.getElementById('trackRoutingBody');
        if (!tbody || !parsedMidi) return;
        tbody.innerHTML = '';

        parsedMidi.tracks.forEach(trk => {
            const tr = document.createElement('tr');
            const rangeStr = `${MidiParser.pitchToNoteName(trk.minPitch)}-${MidiParser.pitchToNoteName(trk.maxPitch)}`;
            const det = trackAnalysis.details[trk.id] || { bestInst: 'none', confidence: 0, reason: '', recommendedInst: 'none' };
            const recInst = det.recommendedInst || det.bestInst || 'none';
            const recLabel = recInst !== 'none' && CharterEngine.INSTRUMENTS[recInst]
                ? CharterEngine.INSTRUMENTS[recInst].label.split(' (')[0]
                : 'Secundaria';

            let optionsHtml = `<option value="none">Ignorar</option>`;
            Object.values(CharterEngine.INSTRUMENTS).forEach(inst => {
                const sel = trackAssignments[trk.id] === inst.id ? 'selected' : '';
                optionsHtml += `<option value="${inst.id}" ${sel}>${inst.label}</option>`;
            });

            const bendTag = (trk.pitchBends && trk.pitchBends.length > 10)
                ? `<span class="badge badge-violet">${trk.pitchBends.length} bends</span>`
                : '';

            const suggestHtml = recInst !== 'none'
                ? `<div style="display:flex; flex-direction:column; gap:3px;">
                       <div class="row-inline">
                           <span class="badge badge-green">${recLabel} ${det.confidence}%</span>
                           <button class="btn btn-xs btn-ghost btn-apply-one-sug" data-trk="${trk.id}" data-inst="${recInst}" style="color:var(--accent);">Aplicar</button>
                       </div>
                       <span class="subtext" style="font-size:10.5px;">${det.reason}</span>
                   </div>`
                : `<span class="subtext">${det.reason || 'Acompanamiento'}</span>`;

            tr.innerHTML = `
                <td class="mono muted">Ch.${trk.channel + 1} #${trk.id + 1}</td>
                <td><div style="font-weight:600;">${trk.name}</div><div class="subtext" style="font-size:11px;">${trk.gmName}</div></td>
                <td><div class="row-inline"><span class="badge badge-cyan">${trk.notes.length}</span>${bendTag}</div><div class="mono subtext" style="font-size:11px; margin-top:2px;">${rangeStr}</div></td>
                <td>${suggestHtml}</td>
                <td><button class="btn btn-xs btn-preview-trk" data-trk="${trk.id}">Escuchar</button></td>
                <td><select class="select select-sm trk-assign-select" data-trk="${trk.id}">${optionsHtml}</select></td>
            `;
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
                    const firstSec = parsedMidi.tracks[trkId].notes[0]
                        ? parsedMidi.tickToSeconds(parsedMidi.tracks[trkId].notes[0].tick)
                        : 0;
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
        document.getElementById('tracksPanelSub').textContent = 'Todas las notas originales se conservan intactas. Puedes generar dificultades faltantes, inspeccionar o eliminar pistas.';
        document.getElementById('tracksTableHead').innerHTML = `
            <tr>
                <th>Instrumento</th>
                <th>Dificultades Presentes</th>
                <th>Notas (Expert)</th>
                <th>NPS / Tier</th>
                <th>Acciones</th>
            </tr>`;

        const tbody = document.getElementById('trackRoutingBody');
        if (!tbody) return;
        tbody.innerHTML = '';

        const keys = Object.keys(generatedCharts);
        if (!keys.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="muted" style="text-align:center; padding:26px;">No se encontraron pistas de instrumentos en el archivo importado.</td></tr>';
            return;
        }

        keys.forEach(instKey => {
            const instDef = CharterEngine.INSTRUMENTS[instKey];
            const diffsObj = generatedCharts[instKey];
            const present = ['Easy', 'Medium', 'Hard', 'Expert'].map(d => {
                const has = diffsObj[d] && diffsObj[d].notes && diffsObj[d].notes.length > 0;
                return `<span class="badge ${has ? 'badge-green' : 'badge-amber'}" style="opacity:${has ? 1 : 0.45};">${d[0]}</span>`;
            }).join(' ');
            const best = diffsObj.Expert || diffsObj.Hard || diffsObj.Medium || diffsObj.Easy;
            const st = CharterEngine.computeTrackStats(best);

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-weight:700;">${instDef ? instDef.label : instKey}</td>
                <td><div class="row-inline">${present}</div></td>
                <td class="mono">${st.totalNotes}</td>
                <td class="mono">${st.avgNps} NPS <span class="badge badge-cyan">Tier ${st.suggestedTier}</span></td>
                <td>
                    <div class="row-inline">
                        <button class="btn btn-xs btn-primary btn-view-imported-inst" data-inst="${instKey}">Ver en Estudio</button>
                        <button class="btn btn-xs btn-danger btn-del-imported-inst" data-inst="${instKey}">Quitar</button>
                    </div>
                </td>
            `;
            tbody.appendChild(tr);
        });

        tbody.querySelectorAll('.btn-view-imported-inst').forEach(btn => {
            btn.addEventListener('click', () => {
                const sel = document.getElementById('highwayInstSelect');
                if (sel) sel.value = btn.dataset.inst;
                switchRoom('room-studio');
            });
        });

        tbody.querySelectorAll('.btn-del-imported-inst').forEach(btn => {
            btn.addEventListener('click', () => {
                delete generatedCharts[btn.dataset.inst];
                renderImportedChartTable();
                updateActiveInstrumentSelectors();
                updateMetricsPanel();
                syncSuggestedTiersToMatrix();
                showToast('Pista eliminada del chart.', 'info');
            });
        });
    };

    // Botones de Ajuste de Charts Importados / Dificultades Faltantes
    const runGenerateLowerDiffs = () => {
        if (!parsedMidi || !Object.keys(generatedCharts).length) {
            showToast('Abre un chart o MIDI primero.', 'warning');
            return;
        }
        const created = CharterEngine.generateMissingLowerDifficulties(parsedMidi, generatedCharts, false);
        ChartValidator.validateAndRepair(generatedCharts, parsedMidi.resolution);
        if (projectMode === 'imported') renderImportedChartTable();
        syncSuggestedTiersToMatrix();
        updateMetricsPanel();
        if (created > 0) {
            showToast(`Se generaron ${created} pistas de dificultad inferior (Hard/Medium/Easy) respetando Expert.`, 'success');
        } else {
            showToast('Todos los instrumentos ya tienen las 4 dificultades completas.', 'info');
        }
    };

    const runPolishImported = () => {
        if (!parsedMidi || !Object.keys(generatedCharts).length) return;
        const count = CharterEngine.polishImportedCharts(parsedMidi, generatedCharts, parseInt(document.getElementById('tuningStarPower')?.value || '16', 10));
        const audit = ChartValidator.validateAndRepair(generatedCharts, parsedMidi.resolution);
        document.getElementById('auditBadge').textContent = `Auditoria: ${audit.fixesApplied} corregidos`;
        updateMetricsPanel();
        showToast(`Chart pulido: ${count} sustains recortados a 70ms y Star Power verificado.`, 'success');
    };

    document.getElementById('btnGenMissingDiffs')?.addEventListener('click', runGenerateLowerDiffs);
    document.getElementById('btnInspGenLower')?.addEventListener('click', runGenerateLowerDiffs);
    document.getElementById('btnPolishImported')?.addEventListener('click', runPolishImported);
    document.getElementById('btnInspPolish')?.addEventListener('click', runPolishImported);

    document.getElementById('btnAutoAssign')?.addEventListener('click', () => {
        if (!parsedMidi || projectMode !== 'midi') return;
        trackAnalysis = CharterEngine.analyzeAndSuggestTracks(parsedMidi);
        trackAssignments = { ...trackAnalysis.suggestions };
        renderMidiRoutingTable();
        audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
        rebuildMidiGeneratedCharts();
        populateVocalTrackDropdown();
        loadVocalNotesFromSelectedTrack(true);
        showToast('Sugerencias automaticas aplicadas.', 'success');
    });

    document.getElementById('btnStopMidiPreview')?.addEventListener('click', () => {
        audioManager.pause();
        document.querySelectorAll('.btn-preview-trk').forEach(b => b.textContent = 'Escuchar');
        updatePlayButtonLabels();
    });

    // ==================== GENERACION DESDE MIDI, PRESETS Y SELECTORES ====================
    document.querySelectorAll('#presetPillBar .chip-btn').forEach(pill => {
        pill.addEventListener('click', () => {
            const preset = CharterEngine.PRESETS[pill.dataset.preset];
            if (!preset) return;
            document.querySelectorAll('#presetPillBar .chip-btn').forEach(p => p.classList.remove('active'));
            pill.classList.add('active');

            const map = {
                tuningFrets: preset.frets,
                tuningMaxChords: preset.maxChords,
                tuningStyle: preset.style,
                tuningHopoThreshold: preset.hopoThreshold,
                tuningMinSustain: preset.minSustain,
                tuningStarPower: preset.starPower,
                tuningDrumPedal: preset.drumPedal,
                tuningOpenNotesMode: preset.openNotesMode,
                tuningDensity: preset.density
            };
            Object.entries(map).forEach(([id, val]) => {
                const el = document.getElementById(id);
                if (el) el.value = val;
            });
            document.getElementById('densityLabel').textContent = `${preset.density}%`;
            if (projectMode === 'midi') rebuildMidiGeneratedCharts();
            showToast(`Perfil aplicado: ${preset.name}`, 'info');
        });
    });

    const getEnabledDifficulties = () => {
        const list = [];
        if (document.getElementById('chkDiffExpert')?.checked) list.push('Expert');
        if (document.getElementById('chkDiffHard')?.checked) list.push('Hard');
        if (document.getElementById('chkDiffMedium')?.checked) list.push('Medium');
        if (document.getElementById('chkDiffEasy')?.checked) list.push('Easy');
        return list.length > 0 ? list : ['Expert'];
    };

    const getTuningParams = () => ({
        frets: document.getElementById('tuningFrets')?.value || '5',
        maxChords: document.getElementById('tuningMaxChords')?.value || '2',
        style: document.getElementById('tuningStyle')?.value || 'balanced',
        hopoThreshold: document.getElementById('tuningHopoThreshold')?.value || '65',
        minSustain: document.getElementById('tuningMinSustain')?.value || '0.5',
        starPower: document.getElementById('tuningStarPower')?.value || '16',
        drumPedal: document.getElementById('tuningDrumPedal')?.value || 'pro_single',
        openNotesMode: document.getElementById('tuningOpenNotesMode')?.value || 'bass_only',
        density: document.getElementById('tuningDensity')?.value || '100'
    });

    const rebuildMidiGeneratedCharts = () => {
        if (!parsedMidi || projectMode !== 'midi') return;
        generatedCharts = CharterEngine.generateAllDifficulties(parsedMidi, trackAssignments, getTuningParams(), getEnabledDifficulties());
        CharterEngine.shiftAndRefreshCharts(parsedMidi, generatedCharts, 0);

        const audit = ChartValidator.validateAndRepair(generatedCharts, parsedMidi.resolution);
        document.getElementById('auditBadge').textContent = audit.fixesApplied > 0
            ? `Auditoria: ${audit.fixesApplied} corregidos`
            : 'Auditoria: 0 errores';

        updateActiveInstrumentSelectors();
        updateMetricsPanel();
        if (document.getElementById('chkAutoSyncTiers')?.checked) {
            syncSuggestedTiersToMatrix();
        }
    };

    document.getElementById('btnReRoll')?.addEventListener('click', () => {
        if (projectMode === 'midi') {
            rebuildMidiGeneratedCharts();
            showToast('Chart recalculado.', 'success');
        }
    });

    ['tuningFrets', 'tuningMaxChords', 'tuningStyle', 'tuningHopoThreshold', 'tuningMinSustain', 'tuningStarPower', 'tuningDrumPedal', 'tuningOpenNotesMode', 'chkDiffExpert', 'chkDiffHard', 'chkDiffMedium', 'chkDiffEasy'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', () => {
            if (projectMode === 'midi') rebuildMidiGeneratedCharts();
        });
    });
    document.getElementById('tuningDensity')?.addEventListener('input', (e) => {
        document.getElementById('densityLabel').textContent = `${e.target.value}%`;
        if (projectMode === 'midi') rebuildMidiGeneratedCharts();
    });

    const updateActiveInstrumentSelectors = () => {
        const activeInsts = Object.keys(generatedCharts);
        ['statsInstSelect', 'highwayInstSelect'].forEach(selId => {
            const sel = document.getElementById(selId);
            if (!sel) return;
            const prevVal = sel.value;
            sel.innerHTML = '';
            activeInsts.forEach(k => {
                const opt = document.createElement('option');
                opt.value = k;
                opt.textContent = CharterEngine.INSTRUMENTS[k]?.label || k;
                sel.appendChild(opt);
            });
            if (activeInsts.includes(prevVal)) sel.value = prevVal;
        });
    };

    const updateMetricsPanel = () => {
        const inst = document.getElementById('statsInstSelect')?.value || Object.keys(generatedCharts)[0];
        const diffsObj = generatedCharts[inst];
        const trackData = diffsObj ? (diffsObj.Expert || diffsObj.Hard || diffsObj.Medium || diffsObj.Easy) : null;
        const stats = CharterEngine.computeTrackStats(trackData);

        document.getElementById('statTotalNotes').textContent = stats.totalNotes;
        document.getElementById('statNpsAvg').textContent = stats.avgNps;
        document.getElementById('statNpsPeak').textContent = `${stats.peakNps} / ${stats.spCount} SP`;
        document.getElementById('statSuggestedDiff').textContent = stats.totalNotes ? `Tier ${stats.suggestedTier}` : '-';
    };

    document.getElementById('statsInstSelect')?.addEventListener('change', updateMetricsPanel);
    document.getElementById('btnApplySuggestedDiff')?.addEventListener('click', () => {
        syncSuggestedTiersToMatrix();
        showToast('Niveles de dificultad (0-6) recalculados.', 'success');
    });

    // Selector segmentado de dificultad en Estudio
    document.querySelectorAll('#diffSegmented button').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#diffSegmented button').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            selectedHighwayDiff = btn.dataset.diff;
        });
    });

    // ==================== INICIO, OFFSET, LEAD-IN, TEMPOS Y STEMS ====================
    const refreshAfterTimelineChange = () => {
        if (!parsedMidi) return;
        parsedMidi.rebuildTempoMap();
        updateTopbarSummary();
        renderTempoMapTable();
        audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
        if (projectMode === 'midi') {
            rebuildMidiGeneratedCharts();
        } else {
            CharterEngine.shiftAndRefreshCharts(parsedMidi, generatedCharts, 0);
        }
        rebuildVocalExports();
        renderSectionsTable();
    };

    const setGlobalOffsetMs = (val) => {
        const clean = Math.round(parseInt(val || '0', 10));
        audioManager.offsetMs = clean;
        const inp = document.getElementById('audioOffsetMs');
        if (inp) inp.value = clean;
    };

    visualizer.onWaveformOffsetDrag = (newOffsetMs) => setGlobalOffsetMs(newOffsetMs);
    visualizer.onWaveformSeek = (targetSec) => audioManager.seek(targetSec);

    document.getElementById('audioOffsetMs')?.addEventListener('input', (e) => {
        audioManager.offsetMs = parseInt(e.target.value || '0', 10);
    });
    const nudgeOffset = (d) => setGlobalOffsetMs((audioManager.offsetMs || 0) + d);
    document.getElementById('btnOffsetM100')?.addEventListener('click', () => nudgeOffset(-100));
    document.getElementById('btnOffsetM25')?.addEventListener('click', () => nudgeOffset(-25));
    document.getElementById('btnOffsetM5')?.addEventListener('click', () => nudgeOffset(-5));
    document.getElementById('btnOffsetP5')?.addEventListener('click', () => nudgeOffset(5));
    document.getElementById('btnOffsetP25')?.addEventListener('click', () => nudgeOffset(25));
    document.getElementById('btnOffsetP100')?.addEventListener('click', () => nudgeOffset(100));
    document.getElementById('btnOffsetZero')?.addEventListener('click', () => setGlobalOffsetMs(0));

    document.getElementById('btnDetectAudioOnset')?.addEventListener('click', () => {
        const onset = audioManager.detectAudioOnsetMs();
        if (onset === null) {
            showToast('Sube primero un audio en Audio / Stems para detectar el silencio inicial.', 'warning');
            return;
        }
        setGlobalOffsetMs(onset);
        showToast(`Offset calibrado al inicio del audio: ${onset} ms.`, 'success');
    });

    document.getElementById('btnSnapOffsetPlayhead')?.addEventListener('click', () => {
        const ms = Math.round(audioManager.getCurrentTimeSec() * 1000);
        setGlobalOffsetMs(ms);
        showToast(`Inicio fijado en ${ms} ms.`, 'success');
    });

    const shiftChartStart = (deltaTicks, label) => {
        if (!parsedMidi) return;
        const actual = parsedMidi.shiftAllTicks(deltaTicks);
        if (actual !== 0) {
            if (projectMode === 'imported') {
                CharterEngine.shiftAndRefreshCharts(parsedMidi, generatedCharts, actual);
            }
            vocalNotes.forEach(vn => { vn.tick = Math.max(0, vn.tick + actual); });
            sections.forEach(s => { if (s.tick > 0 || actual > 0) s.tick = Math.max(0, s.tick + actual); });
            refreshAfterTimelineChange();
            showToast(`Inicio movido (${label}).`, 'info');
        } else {
            showToast('El chart ya comienza en el tick 0.', 'warning');
        }
    };

    document.getElementById('btnShiftMinus1M')?.addEventListener('click', () => parsedMidi && shiftChartStart(-parsedMidi.resolution * 4, '-1 compas'));
    document.getElementById('btnShiftMinus1B')?.addEventListener('click', () => parsedMidi && shiftChartStart(-parsedMidi.resolution, '-1 pulso'));
    document.getElementById('btnShiftPlus1B')?.addEventListener('click', () => parsedMidi && shiftChartStart(parsedMidi.resolution, '+1 pulso'));
    document.getElementById('btnShiftPlus1M')?.addEventListener('click', () => parsedMidi && shiftChartStart(parsedMidi.resolution * 4, '+1 compas'));
    document.getElementById('btnShiftPlus2M')?.addEventListener('click', () => parsedMidi && shiftChartStart(parsedMidi.resolution * 8, '+2 compases'));
    document.getElementById('btnAlignFirstNoteM2')?.addEventListener('click', () => {
        if (!parsedMidi) return;
        const firstTick = parsedMidi.getFirstNoteTick();
        shiftChartStart((parsedMidi.resolution * 4) - firstTick, '1a nota en Compas 2');
    });

    document.getElementById('waveformZoom')?.addEventListener('input', (e) => {
        document.getElementById('waveformZoomLabel').textContent = `${e.target.value}s`;
    });

    const renderTempoMapTable = () => {
        const tbody = document.getElementById('tempoMapBody');
        if (!tbody || !parsedMidi) return;
        tbody.innerHTML = '';
        const res = parsedMidi.resolution || 480;

        parsedMidi.tempos.slice(0, 120).forEach((t, idx) => {
            const tr = document.createElement('tr');
            const mNum = (t.tick / (res * 4) + 1).toFixed(1);
            tr.innerHTML = `
                <td class="mono subtext">M${mNum}</td>
                <td><input type="number" class="input input-sm mono tempo-bpm-input" data-idx="${idx}" value="${t.bpm}" step="0.5" min="25" max="360" style="width:76px;"></td>
                <td style="text-align:right;">
                    ${idx === 0 ? '<span class="subtext">Base</span>' : `<button class="btn btn-xs btn-danger btn-del-tempo" data-idx="${idx}">X</button>`}
                </td>`;
            tbody.appendChild(tr);
        });

        tbody.querySelectorAll('.tempo-bpm-input').forEach(inp => {
            inp.addEventListener('change', () => {
                const idx = parseInt(inp.dataset.idx, 10);
                const val = parseFloat(inp.value);
                if (!isNaN(val) && val >= 25 && val <= 360) {
                    parsedMidi.tempos[idx].bpm = val;
                    refreshAfterTimelineChange();
                }
            });
        });

        tbody.querySelectorAll('.btn-del-tempo').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.dataset.idx, 10);
                if (idx > 0) {
                    parsedMidi.tempos.splice(idx, 1);
                    refreshAfterTimelineChange();
                }
            });
        });
    };

    document.getElementById('btnAddTempoMarker')?.addEventListener('click', () => {
        if (!parsedMidi) return;
        const measure = Math.max(1, parseInt(document.getElementById('newTempoMeasure')?.value || '1', 10));
        const bpm = Math.max(25, Math.min(360, parseFloat(document.getElementById('newTempoBpm')?.value || '120')));
        const [num, den] = (document.getElementById('newTempoTs')?.value || '4/4').split('/').map(Number);
        const tick = (measure - 1) * parsedMidi.resolution * 4;
        parsedMidi.tempos.push({ tick, bpm, usPerQuarter: Math.round(60000000 / bpm) });
        parsedMidi.timeSignatures = parsedMidi.timeSignatures.filter(ts => ts.tick !== tick);
        parsedMidi.timeSignatures.push({ tick, numerator: num || 4, denominator: den || 4 });
        refreshAfterTimelineChange();
        showToast(`Tempo fijado en M${measure}: ${bpm} BPM.`, 'success');
    });

    document.getElementById('btnHalfBpm')?.addEventListener('click', () => { if (parsedMidi) { parsedMidi.scaleAllTempos(0.5); refreshAfterTimelineChange(); showToast('BPM dividido a la mitad.', 'info'); } });
    document.getElementById('btnDoubleBpm')?.addEventListener('click', () => { if (parsedMidi) { parsedMidi.scaleAllTempos(2.0); refreshAfterTimelineChange(); showToast('BPM duplicado.', 'info'); } });
    document.getElementById('btnFlattenTempo')?.addEventListener('click', () => {
        if (!parsedMidi || !parsedMidi.tempos.length) return;
        const avg = Math.round((parsedMidi.tempos.reduce((a, t) => a + t.bpm, 0) / parsedMidi.tempos.length) * 10) / 10;
        parsedMidi.flattenTempo(avg);
        refreshAfterTimelineChange();
        showToast(`Tempos aplanados a ${avg} BPM.`, 'success');
    });

    document.getElementById('btnDetectAudioBpm')?.addEventListener('click', () => {
        const bpm = audioManager.estimateAudioBpm();
        if (!bpm) { showToast('Sube primero el audio para detectar BPM.', 'warning'); return; }
        document.getElementById('newTempoBpm').value = bpm;
        if (parsedMidi) { parsedMidi.flattenTempo(bpm); refreshAfterTimelineChange(); }
        showToast(`BPM detectado del audio: ${bpm} BPM.`, 'success');
    });

    document.getElementById('btnTapTempo')?.addEventListener('click', () => {
        const now = performance.now();
        if (tapTempoTimestamps.length && now - tapTempoTimestamps[tapTempoTimestamps.length - 1] > 2200) tapTempoTimestamps = [];
        tapTempoTimestamps.push(now);
        if (tapTempoTimestamps.length > 8) tapTempoTimestamps.shift();
        const readout = document.getElementById('tapTempoReadout');
        if (tapTempoTimestamps.length >= 2) {
            let sum = 0;
            for (let i = 1; i < tapTempoTimestamps.length; i++) sum += tapTempoTimestamps[i] - tapTempoTimestamps[i - 1];
            const bpm = Math.round((60000 / (sum / (tapTempoTimestamps.length - 1))) * 10) / 10;
            document.getElementById('newTempoBpm').value = bpm;
            if (readout) readout.textContent = `Tap Tempo: ${bpm} BPM (${tapTempoTimestamps.length} pulsos).`;
        } else if (readout) {
            readout.textContent = 'Sigue pulsando al ritmo...';
        }
    });

    // Stems + ID3v2
    const handleStemUpload = async (key, file, silent = false) => {
        const nameLbl = document.getElementById(`stemName_${key}`);
        if (nameLbl) nameLbl.textContent = `Cargando ${file.name}...`;
        try {
            const dur = await audioManager.loadStemFile(key, file);
            if (nameLbl) nameLbl.textContent = `${file.name} (${dur.toFixed(1)}s)`;
            markRoomDone('room-studio', true);
            updateTopbarSummary();

            if (file.name.toLowerCase().endsWith('.mp3')) {
                const id3 = await MetadataResolver.extractId3FromAudioFile(file);
                if (id3) {
                    applyMetadataObject(id3, false);
                    if (!silent) showToast(`Audio cargado + etiquetas ID3v2 leidas desde ${file.name}.`, 'success');
                    return;
                }
            }
            if (!silent) showToast(`Audio cargado en ${key}: ${file.name}`, 'success');
        } catch (err) {
            if (nameLbl) nameLbl.textContent = 'Error de formato';
            if (!silent) showToast(`No se pudo decodificar ${file.name}.`, 'error');
        }
    };

    ['song', 'guitar', 'bass', 'drums', 'vocals', 'keys'].forEach(key => {
        document.getElementById(`stemFile_${key}`)?.addEventListener('change', (e) => {
            if (e.target.files[0]) handleStemUpload(key, e.target.files[0]);
        });
        const mBtn = document.getElementById(`stemMute_${key}`);
        const sBtn = document.getElementById(`stemSolo_${key}`);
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
    });

    // ==================== SALA 3: ESTUDIO VOCAL (SLIDES, WHISTLE, VIBRATO, LRC, TAP-SYNC) ====================
    const populateVocalTrackDropdown = () => {
        const sel = document.getElementById('vocalTrackSelect');
        if (!sel || !parsedMidi) return;
        sel.innerHTML = '';
        if (projectMode === 'imported' && vocalNotes.length > 0) {
            const opt = document.createElement('option');
            opt.value = 'imported_vocals';
            opt.textContent = `Vocales Importadas (${vocalNotes.length} notas)`;
            opt.selected = true;
            sel.appendChild(opt);
        }
        (parsedMidi.tracks || []).forEach(trk => {
            const opt = document.createElement('option');
            opt.value = trk.id;
            opt.textContent = `Pista #${trk.id + 1}: ${trk.name} (${trk.notes.length})`;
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

        vocalNotes = LyricsAligner.extractVocalNotesFromTrack(parsedMidi, trk, {
            detectBends: detectExpressions,
            detectWhistles: detectExpressions,
            vibratoMode: 'preserve_slides'
        });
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
        renderLyricsEventsTable();
        updateTopbarSummary();
        if (vocalNotes.length > 0) markRoomDone('room-vocals', true);
    };

    const renderLyricsEventsTable = () => {
        const tbody = document.getElementById('lyricsEventsBody');
        if (!tbody) return;
        tbody.innerHTML = '';
        if (!lyricEvents.length) {
            tbody.innerHTML = '<tr><td colspan="3" class="muted" style="text-align:center; padding:24px;">Sin eventos vocales.</td></tr>';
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
            return;
        }
        selectedVocalIdx = idx;
        visualizer.selectedVocalIndex = idx;
        updateSelectedVocalInspector();

        if (preview && parsedMidi) {
            const vn = vocalNotes[idx];
            const next = vocalNotes[idx + 1];
            const durSec = Math.max(0.25, parsedMidi.tickToSeconds(vn.tick + vn.durationTicks) - parsedMidi.tickToSeconds(vn.tick));
            audioManager.previewSinglePitch(vn.pitch, durSec, (next && next.isSlide) ? next.pitch : null, vn.isVibrato);
        }
    };

    visualizer.onVocalNoteClick = (idx) => selectVocalNote(idx, true);

    const updateSelectedVocalInspector = () => {
        const bar = document.getElementById('vocalInspectorBar');
        const controls = document.getElementById('vocalEditControls');
        const summary = document.getElementById('selectedVocalSummary');
        const sylIn = document.getElementById('editVocalSyllable');
        const pitchLbl = document.getElementById('editVocalPitchName');

        if (selectedVocalIdx < 0 || selectedVocalIdx >= vocalNotes.length) {
            bar?.classList.remove('has-selection');
            if (controls) { controls.style.opacity = '0.4'; controls.style.pointerEvents = 'none'; }
            if (summary) summary.textContent = 'Haz clic en cualquier tubo del Piano Roll para escucharlo y aplicar slides (+), whistle notes o vibrato.';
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
        LyricsAligner.applyRawTokenToNote(vocalNotes[selectedVocalIdx], e.target.value);
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });

    const shiftPitch = (delta) => {
        if (selectedVocalIdx < 0 || !vocalNotes[selectedVocalIdx]) return;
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
        if (selectedVocalIdx <= 0) { showToast('El slide (+) une con la nota anterior: elige a partir de la nota #2.', 'warning'); return; }
        LyricsAligner.toggleSlide(vocalNotes, selectedVocalIdx, parsedMidi?.resolution || 480, getSlideGapDiv());
        selectVocalNote(selectedVocalIdx - 1, true);
        selectVocalNote(selectedVocalIdx + 1, false);
        rebuildVocalExports();
    });

    document.getElementById('btnSplitSlideUp')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        LyricsAligner.splitNoteWithSlide(vocalNotes, selectedVocalIdx, 2, parsedMidi?.resolution || 480, getSlideGapDiv());
        selectVocalNote(selectedVocalIdx, true);
        rebuildVocalExports();
        showToast('Slide ascendente (+2 st) creado.', 'success');
    });

    document.getElementById('btnSplitSlideDown')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        LyricsAligner.splitNoteWithSlide(vocalNotes, selectedVocalIdx, -2, parsedMidi?.resolution || 480, getSlideGapDiv());
        selectVocalNote(selectedVocalIdx, true);
        rebuildVocalExports();
        showToast('Slide descendente (-2 st) creado.', 'success');
    });

    document.getElementById('btnApplyWhistle')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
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
        LyricsAligner.applyVibratoEffect(vocalNotes, selectedVocalIdx, parsedMidi?.resolution || 480, 2, 1);
        audioManager.previewSinglePitch(vocalNotes[selectedVocalIdx].pitch, 0.65, null, true);
        updateSelectedVocalInspector();
        rebuildVocalExports();
        showToast('Vibrato vocal exacto aplicado.', 'success');
    });

    document.getElementById('btnToggleTalkie')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        const vn = vocalNotes[selectedVocalIdx];
        vn.isTalkie = !vn.isTalkie;
        if (vn.isTalkie) { vn.isLenientTalkie = false; vn.isSlide = false; }
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });

    document.getElementById('btnToggleLenientTalkie')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        const vn = vocalNotes[selectedVocalIdx];
        vn.isLenientTalkie = !vn.isLenientTalkie;
        if (vn.isLenientTalkie) { vn.isTalkie = false; vn.isSlide = false; }
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });

    document.getElementById('btnToggleRangeDiv')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        vocalNotes[selectedVocalIdx].hasRangeDivider = !vocalNotes[selectedVocalIdx].hasRangeDivider;
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });

    document.getElementById('btnToggleVocalOd')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        const ph = vocalNotes[selectedVocalIdx].phraseIdx;
        const nextSt = !vocalNotes[selectedVocalIdx].isOverdrive;
        vocalNotes.forEach(vn => { if (vn.phraseIdx === ph) vn.isOverdrive = nextSt; });
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });

    document.getElementById('btnDeleteVocalNote')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        vocalNotes.splice(selectedVocalIdx, 1);
        selectVocalNote(-1, false);
        rebuildVocalExports();
    });

    document.getElementById('btnAddVocalNote')?.addEventListener('click', () => {
        if (!parsedMidi) { showToast('Abre un proyecto o la Demo primero.', 'warning'); return; }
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
            showToast('Frases, divisores % y Overdrive recalculados sobre vocales importadas.', 'success');
            return;
        }
        loadVocalNotesFromSelectedTrack(true);
        if (document.getElementById('lyricsTextInput')?.value.trim()) alignCurrentLyrics();
        showToast('Slides, Whistle Notes y Vibratos detectados automaticamente del MIDI.', 'success');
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
            const startTick = selectedVocalIdx >= 0 && vocalNotes[selectedVocalIdx] ? vocalNotes[selectedVocalIdx].tick : (vocalNotes[0]?.tick || 0);
            audioManager.seek(Math.max(0, parsedMidi.tickToSeconds(startTick) - 0.15));
            audioManager.play(trkId);
        }
        updatePlayButtonLabels();
    });

    const tapBtn = document.getElementById('btnTapSyncMode');
    tapBtn?.addEventListener('click', () => {
        tapSyncActive = !tapSyncActive;
        tapBtn.textContent = `Tap-Sync (T): ${tapSyncActive ? 'ACTIVO' : 'OFF'}`;
        tapBtn.classList.toggle('is-active', tapSyncActive);
        if (tapSyncActive) showToast('Tap-Sync activo: reproduce y pulsa la tecla T en cada silaba.', 'info');
    });

    const updateSyllableCounter = () => {
        const raw = document.getElementById('lyricsTextInput')?.value || '';
        const mode = document.getElementById('lyricsModeSelect')?.value || 'syllables';
        const total = LyricsAligner.tokenizeTextToLines(raw, mode).reduce((a, l) => a + l.length, 0);
        const mainNotes = vocalNotes.filter(n => !n.isSlide).length;
        const el = document.getElementById('syllableMatchBadge');
        if (el) el.textContent = `${total} sil. / ${mainNotes} notas`;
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
        if (!parsedMidi || !parsedMidi.embeddedLyrics.length) { showToast('No hay letras incrustadas en este archivo.', 'warning'); return; }
        document.getElementById('lyricsTextInput').value = parsedMidi.embeddedLyrics.map(e => e.text).join(' ');
        updateSyllableCounter();
        showToast(`${parsedMidi.embeddedLyrics.length} eventos de letra extraidos.`, 'success');
    });

    const alignCurrentLyrics = () => {
        if (!parsedMidi) return;
        const raw = document.getElementById('lyricsTextInput')?.value || '';
        const mode = document.getElementById('lyricsModeSelect')?.value || 'syllables';
        const respectSlides = document.getElementById('chkRespectSlides')?.checked ?? true;
        if (!vocalNotes.length) loadVocalNotesFromSelectedTrack(true);
        if (!vocalNotes.length) { showToast('No hay notas vocales. Usa LRC o Tap-Sync.', 'warning'); return; }
        LyricsAligner.alignLyricsToVocalNotes(vocalNotes, raw, mode, parsedMidi, respectSlides);
        rebuildVocalExports();
        updateSelectedVocalInspector();
        showToast('Letras sincronizadas con el Piano Roll vocal.', 'success');
    };
    document.getElementById('btnAlignLyrics')?.addEventListener('click', alignCurrentLyrics);

    document.getElementById('btnApplyLrc')?.addEventListener('click', () => {
        const raw = document.getElementById('lyricsTextInput')?.value || '';
        const res = LyricsAligner.parseLrcAndAlign(raw, parsedMidi, vocalNotes, document.getElementById('lyricsModeSelect')?.value || 'syllables');
        if (!res) { showToast('No se encontraron marcas LRC [mm:ss.xx] en el texto.', 'warning'); return; }
        vocalNotes = res.vocalNotes;
        rebuildVocalExports();
        updateSelectedVocalInspector();
        showToast(`LRC aplicado: ${res.lineCount} frases sincronizadas por tiempo.`, 'success');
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

    document.getElementById('btnAutoSections')?.addEventListener('click', () => {
        sections = LyricsAligner.autoGenerateSections(parsedMidi);
        renderSectionsTable();
        showToast(`${sections.length} secciones generadas.`, 'success');
    });

    document.getElementById('btnAddSection')?.addEventListener('click', () => {
        const m = Math.max(1, parseInt(document.getElementById('newSectionMeasure')?.value || '1', 10));
        const name = (document.getElementById('newSectionName')?.value || '').trim();
        if (!name) return;
        sections.push({ tick: (m - 1) * (parsedMidi ? parsedMidi.resolution : 480) * 4, name });
        document.getElementById('newSectionName').value = '';
        renderSectionsTable();
    });

    // ==================== TRANSPORTE GLOBAL Y RENDER LOOP 60 FPS ====================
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
    scrubber?.addEventListener('input', () => {
        audioManager.seek((parseFloat(scrubber.value) / 100) * audioManager.durationSec);
    });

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
        if (e.key === 'Escape') {
            codeModal?.classList.remove('open');
            infoModal?.classList.remove('open');
            return;
        }
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
        if (e.code === 'Space') { e.preventDefault(); toggleMainPlayback(); return; }
        if (tapSyncActive && (e.key === 't' || e.key === 'T') && parsedMidi) {
            e.preventDefault();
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

    const formatTime = (sec) => {
        const m = Math.floor(sec / 60);
        const s = (sec % 60).toFixed(1).padStart(4, '0');
        return `${m}:${s}`;
    };

    const renderLoop = () => {
        const curSec = audioManager.getCurrentTimeSec();
        const durSec = Math.max(1, audioManager.durationSec);

        if (scrubber && document.activeElement !== scrubber) {
            scrubber.value = ((curSec / durSec) * 100).toFixed(2);
        }
        const timeDisp = document.getElementById('timeDisplay');
        if (timeDisp) timeDisp.textContent = `${formatTime(curSec)} / ${formatTime(durSec)}`;

        const mDisp = document.getElementById('measureDisplay');
        if (mDisp && parsedMidi) {
            const chartSec = Math.max(0, curSec - (audioManager.offsetMs || 0) / 1000);
            const beatTotal = parsedMidi.secondsToTick(chartSec) / (parsedMidi.resolution || 480);
            mDisp.textContent = `M${Math.floor(beatTotal / 4) + 1}.${Math.floor(beatTotal % 4) + 1}`;
        }

        if (activeRoomId === 'room-studio') {
            const visInst = document.getElementById('highwayInstSelect')?.value || Object.keys(generatedCharts)[0] || 'guitar';
            const visSpeed = parseFloat(document.getElementById('highwaySpeedSelect')?.value || '1.8');
            const instMeta = CharterEngine.INSTRUMENTS[visInst] || CharterEngine.INSTRUMENTS.guitar;
            const trackData = (generatedCharts[visInst] && generatedCharts[visInst][selectedHighwayDiff]) ? generatedCharts[visInst][selectedHighwayDiff] : null;
            visualizer.renderHighway(trackData, lyricEvents, curSec, visSpeed, instMeta, audioManager.beatTimesSec, audioManager.offsetMs);

            const zoomSec = parseFloat(document.getElementById('waveformZoom')?.value || '8');
            const firstNoteSec = parsedMidi ? parsedMidi.tickToSeconds(parsedMidi.getFirstNoteTick()) : 0;
            visualizer.renderWaveformSync(audioManager.waveformPeaks, durSec, audioManager.beatTimesSec, curSec, audioManager.offsetMs, zoomSec, firstNoteSec);
        } else if (activeRoomId === 'room-vocals') {
            const vZoom = parseFloat(document.getElementById('vocalZoom')?.value || '10');
            const scrollNorm = parseFloat(document.getElementById('vocalRibbonScroll')?.value || '0') / 100;
            const chartSec = Math.max(0, curSec - (audioManager.offsetMs || 0) / 1000);
            visualizer.renderVocalRibbon(vocalNotes, vocalPhrases, parsedMidi, scrollNorm, durSec, chartSec, audioManager.isPlaying, vZoom);
        }

        requestAnimationFrame(renderLoop);
    };
    requestAnimationFrame(renderLoop);

    // ==================== SALA 4: BUSQUEDA ONLINE Y EXPORTACION ====================
    document.querySelectorAll('.format-card').forEach(card => {
        card.addEventListener('click', () => {
            document.querySelectorAll('.format-card').forEach(c => c.classList.remove('selected'));
            card.classList.add('selected');
            selectedExportFormat = card.dataset.format;
        });
    });

    document.getElementById('btnAutoFillLocal')?.addEventListener('click', () => {
        const info = MetadataResolver.inferFromFileAndMidi(loadedFileName, parsedMidi);
        applyMetadataObject(info, true);
        syncSuggestedTiersToMatrix();
        showToast('Metadatos inferidos del archivo y dificultades actualizadas.', 'success');
    });

    document.getElementById('btnSearchCatalog')?.addEventListener('click', async () => {
        const query = document.getElementById('catalogSearchInput')?.value?.trim() ||
            `${document.getElementById('metaArtist')?.value || ''} ${document.getElementById('metaName')?.value || ''}`.trim();
        const statusEl = document.getElementById('catalogSearchStatus');
        const grid = document.getElementById('catalogResultsGrid');
        if (!query) { showToast('Escribe Artista y Cancion para buscar.', 'warning'); return; }
        if (statusEl) statusEl.textContent = 'Buscando en catalogo musical...';
        if (grid) grid.innerHTML = '';

        try {
            const results = await MetadataResolver.searchOnlineCatalog(query);
            if (!results.length) { if (statusEl) statusEl.textContent = 'Sin coincidencias.'; return; }
            if (statusEl) statusEl.textContent = `${results.length} resultados: haz clic para aplicar datos y portada 600x600.`;

            results.forEach(item => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'catalog-card';
                btn.innerHTML = `
                    <img src="${item.artworkUrl}" alt="cover">
                    <div style="min-width:0;">
                        <div style="font-weight:700; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${item.name}</div>
                        <div style="font-size:11px; color:var(--accent); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${item.artist}</div>
                        <div class="subtext" style="font-size:10.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${item.album} (${item.year})</div>
                    </div>`;
                btn.addEventListener('click', () => {
                    applyMetadataObject({
                        name: item.name, artist: item.artist, album: item.album,
                        year: item.year || '2026', genre: item.genre || 'Pop', albumTrack: item.albumTrack || 1
                    }, true);
                    if (item.artworkUrl) drawImageToCover(item.artworkUrl, true, 'Catalogo 600px');
                    grid.innerHTML = '';
                    showToast(`Datos y portada aplicados: ${item.artist} - ${item.name}`, 'success');
                });
                grid.appendChild(btn);
            });
        } catch (err) {
            if (statusEl) statusEl.textContent = 'Sin conexion al catalogo online.';
            showToast('No se pudo conectar al catalogo online.', 'warning');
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
        vocalGender: document.getElementById('metaVocalGender')?.value || 'female',
        delayMs: document.getElementById('audioOffsetMs')?.value || '0',
        icon: document.getElementById('metaIcon')?.value || 'chartlab',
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
        await PackageExporter.exportZipPackage(chartStr, midiBytes, iniStr, albumCanvas, audioManager.stems, meta, selectedExportFormat);
        markRoomDone('room-export', true);
        showToast('Paquete ZIP descargado listo para la carpeta Songs/.', 'success');
    };

    document.getElementById('btnExportZip')?.addEventListener('click', triggerExportZip);
    document.getElementById('btnTopExport')?.addEventListener('click', triggerExportZip);

    document.getElementById('btnExportChartOnly')?.addEventListener('click', () => {
        const meta = collectMetadata();
        const str = PackageExporter.buildChartString(parsedMidi, generatedCharts, lyricEvents, sections, meta);
        PackageExporter.triggerDownload(new Blob([str], { type: 'text/plain;charset=utf-8' }), 'notes.chart');
    });
    document.getElementById('btnExportMidiOnly')?.addEventListener('click', () => {
        const meta = collectMetadata();
        const bytes = MidiWriter.buildNotesMid(parsedMidi, generatedCharts, vocalNotes, vocalPhrases, sections, meta);
        PackageExporter.triggerDownload(new Blob([bytes], { type: 'audio/midi' }), 'notes.mid');
    });
    document.getElementById('btnExportIniOnly')?.addEventListener('click', () => {
        const meta = collectMetadata();
        const str = PackageExporter.buildSongIniString(meta, audioManager.durationSec * 1000);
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
});
