/**
 * Chart-Lab - Controlador Principal del Estudio Interactivo
 * Autor: Ey-Liam
 */
document.addEventListener('DOMContentLoaded', () => {
    const audioManager = new AudioManager();
    const visualizer = new HighwayVisualizer('highwayCanvas', 'waveformSyncCanvas', 'vocalPreviewCanvas');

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
    let tapSyncActive = false;
    let tapTempoTimestamps = [];
    let activeTabId = 'tab-tracks';

    // ==================== NOTIFICACIONES TOAST ====================
    const showToast = (msg, type = 'info') => {
        const stack = document.getElementById('toastStack');
        if (!stack) return;
        const el = document.createElement('div');
        el.className = `studio-toast ${type}`;
        el.textContent = msg;
        stack.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '0';
            el.style.transition = 'opacity 0.25s ease';
            setTimeout(() => el.remove(), 260);
        }, 3200);
    };

    // ==================== NAVEGACION DE PESTANAS ====================
    const switchTab = (tabId) => {
        activeTabId = tabId;
        document.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
        document.querySelectorAll('main > .tab-pane').forEach(p => p.classList.toggle('active', p.id === tabId));
        window.dispatchEvent(new Event('resize'));
    };

    document.querySelectorAll('.nav-tab').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    const markStepDone = (tabId, isDone) => {
        const btn = document.querySelector(`.nav-tab[data-tab="${tabId}"]`);
        if (btn) btn.classList.toggle('done', !!isDone);
    };

    // ==================== PORTADA DEL ALBUM ====================
    const albumCanvas = document.getElementById('albumArtCanvas');
    const drawDefaultCover = (title, artist) => {
        if (!albumCanvas) return;
        const w = albumCanvas.width;
        const h = albumCanvas.height;
        const ctx = albumCanvas.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#091124');
        grad.addColorStop(0.55, '#0f294a');
        grad.addColorStop(1, '#0284c7');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(10, 10, w - 20, h - 20);

        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CHART-LAB', w / 2, 42);

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 17px system-ui, sans-serif';
        ctx.fillText((title || 'Song Title').slice(0, 20), w / 2, h * 0.50);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '500 13px system-ui, sans-serif';
        ctx.fillText((artist || 'Artist').slice(0, 24), w / 2, h * 0.62);
    };

    const drawImageToCover = (srcUrl, isRemote = false) => {
        if (!albumCanvas || !srcUrl) return;
        const img = new Image();
        if (isRemote) img.crossOrigin = 'anonymous';
        img.onload = () => {
            const ctx = albumCanvas.getContext('2d');
            ctx.clearRect(0, 0, albumCanvas.width, albumCanvas.height);
            ctx.drawImage(img, 0, 0, albumCanvas.width, albumCanvas.height);
        };
        img.onerror = () => {
            if (isRemote) showToast('No se pudo descargar la portada por politica CORS del servidor remoto.', 'warning');
        };
        img.src = srcUrl;
    };

    drawDefaultCover('Song Title', 'Artist');

    document.getElementById('albumArtInput')?.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        drawImageToCover(URL.createObjectURL(file), false);
        showToast('Portada personalizada cargada.', 'success');
    });

    // ==================== CARGA INTELIGENTE DE ARCHIVOS (MIDI + AUDIO + PORTADA) ====================
    const midiDropZone = document.getElementById('midiDropZone');
    const midiInput = document.getElementById('midiFileInput');

    const applyInferredMetadata = (info, overwriteAll = false) => {
        if (!info) return;
        const setField = (id, val) => {
            const el = document.getElementById(id);
            if (!el || !val) return;
            if (overwriteAll || !el.value || ['Song Title', 'Artist', 'Album', 'Rock'].includes(el.value)) {
                el.value = val;
            }
        };
        setField('metaName', info.name);
        setField('metaArtist', info.artist);
        setField('metaAlbum', info.album);
        setField('metaYear', info.year);
        setField('metaGenre', info.genre);
        if (info.albumTrack && document.getElementById('metaAlbumTrack')) {
            document.getElementById('metaAlbumTrack').value = info.albumTrack;
        }
        if (info.vocalGender && document.getElementById('metaVocalGender')) {
            document.getElementById('metaVocalGender').value = info.vocalGender;
        }
        const searchBox = document.getElementById('catalogSearchInput');
        if (searchBox) {
            const q = [document.getElementById('metaArtist')?.value, document.getElementById('metaName')?.value]
                .filter(v => v && v !== 'Artist' && v !== 'Song Title')
                .join(' ');
            if (q) searchBox.value = q;
        }
        if (info.coverUrl) {
            drawImageToCover(info.coverUrl, false);
        } else {
            drawDefaultCover(document.getElementById('metaName')?.value, document.getElementById('metaArtist')?.value);
        }
    };

    const loadParsedMidiIntoStudio = (midiObj, displayName, demoLyricsText = null) => {
        parsedMidi = midiObj;
        loadedFileName = displayName;
        selectedVocalIdx = -1;
        visualizer.selectedVocalIndex = -1;

        document.getElementById('midiFileName').textContent = `MIDI: ${displayName}`;
        updateTempoSummaryBadge();

        const inferred = MetadataResolver.inferFromFileAndMidi(displayName, parsedMidi);
        applyInferredMetadata(inferred, true);

        trackAnalysis = CharterEngine.analyzeAndSuggestTracks(parsedMidi);
        trackAssignments = { ...trackAnalysis.suggestions };

        sections = LyricsAligner.autoGenerateSections(parsedMidi);
        renderSectionsTable();
        renderTrackRoutingTable();
        populateVocalTrackDropdown();
        renderTempoMapTable();

        // Extraer notas vocales con autodeteccion de slides / whistles / vibrato
        loadVocalNotesFromSelectedTrack(true);
        if (demoLyricsText) {
            document.getElementById('lyricsTextInput').value = demoLyricsText;
            alignCurrentLyrics();
        } else if (parsedMidi.embeddedLyrics && parsedMidi.embeddedLyrics.length > 0) {
            document.getElementById('lyricsTextInput').value = parsedMidi.embeddedLyrics.map(l => l.text).join(' ');
            rebuildVocalExports();
        }

        audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
        rebuildAllCharts();
        markStepDone('tab-tracks', true);

        showToast(`MIDI cargado: ${parsedMidi.tracks.length} pistas analizadas y asignadas automaticamente.`, 'success');
    };

    const handleUploadedFiles = async (fileList) => {
        if (!fileList || !fileList.length) return;
        for (const file of Array.from(fileList)) {
            const low = file.name.toLowerCase();
            if (low.endsWith('.mid') || low.endsWith('.midi')) {
                try {
                    const buf = await file.arrayBuffer();
                    const parsed = MidiParser.parseArrayBuffer(buf);
                    loadParsedMidiIntoStudio(parsed, file.name);
                } catch (err) {
                    showToast(`Error al leer MIDI: ${err.message}`, 'error');
                }
            } else if (file.type.startsWith('image/') || low.endsWith('.png') || low.endsWith('.jpg') || low.endsWith('.jpeg')) {
                drawImageToCover(URL.createObjectURL(file), false);
                showToast(`Portada cargada: ${file.name}`, 'success');
            } else if (file.type.startsWith('audio/') || /\.(mp3|ogg|wav|flac|m4a)$/.test(low)) {
                await handleStemUpload('song', file);
            }
        }
    };

    midiInput?.addEventListener('change', (e) => handleUploadedFiles(e.target.files));
    if (midiDropZone) {
        midiDropZone.addEventListener('dragover', (e) => { e.preventDefault(); midiDropZone.classList.add('hover'); });
        midiDropZone.addEventListener('dragleave', () => midiDropZone.classList.remove('hover'));
        midiDropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            midiDropZone.classList.remove('hover');
            handleUploadedFiles(e.dataTransfer.files);
        });
    }

    // Boton Cargar Demo Procedural
    document.getElementById('btnLoadDemo')?.addEventListener('click', () => {
        const demo = MidiParser.createDemoSong();
        loadParsedMidiIntoStudio(demo, 'Chart-Lab - Neon Horizon (Demo).mid', demo.demoLyrics);
        document.getElementById('metaArtist').value = 'Chart-Lab Demo';
        document.getElementById('metaName').value = 'Neon Horizon';
        document.getElementById('metaAlbum').value = 'Studio Session';
        document.getElementById('metaGenre').value = 'Synth Pop';
        drawDefaultCover('Neon Horizon', 'Chart-Lab Demo');
        showToast('Cancion Demo cargada con Guitarra, Bajo, Bateria Pro, Teclados y Voz con Whistle Note.', 'success');
    });

    // Boton Piloto Automatico Global (1 clic)
    document.getElementById('btnAutoPilot')?.addEventListener('click', () => {
        if (!parsedMidi) {
            const demo = MidiParser.createDemoSong();
            loadParsedMidiIntoStudio(demo, 'Chart-Lab - Neon Horizon (Demo).mid', demo.demoLyrics);
            showToast('No habia MIDI cargado: se cargo la Demo y se ejecuto Piloto Automatico.', 'info');
            return;
        }
        // 1. Re-analizar y aplicar mejores asignaciones
        trackAnalysis = CharterEngine.analyzeAndSuggestTracks(parsedMidi);
        trackAssignments = { ...trackAnalysis.suggestions };
        renderTrackRoutingTable();

        // 2. Activar las 4 dificultades
        ['chkDiffExpert', 'chkDiffHard', 'chkDiffMedium', 'chkDiffEasy'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.checked = true;
        });

        // 3. Auto-detectar silencio inicial si hay audio cargado
        if (audioManager.getPrimaryAudioBuffer()) {
            const onsetMs = audioManager.detectAudioOnsetMs();
            if (onsetMs !== null) setGlobalOffsetMs(onsetMs);
        }

        // 4. Auto-detectar secciones y expresiones vocales (slides, whistles, vibrato)
        sections = LyricsAligner.autoGenerateSections(parsedMidi);
        renderSectionsTable();
        populateVocalTrackDropdown();
        loadVocalNotesFromSelectedTrack(true);
        if (document.getElementById('lyricsTextInput')?.value.trim()) {
            alignCurrentLyrics();
        }

        // 5. Reconstruir charts, validar y sincronizar dificultades a song.ini
        audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
        rebuildAllCharts();
        syncSuggestedTiersToForm();

        markStepDone('tab-tracks', true);
        markStepDone('tab-audio', true);
        markStepDone('tab-lyrics', vocalNotes.length > 0);
        showToast('Piloto Automatico completado: pistas asignadas, 4 dificultades creadas, vocales analizadas y song.ini actualizado.', 'success');
    });

    // ==================== PASO 1: TABLA DE PISTAS, SUGERENCIAS Y PRESETS ====================
    const renderTrackRoutingTable = () => {
        const tbody = document.getElementById('trackRoutingBody');
        if (!tbody || !parsedMidi) return;
        tbody.innerHTML = '';

        parsedMidi.tracks.forEach(trk => {
            const tr = document.createElement('tr');
            const rangeStr = `${MidiParser.pitchToNoteName(trk.minPitch)} - ${MidiParser.pitchToNoteName(trk.maxPitch)}`;
            const det = trackAnalysis.details[trk.id] || { bestInst: 'none', confidence: 0, reason: '', recommendedInst: 'none' };
            const recInst = det.recommendedInst || det.bestInst || 'none';
            const recLabel = recInst !== 'none' && CharterEngine.INSTRUMENTS[recInst]
                ? CharterEngine.INSTRUMENTS[recInst].label.split(' (')[0]
                : 'Secundaria';

            let optionsHtml = `<option value="none">Ignorar / No asignar</option>`;
            Object.values(CharterEngine.INSTRUMENTS).forEach(inst => {
                const sel = trackAssignments[trk.id] === inst.id ? 'selected' : '';
                optionsHtml += `<option value="${inst.id}" ${sel}>${inst.label}</option>`;
            });

            const bendTag = (trk.pitchBends && trk.pitchBends.length > 10)
                ? `<span class="badge badge-violet ms-1" title="Pitch bends detectados para slides/vibrato">${trk.pitchBends.length} bends</span>`
                : '';

            const suggestHtml = recInst !== 'none'
                ? `<div class="d-flex flex-column gap-1">
                       <div>
                           <span class="badge badge-success">${recLabel} (${det.confidence}%)</span>
                           <button class="btn btn-link btn-sm p-0 ms-1 text-info text-decoration-none btn-apply-one-sug" data-trk="${trk.id}" data-inst="${recInst}">Aplicar</button>
                       </div>
                       <small class="text-muted" style="font-size:0.73rem;">${det.reason}</small>
                   </div>`
                : `<small class="text-muted">${det.reason || 'Acompanamiento'}</small>`;

            tr.innerHTML = `
                <td class="font-monospace small">Ch.${trk.channel + 1} <span class="text-muted">#${trk.id + 1}</span></td>
                <td>
                    <div class="fw-semibold">${trk.name}</div>
                    <small class="text-muted" style="font-size:0.74rem;">${trk.gmName}</small>
                </td>
                <td>
                    <span class="badge badge-notes">${trk.notes.length}</span>
                    ${bendTag}
                    <div class="font-monospace small text-muted mt-1">${rangeStr}</div>
                </td>
                <td>${suggestHtml}</td>
                <td>
                    <button class="btn btn-sm btn-outline-info btn-preview-trk" data-trk="${trk.id}">Escuchar</button>
                </td>
                <td>
                    <select class="form-select form-select-sm trk-assign-select" data-trk="${trk.id}">
                        ${optionsHtml}
                    </select>
                </td>
            `;
            tbody.appendChild(tr);
        });

        tbody.querySelectorAll('.btn-apply-one-sug').forEach(btn => {
            btn.addEventListener('click', () => {
                const trkId = parseInt(btn.dataset.trk, 10);
                trackAssignments[trkId] = btn.dataset.inst;
                renderTrackRoutingTable();
                audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
                rebuildAllCharts();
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
                    const firstNoteSec = parsedMidi.tracks[trkId].notes[0]
                        ? parsedMidi.tickToSeconds(parsedMidi.tracks[trkId].notes[0].tick)
                        : 0;
                    audioManager.seek(Math.max(0, firstNoteSec - 0.15));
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
                rebuildAllCharts();
                populateVocalTrackDropdown();
                if (sel.value === 'vocals') {
                    loadVocalNotesFromSelectedTrack(true);
                }
            });
        });
    };

    document.getElementById('btnAutoAssign')?.addEventListener('click', () => {
        if (!parsedMidi) return;
        trackAnalysis = CharterEngine.analyzeAndSuggestTracks(parsedMidi);
        trackAssignments = { ...trackAnalysis.suggestions };
        renderTrackRoutingTable();
        audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
        rebuildAllCharts();
        populateVocalTrackDropdown();
        loadVocalNotesFromSelectedTrack(true);
        showToast('Sugerencias automaticas aplicadas a todas las pistas.', 'success');
    });

    document.getElementById('btnStopMidiPreview')?.addEventListener('click', () => {
        audioManager.pause();
        document.querySelectorAll('.btn-preview-trk').forEach(b => b.textContent = 'Escuchar');
        updatePlayButtonLabels();
    });

    // Presets rapidos de charting
    document.querySelectorAll('#presetPillBar .preset-pill').forEach(pill => {
        pill.addEventListener('click', () => {
            const pKey = pill.dataset.preset;
            const preset = CharterEngine.PRESETS[pKey];
            if (!preset) return;
            document.querySelectorAll('#presetPillBar .preset-pill').forEach(p => p.classList.remove('active'));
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
            if (document.getElementById('metaProDrums')) {
                document.getElementById('metaProDrums').checked = (preset.drumPedal === 'pro_single' || preset.drumPedal === 'pro_double');
            }
            if (document.getElementById('metaFiveLaneDrums')) {
                document.getElementById('metaFiveLaneDrums').checked = (preset.drumPedal === 'five_lane');
            }
            rebuildAllCharts();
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

    const syncSuggestedTiersToForm = () => {
        const tiers = CharterEngine.computeAllSuggestedTiers(generatedCharts);
        if (vocalNotes.length > 0 && tiers.diffVocals < 0) tiers.diffVocals = 2;

        const fieldMap = {
            diffBand: 'metaDiffBand',
            diffGuitar: 'metaDiffGuitar',
            diffBass: 'metaDiffBass',
            diffRhythm: 'metaDiffRhythm',
            diffGuitarCoop: 'metaDiffGuitarCoop',
            diffGuitarGhl: 'metaDiffGuitarGhl',
            diffBassGhl: 'metaDiffBassGhl',
            diffDrums: 'metaDiffDrums',
            diffDrumsReal: 'metaDiffDrumsReal',
            diffKeys: 'metaDiffKeys',
            diffVocals: 'metaDiffVocals',
            diffVocalsHarm: 'metaDiffVocalsHarm',
            diffDance: 'metaDiffDance'
        };
        Object.entries(fieldMap).forEach(([k, fid]) => {
            const el = document.getElementById(fid);
            if (el) el.value = tiers[k];
        });
    };

    const rebuildAllCharts = () => {
        if (!parsedMidi) return;
        const tuning = getTuningParams();
        const enabledDiffs = getEnabledDifficulties();
        generatedCharts = CharterEngine.generateAllDifficulties(parsedMidi, trackAssignments, tuning, enabledDiffs);

        // Anadir tiempos en segundos a Star Power para el resaltado 3D
        Object.values(generatedCharts).forEach(diffsObj => {
            Object.values(diffsObj).forEach(td => {
                (td.starPower || []).forEach(sp => {
                    sp.timeSec = parsedMidi.tickToSeconds(sp.tick);
                    sp.endSec = parsedMidi.tickToSeconds(sp.tick + sp.lengthTicks);
                });
            });
        });

        const audit = ChartValidator.validateAndRepair(generatedCharts, parsedMidi.resolution);
        document.getElementById('auditBadge').textContent = audit.fixesApplied > 0
            ? `Auditoria: ${audit.fixesApplied} corregidos`
            : 'Auditoria: 0 errores';

        updateActiveInstrumentSelectors();
        updateMetricsPanel();

        if (document.getElementById('chkAutoSyncTiers')?.checked) {
            syncSuggestedTiersToForm();
        }
    };

    document.getElementById('btnReRoll')?.addEventListener('click', () => {
        rebuildAllCharts();
        showToast('Chart recalculado y validado.', 'success');
    });

    ['tuningFrets', 'tuningMaxChords', 'tuningStyle', 'tuningHopoThreshold', 'tuningMinSustain', 'tuningStarPower', 'tuningDrumPedal', 'tuningOpenNotesMode', 'chkDiffExpert', 'chkDiffHard', 'chkDiffMedium', 'chkDiffEasy'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', rebuildAllCharts);
    });
    document.getElementById('tuningDensity')?.addEventListener('input', (e) => {
        document.getElementById('densityLabel').textContent = `${e.target.value}%`;
        rebuildAllCharts();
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
                opt.textContent = CharterEngine.INSTRUMENTS[k].label;
                sel.appendChild(opt);
            });
            if (activeInsts.includes(prevVal)) sel.value = prevVal;
        });
    };

    const updateMetricsPanel = () => {
        const inst = document.getElementById('statsInstSelect')?.value;
        const diff = document.getElementById('statsDiffSelect')?.value || 'Expert';
        const trackData = (generatedCharts[inst] && generatedCharts[inst][diff]) ? generatedCharts[inst][diff] : null;
        const stats = CharterEngine.computeTrackStats(trackData);

        document.getElementById('statTotalNotes').textContent = stats.totalNotes;
        document.getElementById('statNpsAvg').textContent = stats.avgNps;
        document.getElementById('statNpsPeak').textContent = stats.peakNps;
        document.getElementById('statChords').textContent = stats.chordsCount;
        document.getElementById('statStarPower').textContent = stats.spCount;
        document.getElementById('statSuggestedDiff').textContent = `Nivel ${stats.suggestedTier}`;
    };

    document.getElementById('statsInstSelect')?.addEventListener('change', updateMetricsPanel);
    document.getElementById('statsDiffSelect')?.addEventListener('change', updateMetricsPanel);
    document.getElementById('btnApplySuggestedDiff')?.addEventListener('click', () => {
        syncSuggestedTiersToForm();
        showToast('Dificultades (0-6) sincronizadas en song.ini.', 'success');
    });

    // ==================== PASO 2: INICIO, TEMPOS Y AUDIO ====================
    const updateTempoSummaryBadge = () => {
        if (!parsedMidi || !parsedMidi.tempos.length) return;
        const mainBpm = Math.round(parsedMidi.tempos[0].bpm * 10) / 10;
        const badge = document.getElementById('tempoSummaryBadge');
        if (badge) badge.textContent = `BPM: ${mainBpm} (${parsedMidi.tempos.length} marcas)`;
        const newBpmIn = document.getElementById('newTempoBpm');
        if (newBpmIn) newBpmIn.value = mainBpm;
    };

    const refreshAfterTimelineChange = () => {
        if (!parsedMidi) return;
        parsedMidi.rebuildTempoMap();
        updateTempoSummaryBadge();
        renderTempoMapTable();
        audioManager.setMidiPlaybackData(parsedMidi, trackAssignments);
        rebuildAllCharts();
        rebuildVocalExports();
        renderSectionsTable();
    };

    const setGlobalOffsetMs = (val) => {
        const clean = Math.round(parseInt(val || '0', 10));
        audioManager.offsetMs = clean;
        const inp = document.getElementById('audioOffsetMs');
        if (inp) inp.value = clean;
    };

    visualizer.onWaveformOffsetDrag = (newOffsetMs) => {
        setGlobalOffsetMs(newOffsetMs);
    };
    visualizer.onWaveformSeek = (targetSec) => {
        audioManager.seek(targetSec);
    };

    document.getElementById('audioOffsetMs')?.addEventListener('input', (e) => {
        audioManager.offsetMs = parseInt(e.target.value || '0', 10);
    });
    const nudgeOffset = (delta) => setGlobalOffsetMs((audioManager.offsetMs || 0) + delta);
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
            showToast('Sube primero un archivo de audio (song / stem) para detectar su inicio.', 'warning');
            return;
        }
        setGlobalOffsetMs(onset);
        showToast(`Silencio inicial detectado: Offset ajustado a ${onset} ms.`, 'success');
    });

    document.getElementById('btnSnapOffsetPlayhead')?.addEventListener('click', () => {
        const curMs = Math.round(audioManager.getCurrentTimeSec() * 1000);
        setGlobalOffsetMs(curMs);
        showToast(`Inicio fijado en el cabezal actual (${curMs} ms).`, 'success');
    });

    const shiftChartStart = (deltaTicks, label) => {
        if (!parsedMidi) return;
        const actual = parsedMidi.shiftAllTicks(deltaTicks);
        if (actual !== 0) {
            vocalNotes.forEach(vn => { vn.tick = Math.max(0, vn.tick + actual); });
            sections.forEach(s => { if (s.tick > 0 || actual > 0) s.tick = Math.max(0, s.tick + actual); });
            refreshAfterTimelineChange();
            showToast(`Inicio del chart desplazado (${label}).`, 'info');
        } else {
            showToast('Las notas ya estan en el tick 0; no se puede mover mas atras.', 'warning');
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
        const targetTick = parsedMidi.resolution * 4; // Compas 2 (conteo previo de 1 compas)
        shiftChartStart(targetTick - firstTick, '1a nota alineada al Compas 2');
    });

    document.getElementById('waveformZoom')?.addEventListener('input', (e) => {
        document.getElementById('waveformZoomLabel').textContent = `${e.target.value}s`;
    });

    // Editor de Mapa de Tempos
    const renderTempoMapTable = () => {
        const tbody = document.getElementById('tempoMapBody');
        if (!tbody || !parsedMidi) return;
        tbody.innerHTML = '';

        const res = parsedMidi.resolution || 480;
        parsedMidi.tempos.slice(0, 120).forEach((t, idx) => {
            const tr = document.createElement('tr');
            const measureNum = (t.tick / (res * 4) + 1).toFixed(1);
            tr.innerHTML = `
                <td class="font-monospace small">${t.tick}</td>
                <td class="font-monospace small">M${measureNum}</td>
                <td class="font-monospace small">${t.timeSec.toFixed(2)}s</td>
                <td>
                    <input type="number" class="form-control form-control-sm tempo-bpm-input" data-idx="${idx}" value="${t.bpm}" step="0.5" min="25" max="360" style="width: 96px;">
                </td>
                <td>
                    ${idx === 0
                        ? '<span class="small text-muted">Inicial</span>'
                        : `<button class="btn btn-sm btn-outline-danger py-0 px-2 btn-del-tempo" data-idx="${idx}">Quitar</button>`}
                </td>
            `;
            tbody.appendChild(tr);
        });

        tbody.querySelectorAll('.tempo-bpm-input').forEach(inp => {
            inp.addEventListener('change', () => {
                const idx = parseInt(inp.dataset.idx, 10);
                const val = parseFloat(inp.value);
                if (!isNaN(val) && val >= 25 && val <= 360) {
                    parsedMidi.tempos[idx].bpm = val;
                    refreshAfterTimelineChange();
                    showToast(`BPM actualizado a ${val}.`, 'info');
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
        const tsStr = document.getElementById('newTempoTs')?.value || '4/4';
        const [num, den] = tsStr.split('/').map(Number);
        const tick = (measure - 1) * parsedMidi.resolution * 4;

        parsedMidi.tempos.push({ tick, bpm, usPerQuarter: Math.round(60000000 / bpm) });
        parsedMidi.timeSignatures = parsedMidi.timeSignatures.filter(ts => ts.tick !== tick);
        parsedMidi.timeSignatures.push({ tick, numerator: num || 4, denominator: den || 4 });

        refreshAfterTimelineChange();
        showToast(`Marcador agregado en Compas ${measure}: ${bpm} BPM (${tsStr}).`, 'success');
    });

    document.getElementById('btnHalfBpm')?.addEventListener('click', () => {
        if (!parsedMidi) return;
        parsedMidi.scaleAllTempos(0.5);
        refreshAfterTimelineChange();
        showToast('Todos los tempos reducidos a la mitad (0.5x).', 'info');
    });

    document.getElementById('btnDoubleBpm')?.addEventListener('click', () => {
        if (!parsedMidi) return;
        parsedMidi.scaleAllTempos(2.0);
        refreshAfterTimelineChange();
        showToast('Todos los tempos duplicados (2x).', 'info');
    });

    document.getElementById('btnFlattenTempo')?.addEventListener('click', () => {
        if (!parsedMidi || !parsedMidi.tempos.length) return;
        const avg = parsedMidi.tempos.reduce((acc, t) => acc + t.bpm, 0) / parsedMidi.tempos.length;
        const target = Math.round(avg * 10) / 10;
        parsedMidi.flattenTempo(target);
        refreshAfterTimelineChange();
        showToast(`Mapa de tempos aplanado a BPM constante: ${target} BPM.`, 'success');
    });

    document.getElementById('btnDetectAudioBpm')?.addEventListener('click', () => {
        const bpm = audioManager.estimateAudioBpm();
        if (!bpm) {
            showToast('Sube primero el audio de la cancion para estimar su BPM.', 'warning');
            return;
        }
        document.getElementById('newTempoBpm').value = bpm;
        if (parsedMidi) {
            parsedMidi.flattenTempo(bpm);
            refreshAfterTimelineChange();
        }
        showToast(`BPM estimado del audio y aplicado: ${bpm} BPM.`, 'success');
    });

    // Tap Tempo interactivo
    document.getElementById('btnTapTempo')?.addEventListener('click', () => {
        const now = performance.now();
        if (tapTempoTimestamps.length > 0 && now - tapTempoTimestamps[tapTempoTimestamps.length - 1] > 2200) {
            tapTempoTimestamps = [];
        }
        tapTempoTimestamps.push(now);
        if (tapTempoTimestamps.length > 8) tapTempoTimestamps.shift();

        const readout = document.getElementById('tapTempoReadout');
        if (tapTempoTimestamps.length >= 2) {
            let diffs = 0;
            for (let i = 1; i < tapTempoTimestamps.length; i++) {
                diffs += (tapTempoTimestamps[i] - tapTempoTimestamps[i - 1]);
            }
            const avgMs = diffs / (tapTempoTimestamps.length - 1);
            const bpm = Math.round((60000 / avgMs) * 10) / 10;
            document.getElementById('newTempoBpm').value = bpm;
            if (readout) readout.textContent = `Tap Tempo medido: ${bpm} BPM (${tapTempoTimestamps.length} pulsos). Pulsa Insertar o Aplanar para fijarlo.`;
        } else if (readout) {
            readout.textContent = 'Sigue pulsando al ritmo de la cancion...';
        }
    });

    // Carga de Stems + Lector ID3v2 automatico
    const handleStemUpload = async (key, file) => {
        const nameLbl = document.getElementById(`stemName_${key}`);
        if (nameLbl) nameLbl.textContent = `Decodificando ${file.name}...`;
        try {
            const dur = await audioManager.loadStemFile(key, file);
            if (nameLbl) nameLbl.textContent = `${file.name} (${dur.toFixed(1)}s)`;
            markStepDone('tab-audio', true);

            // Si es MP3, extraer etiquetas ID3v2 y portada embebida
            if (file.name.toLowerCase().endsWith('.mp3')) {
                const id3 = await MetadataResolver.extractId3FromAudioFile(file);
                if (id3) {
                    applyInferredMetadata(id3, true);
                    showToast(`Etiquetas ID3v2 y portada leidas desde ${file.name}.`, 'success');
                    return;
                }
            }
            showToast(`Audio cargado en pista ${key}: ${file.name}`, 'success');
        } catch (err) {
            if (nameLbl) nameLbl.textContent = 'Formato no soportado por el navegador';
            showToast(`Error decodificando ${file.name}.`, 'error');
        }
    };

    ['song', 'guitar', 'bass', 'drums', 'vocals', 'keys'].forEach(key => {
        const fileIn = document.getElementById(`stemFile_${key}`);
        const muteBtn = document.getElementById(`stemMute_${key}`);
        const soloBtn = document.getElementById(`stemSolo_${key}`);

        fileIn?.addEventListener('change', (e) => {
            if (e.target.files[0]) handleStemUpload(key, e.target.files[0]);
        });
        muteBtn?.addEventListener('click', () => {
            if (!audioManager.stems[key]) return;
            audioManager.stems[key].mute = !audioManager.stems[key].mute;
            muteBtn.classList.toggle('active', audioManager.stems[key].mute);
            if (audioManager.isPlaying) audioManager.seek(audioManager.getCurrentTimeSec());
        });
        soloBtn?.addEventListener('click', () => {
            if (!audioManager.stems[key]) return;
            audioManager.stems[key].solo = !audioManager.stems[key].solo;
            soloBtn.classList.toggle('active', audioManager.stems[key].solo);
            if (audioManager.isPlaying) audioManager.seek(audioManager.getCurrentTimeSec());
        });
    });

    // ==================== PASO 3: ESTUDIO VOCAL PRO (SLIDES, WHISTLE, VIBRATO, LRC, TAP-SYNC) ====================
    const populateVocalTrackDropdown = () => {
        const sel = document.getElementById('vocalTrackSelect');
        if (!sel || !parsedMidi) return;
        const prev = sel.value;
        sel.innerHTML = '';
        let bestVocalIdx = 0;

        parsedMidi.tracks.forEach(trk => {
            const opt = document.createElement('option');
            opt.value = trk.id;
            const bendInfo = trk.pitchBends && trk.pitchBends.length ? `, ${trk.pitchBends.length} bends` : '';
            opt.textContent = `Pista #${trk.id + 1}: ${trk.name} (${trk.notes.length} notas${bendInfo})`;
            if (trackAssignments[trk.id] === 'vocals') {
                opt.selected = true;
                bestVocalIdx = trk.id;
            }
            sel.appendChild(opt);
        });

        if (prev && parsedMidi.tracks[parseInt(prev, 10)] && trackAssignments[bestVocalIdx] !== 'vocals') {
            sel.value = prev;
        }
    };

    const loadVocalNotesFromSelectedTrack = (detectExpressions = true) => {
        if (!parsedMidi) return;
        const trkId = parseInt(document.getElementById('vocalTrackSelect')?.value || '0', 10);
        const trk = parsedMidi.tracks[trkId];
        if (!trk) {
            vocalNotes = [];
            rebuildVocalExports();
            return;
        }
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
        if (document.getElementById('lyricsTextInput')?.value.trim()) {
            alignCurrentLyrics();
        }
    });

    const rebuildVocalExports = () => {
        const compiled = LyricsAligner.buildExportEvents(vocalNotes, parsedMidi);
        lyricEvents = compiled.events;
        vocalPhrases = compiled.phrases;

        const slideCount = vocalNotes.filter(n => n.isSlide).length;
        const whistleCount = vocalNotes.filter(n => n.isWhistle).length;
        const mainNoteCount = vocalNotes.length - slideCount;

        document.getElementById('vocalStatsCounter').textContent = `Notas: ${mainNoteCount} | Slides (+): ${slideCount} | Whistles: ${whistleCount}`;
        document.getElementById('lyricCountLabel').textContent = lyricEvents.length;
        document.getElementById('lyricsStatusBadge').textContent = `Vocales: ${vocalNotes.length} (${slideCount} slides)`;

        updateSyllableCounter();
        renderLyricsEventsTable();
        if (vocalNotes.length > 0) markStepDone('tab-lyrics', true);
    };

    const renderLyricsEventsTable = () => {
        const tbody = document.getElementById('lyricsEventsBody');
        if (!tbody) return;
        tbody.innerHTML = '';
        if (!lyricEvents.length) {
            tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted py-4">Sin eventos vocales aun.</td></tr>';
            return;
        }
        lyricEvents.slice(0, 350).forEach(ev => {
            const tr = document.createElement('tr');
            tr.style.cursor = 'pointer';
            const badgeCls = ev.type === 'lyric'
                ? (ev.isWhistle ? 'badge-violet' : (ev.isSlide ? 'badge-success' : 'badge-notes'))
                : 'badge-warning';
            tr.innerHTML = `
                <td class="font-monospace small">${ev.tick}</td>
                <td class="font-monospace small">${ev.timeSec.toFixed(2)}s</td>
                <td><span class="badge ${badgeCls}">${ev.type}</span></td>
                <td class="fw-semibold font-monospace">${ev.text}</td>
            `;
            tr.addEventListener('click', () => {
                audioManager.seek(Math.max(0, ev.timeSec - 0.1));
                const matchIdx = vocalNotes.findIndex(v => v.tick === ev.tick);
                if (matchIdx >= 0) {
                    selectVocalNote(matchIdx, true);
                }
            });
            tbody.appendChild(tr);
        });
    };

    const selectVocalNote = (idx, audiblePreview = true) => {
        if (idx < 0 || idx >= vocalNotes.length) {
            selectedVocalIdx = -1;
            visualizer.selectedVocalIndex = -1;
            updateSelectedVocalInspector();
            return;
        }
        selectedVocalIdx = idx;
        visualizer.selectedVocalIndex = idx;
        updateSelectedVocalInspector();

        if (audiblePreview && parsedMidi) {
            const vn = vocalNotes[idx];
            const next = vocalNotes[idx + 1];
            const durSec = Math.max(0.25, parsedMidi.tickToSeconds(vn.tick + vn.durationTicks) - parsedMidi.tickToSeconds(vn.tick));
            const slideTarget = (next && next.isSlide) ? next.pitch : null;
            audioManager.previewSinglePitch(vn.pitch, durSec, slideTarget, vn.isVibrato);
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
            if (controls) { controls.style.opacity = '0.45'; controls.style.pointerEvents = 'none'; }
            if (summary) summary.textContent = 'Ninguna nota vocal seleccionada. Haz clic en cualquier tubo del Piano Roll superior para editarlo.';
            if (sylIn) sylIn.value = '';
            if (pitchLbl) pitchLbl.textContent = '--';
            return;
        }

        const vn = vocalNotes[selectedVocalIdx];
        const tSec = parsedMidi ? parsedMidi.tickToSeconds(vn.tick).toFixed(2) : '0.00';
        const pName = MidiParser.pitchToNoteName(vn.pitch);
        const tags = [];
        if (vn.isSlide) tags.push('SLIDE (+)');
        if (vn.isWhistle) tags.push('WHISTLE');
        if (vn.isVibrato) tags.push('VIBRATO');
        if (vn.isTalkie) tags.push('TALKIE #');
        if (vn.isLenientTalkie) tags.push('TALKIE ^');
        if (vn.hasRangeDivider) tags.push('RANGO %');
        if (vn.isOverdrive) tags.push('OVERDRIVE');

        bar?.classList.add('has-selection');
        if (controls) { controls.style.opacity = '1'; controls.style.pointerEvents = 'auto'; }
        if (summary) {
            summary.textContent = `Nota #${selectedVocalIdx + 1} | Tono ${pName} (MIDI ${vn.pitch}) | ${tSec}s | Frase ${vn.phraseIdx + 1}` +
                (tags.length ? ` | [${tags.join(', ')}]` : '');
        }
        if (sylIn) sylIn.value = LyricsAligner.formatSyllableToken(vn);
        if (pitchLbl) pitchLbl.textContent = pName;
    };

    // Controles del Inspector de Nota Vocal
    document.getElementById('editVocalSyllable')?.addEventListener('change', (e) => {
        if (selectedVocalIdx < 0 || !vocalNotes[selectedVocalIdx]) return;
        LyricsAligner.applyRawTokenToNote(vocalNotes[selectedVocalIdx], e.target.value);
        updateSelectedVocalInspector();
        rebuildVocalExports();
    });

    const shiftSelectedVocalPitch = (delta) => {
        if (selectedVocalIdx < 0 || !vocalNotes[selectedVocalIdx]) return;
        const vn = vocalNotes[selectedVocalIdx];
        vn.pitch = Math.max(36, Math.min(96, vn.pitch + delta));
        vn.isWhistle = vn.pitch >= 82;
        audioManager.previewSinglePitch(vn.pitch, 0.35, null, vn.isVibrato);
        updateSelectedVocalInspector();
        rebuildVocalExports();
    };
    document.getElementById('btnPitchDown')?.addEventListener('click', () => shiftSelectedVocalPitch(-1));
    document.getElementById('btnPitchUp')?.addEventListener('click', () => shiftSelectedVocalPitch(1));
    document.getElementById('btnPitchOctDown')?.addEventListener('click', () => shiftSelectedVocalPitch(-12));
    document.getElementById('btnPitchOctUp')?.addEventListener('click', () => shiftSelectedVocalPitch(12));

    const getSlideGapDivisor = () => parseInt(document.getElementById('slideSpeedSelect')?.value || '16', 10);

    document.getElementById('btnToggleSlide')?.addEventListener('click', () => {
        if (selectedVocalIdx <= 0) {
            showToast('El slide (+) conecta con la nota anterior: selecciona una nota a partir de la #2.', 'warning');
            return;
        }
        LyricsAligner.toggleSlide(vocalNotes, selectedVocalIdx, parsedMidi?.resolution || 480, getSlideGapDivisor());
        selectVocalNote(selectedVocalIdx - 1, true);
        selectVocalNote(selectedVocalIdx + 1, false);
        rebuildVocalExports();
        showToast('Slide (+) actualizado con margen RBN exacto.', 'success');
    });

    document.getElementById('btnSplitSlideUp')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        const newIdx = LyricsAligner.splitNoteWithSlide(vocalNotes, selectedVocalIdx, 2, parsedMidi?.resolution || 480, getSlideGapDivisor());
        if (newIdx >= 0) {
            selectVocalNote(selectedVocalIdx, true);
            rebuildVocalExports();
            showToast('Melisma ascendente (+2 semitonos) creado con slide (+).', 'success');
        }
    });

    document.getElementById('btnSplitSlideDown')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        const newIdx = LyricsAligner.splitNoteWithSlide(vocalNotes, selectedVocalIdx, -2, parsedMidi?.resolution || 480, getSlideGapDivisor());
        if (newIdx >= 0) {
            selectVocalNote(selectedVocalIdx, true);
            rebuildVocalExports();
            showToast('Deslizamiento descendente (-2 semitonos) creado con slide (+).', 'success');
        }
    });

    document.getElementById('btnApplyWhistle')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        const baseIdx = selectedVocalIdx;
        const newIdx = LyricsAligner.applyWhistleEffect(vocalNotes, baseIdx, parsedMidi?.resolution || 480, 12);
        if (newIdx >= 0) {
            audioManager.previewSinglePitch(vocalNotes[baseIdx].pitch, 0.75, vocalNotes[newIdx].pitch, false);
            selectVocalNote(newIdx, false);
            rebuildVocalExports();
            showToast('Efecto Whistle Note creado con slide ascendente (+) y divisor de rango %.', 'success');
        }
    });

    document.getElementById('btnApplyVibrato')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        LyricsAligner.applyVibratoEffect(vocalNotes, selectedVocalIdx, parsedMidi?.resolution || 480, 2, 1);
        audioManager.previewSinglePitch(vocalNotes[selectedVocalIdx].pitch, 0.65, null, true);
        updateSelectedVocalInspector();
        rebuildVocalExports();
        showToast('Vibrato vocal exacto aplicado mediante micro-tubos (+).', 'success');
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
        const newState = !vocalNotes[selectedVocalIdx].isOverdrive;
        vocalNotes.forEach(vn => { if (vn.phraseIdx === ph) vn.isOverdrive = newState; });
        updateSelectedVocalInspector();
        rebuildVocalExports();
        showToast(`Overdrive vocal ${newState ? 'activado' : 'desactivado'} en Frase ${ph + 1}.`, 'info');
    });

    document.getElementById('btnDeleteVocalNote')?.addEventListener('click', () => {
        if (selectedVocalIdx < 0) return;
        vocalNotes.splice(selectedVocalIdx, 1);
        selectVocalNote(-1, false);
        rebuildVocalExports();
        showToast('Nota vocal eliminada.', 'info');
    });

    document.getElementById('btnAddVocalNote')?.addEventListener('click', () => {
        if (!parsedMidi) {
            showToast('Carga un archivo MIDI o la Demo primero.', 'warning');
            return;
        }
        const curSec = audioManager.getCurrentTimeSec();
        const tick = parsedMidi.secondsToTick(curSec);
        const res = parsedMidi.resolution || 480;
        const newNote = {
            id: LyricsAligner.makeId(),
            tick,
            durationTicks: Math.round(res * 0.75),
            pitch: 67,
            syllable: 'la',
            isSlide: false,
            isWhistle: false,
            isVibrato: false,
            isTalkie: false,
            isLenientTalkie: false,
            hasRangeDivider: false,
            phraseIdx: vocalNotes.length ? vocalNotes[vocalNotes.length - 1].phraseIdx : 0,
            isOverdrive: false
        };
        vocalNotes.push(newNote);
        vocalNotes.sort((a, b) => a.tick - b.tick);
        const idx = vocalNotes.findIndex(n => n.id === newNote.id);
        LyricsAligner.recomputePhrasesAndDividers(vocalNotes, parsedMidi);
        selectVocalNote(idx, true);
        rebuildVocalExports();
        showToast('Nueva nota vocal insertada en el cabezal.', 'success');
    });

    // Botones de automatizacion vocal
    document.getElementById('btnAutoVocalExpressions')?.addEventListener('click', () => {
        if (!parsedMidi) return;
        loadVocalNotesFromSelectedTrack(true);
        if (document.getElementById('lyricsTextInput')?.value.trim()) {
            alignCurrentLyrics();
        }
        const slides = vocalNotes.filter(n => n.isSlide).length;
        const whistles = vocalNotes.filter(n => n.isWhistle).length;
        const vibs = vocalNotes.filter(n => n.isVibrato).length;
        showToast(`Analisis vocal listo: ${slides} slides (+), ${whistles} whistle notes y ${vibs} vibratos detectados.`, 'success');
    });

    document.getElementById('btnSmoothVibrato')?.addEventListener('click', () => {
        if (!vocalNotes.length) return;
        const before = vocalNotes.length;
        vocalNotes = LyricsAligner.smoothMicroVibrato(vocalNotes, parsedMidi?.resolution || 480);
        LyricsAligner.recomputePhrasesAndDividers(vocalNotes, parsedMidi);
        selectVocalNote(-1, false);
        rebuildVocalExports();
        showToast(`Micro-vibrato suavizado: ${before} -> ${vocalNotes.length} tubos limpios.`, 'success');
    });

    document.getElementById('btnPlayVocalPreview')?.addEventListener('click', () => {
        if (!parsedMidi) return;
        const trkId = parseInt(document.getElementById('vocalTrackSelect')?.value || '0', 10);
        if (audioManager.isPlaying) {
            audioManager.pause();
        } else {
            const startTick = selectedVocalIdx >= 0 && vocalNotes[selectedVocalIdx]
                ? vocalNotes[selectedVocalIdx].tick
                : (vocalNotes[0]?.tick || parsedMidi.tracks[trkId]?.notes[0]?.tick || 0);
            audioManager.seek(Math.max(0, parsedMidi.tickToSeconds(startTick) - 0.15));
            audioManager.play(trkId);
        }
        updatePlayButtonLabels();
    });

    // Modo Tap-Sync en Vivo (graba notas vocales al presionar T mientras suena la cancion)
    const tapSyncBtn = document.getElementById('btnTapSyncMode');
    tapSyncBtn?.addEventListener('click', () => {
        tapSyncActive = !tapSyncActive;
        tapSyncBtn.textContent = `Tap-Sync (Tecla T): ${tapSyncActive ? 'ACTIVO' : 'OFF'}`;
        tapSyncBtn.classList.toggle('btn-warning', tapSyncActive);
        tapSyncBtn.classList.toggle('btn-outline-warning', !tapSyncActive);
        if (tapSyncActive) {
            showToast('Tap-Sync activo: reproduce la cancion y pulsa la tecla T en cada silaba cantada.', 'info');
        }
    });

    window.addEventListener('keydown', (e) => {
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

        if (e.code === 'Space') {
            e.preventDefault();
            toggleMainPlayback();
            return;
        }

        if (tapSyncActive && (e.key === 't' || e.key === 'T') && parsedMidi) {
            e.preventDefault();
            const curSec = audioManager.getCurrentTimeSec();
            const tick = parsedMidi.secondsToTick(curSec);
            const res = parsedMidi.resolution || 480;
            const prev = vocalNotes[vocalNotes.length - 1];
            const phraseIdx = prev && (tick - prev.tick) > res * 2 ? prev.phraseIdx + 1 : (prev ? prev.phraseIdx : 0);

            vocalNotes.push({
                id: LyricsAligner.makeId(),
                tick,
                durationTicks: Math.round(res * 0.55),
                pitch: 64,
                syllable: 'la',
                isSlide: false,
                isWhistle: false,
                isVibrato: false,
                isTalkie: false,
                isLenientTalkie: false,
                hasRangeDivider: false,
                phraseIdx,
                isOverdrive: false
            });
            vocalNotes.sort((a, b) => a.tick - b.tick);
            audioManager.previewSinglePitch(64, 0.14);
            rebuildVocalExports();
        }
    });

    // Editor de Letras + Contador + LRC
    const updateSyllableCounter = () => {
        const raw = document.getElementById('lyricsTextInput')?.value || '';
        const mode = document.getElementById('lyricsModeSelect')?.value || 'syllables';
        const lines = LyricsAligner.tokenizeTextToLines(raw, mode);
        const totalSyls = lines.reduce((acc, arr) => acc + arr.length, 0);
        const mainNotes = vocalNotes.filter(n => !n.isSlide).length;
        const badge = document.getElementById('syllableMatchBadge');
        if (badge) {
            badge.textContent = `${totalSyls} silabas / ${mainNotes} notas vocales`;
        }
    };

    document.getElementById('lyricsTextInput')?.addEventListener('input', updateSyllableCounter);
    document.getElementById('lyricsModeSelect')?.addEventListener('change', updateSyllableCounter);

    document.getElementById('btnPreviewSyllables')?.addEventListener('click', () => {
        const area = document.getElementById('lyricsTextInput');
        const mode = document.getElementById('lyricsModeSelect')?.value || 'syllables';
        if (area && area.value.trim()) {
            area.value = LyricsAligner.previewSyllableBreakdown(area.value, mode);
            updateSyllableCounter();
            showToast('Texto dividido en silabas listo para revisar.', 'info');
        }
    });

    document.getElementById('btnImportMidiLyrics')?.addEventListener('click', () => {
        if (!parsedMidi || !parsedMidi.embeddedLyrics.length) {
            showToast('Este archivo MIDI no contiene eventos de letra internos.', 'warning');
            return;
        }
        document.getElementById('lyricsTextInput').value = parsedMidi.embeddedLyrics.map(e => e.text).join(' ');
        updateSyllableCounter();
        showToast(`Se extrajeron ${parsedMidi.embeddedLyrics.length} eventos de letra del MIDI.`, 'success');
    });

    const alignCurrentLyrics = () => {
        if (!parsedMidi) return;
        const rawText = document.getElementById('lyricsTextInput')?.value || '';
        const mode = document.getElementById('lyricsModeSelect')?.value || 'syllables';
        const respectSlides = document.getElementById('chkRespectSlides')?.checked ?? true;

        if (!vocalNotes.length) {
            loadVocalNotesFromSelectedTrack(true);
        }
        if (!vocalNotes.length) {
            showToast('No hay notas vocales en la pista seleccionada. Elige otra pista o usa LRC / Tap-Sync.', 'warning');
            return;
        }

        LyricsAligner.alignLyricsToVocalNotes(vocalNotes, rawText, mode, parsedMidi, respectSlides);
        rebuildVocalExports();
        updateSelectedVocalInspector();
        showToast('Letras sincronizadas respetando slides (+), whistles y frases.', 'success');
    };

    document.getElementById('btnAlignLyrics')?.addEventListener('click', alignCurrentLyrics);

    document.getElementById('btnApplyLrc')?.addEventListener('click', () => {
        const raw = document.getElementById('lyricsTextInput')?.value || '';
        const mode = document.getElementById('lyricsModeSelect')?.value || 'syllables';
        const res = LyricsAligner.parseLrcAndAlign(raw, parsedMidi, vocalNotes, mode);
        if (!res) {
            showToast('No se detectaron marcas de tiempo LRC [mm:ss.xx] en el texto.', 'warning');
            return;
        }
        vocalNotes = res.vocalNotes;
        rebuildVocalExports();
        updateSelectedVocalInspector();
        showToast(`LRC importado: ${res.lineCount} frases sincronizadas por tiempo exacto.`, 'success');
    });

    // Secciones de Practica
    const renderSectionsTable = () => {
        const tbody = document.getElementById('sectionsListBody');
        if (!tbody) return;
        tbody.innerHTML = '';
        sections.sort((a, b) => a.tick - b.tick);
        sections.forEach((sec, idx) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="font-monospace small">${sec.tick}</td>
                <td>${sec.name}</td>
                <td class="text-end">
                    <button class="btn btn-sm btn-outline-danger py-0 px-2 btn-del-sec" data-idx="${idx}">X</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
        tbody.querySelectorAll('.btn-del-sec').forEach(btn => {
            btn.addEventListener('click', () => {
                sections.splice(parseInt(btn.dataset.idx, 10), 1);
                renderSectionsTable();
            });
        });
    };

    document.getElementById('btnAutoSections')?.addEventListener('click', () => {
        sections = LyricsAligner.autoGenerateSections(parsedMidi);
        renderSectionsTable();
        showToast(`${sections.length} secciones de practica generadas.`, 'success');
    });

    document.getElementById('btnAddSection')?.addEventListener('click', () => {
        const measure = Math.max(1, parseInt(document.getElementById('newSectionMeasure')?.value || '1', 10));
        const name = (document.getElementById('newSectionName')?.value || '').trim();
        if (!name) return;
        const res = parsedMidi ? parsedMidi.resolution : 480;
        sections.push({ tick: (measure - 1) * res * 4, name });
        document.getElementById('newSectionName').value = '';
        renderSectionsTable();
    });

    // ==================== PASO 4 Y BARRA GLOBAL DE TRANSPORTE ====================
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
        const targetSec = (parseFloat(scrubber.value) / 100) * audioManager.durationSec;
        audioManager.seek(targetSec);
    });

    document.getElementById('audioSourceMode')?.addEventListener('change', (e) => {
        audioManager.sourceMode = e.target.value;
        if (audioManager.isPlaying) audioManager.seek(audioManager.getCurrentTimeSec());
    });

    document.getElementById('midiSynthVolume')?.addEventListener('input', (e) => {
        document.getElementById('midiVolLabel').textContent = `${e.target.value}%`;
        audioManager.midiVolume = parseInt(e.target.value, 10) / 100;
    });

    document.getElementById('masterStemVolume')?.addEventListener('input', (e) => {
        document.getElementById('stemVolLabel').textContent = `${e.target.value}%`;
        audioManager.stemMasterVolume = parseInt(e.target.value, 10) / 100;
        if (audioManager.isPlaying) audioManager.seek(audioManager.getCurrentTimeSec());
    });

    document.getElementById('midiAuditionFilter')?.addEventListener('change', (e) => {
        audioManager.auditionRoleFilter = e.target.value;
    });

    document.getElementById('playbackRateSelect')?.addEventListener('change', (e) => {
        audioManager.playbackRate = parseFloat(e.target.value || '1.0');
        if (audioManager.isPlaying) audioManager.seek(audioManager.getCurrentTimeSec());
    });

    const metroBtn = document.getElementById('btnMetronomeToggle');
    metroBtn?.addEventListener('click', () => {
        audioManager.metronomeEnabled = !audioManager.metronomeEnabled;
        metroBtn.textContent = `Metronomo: ${audioManager.metronomeEnabled ? 'ON' : 'OFF'}`;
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
        if (timeDisp) {
            timeDisp.textContent = `${formatTime(curSec)} / ${formatTime(durSec)}`;
        }
        const measureDisp = document.getElementById('measureDisplay');
        if (measureDisp && parsedMidi) {
            const chartSec = Math.max(0, curSec - (audioManager.offsetMs || 0) / 1000);
            const curTick = parsedMidi.secondsToTick(chartSec);
            const beatTotal = curTick / (parsedMidi.resolution || 480);
            const mNum = Math.floor(beatTotal / 4) + 1;
            const bNum = Math.floor(beatTotal % 4) + 1;
            measureDisp.textContent = `M${mNum}.${bNum}`;
        }

        // Renderizar solo los lienzos visibles para maximo rendimiento a 60 FPS
        if (activeTabId === 'tab-highway') {
            const visInst = document.getElementById('highwayInstSelect')?.value || 'guitar';
            const visDiff = document.getElementById('highwayDiffSelect')?.value || 'Expert';
            const visSpeed = parseFloat(document.getElementById('highwaySpeedSelect')?.value || '1.8');
            const instMeta = CharterEngine.INSTRUMENTS[visInst] || CharterEngine.INSTRUMENTS.guitar;
            const trackData = (generatedCharts[visInst] && generatedCharts[visInst][visDiff])
                ? generatedCharts[visInst][visDiff]
                : null;

            visualizer.renderHighway(
                trackData,
                lyricEvents,
                curSec,
                visSpeed,
                instMeta,
                audioManager.beatTimesSec,
                audioManager.offsetMs
            );
        } else if (activeTabId === 'tab-audio') {
            const zoomSec = parseFloat(document.getElementById('waveformZoom')?.value || '8');
            const firstNoteSec = parsedMidi ? parsedMidi.tickToSeconds(parsedMidi.getFirstNoteTick()) : 0;
            visualizer.renderWaveformSync(
                audioManager.waveformPeaks,
                durSec,
                audioManager.beatTimesSec,
                curSec,
                audioManager.offsetMs,
                zoomSec,
                firstNoteSec
            );
        } else if (activeTabId === 'tab-lyrics') {
            const vZoom = parseFloat(document.getElementById('vocalZoom')?.value || '10');
            const scrollNorm = parseFloat(document.getElementById('vocalRibbonScroll')?.value || '0') / 100;
            const chartCurSec = Math.max(0, curSec - (audioManager.offsetMs || 0) / 1000);
            visualizer.renderVocalRibbon(
                vocalNotes,
                vocalPhrases,
                parsedMidi,
                scrollNorm,
                durSec,
                chartCurSec,
                audioManager.isPlaying,
                vZoom
            );
        }

        requestAnimationFrame(renderLoop);
    };
    requestAnimationFrame(renderLoop);

    // ==================== PASO 5: AUTOCOMPLETADO DE DATOS Y EXPORTACION ====================
    document.getElementById('btnAutoFillLocal')?.addEventListener('click', () => {
        const info = MetadataResolver.inferFromFileAndMidi(loadedFileName, parsedMidi);
        applyInferredMetadata(info, true);
        syncSuggestedTiersToForm();
        showToast('Metadatos locales inferidos del MIDI y dificultades actualizadas.', 'success');
    });

    document.getElementById('btnSearchCatalog')?.addEventListener('click', async () => {
        const query = document.getElementById('catalogSearchInput')?.value?.trim() ||
            `${document.getElementById('metaArtist')?.value || ''} ${document.getElementById('metaName')?.value || ''}`.trim();
        const statusEl = document.getElementById('catalogSearchStatus');
        const grid = document.getElementById('catalogResultsGrid');
        if (!query) {
            showToast('Escribe el nombre del artista y la cancion para buscar.', 'warning');
            return;
        }
        if (statusEl) statusEl.textContent = 'Buscando en catalogo musical...';
        if (grid) grid.innerHTML = '';

        try {
            const results = await MetadataResolver.searchOnlineCatalog(query);
            if (!results.length) {
                if (statusEl) statusEl.textContent = 'Sin resultados. Prueba escribiendo solo Artista + Titulo.';
                return;
            }
            if (statusEl) statusEl.textContent = `${results.length} coincidencias: haz clic en una para rellenar todos los datos y portada.`;

            results.forEach(item => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'catalog-item';
                btn.innerHTML = `
                    <img src="${item.artworkUrl}" alt="cover">
                    <div class="overflow-hidden">
                        <div class="fw-bold small text-truncate text-light">${item.name}</div>
                        <div class="small text-info text-truncate">${item.artist}</div>
                        <div class="text-muted text-truncate" style="font-size:0.72rem;">${item.album} (${item.year}) &bull; ${item.genre}</div>
                    </div>
                `;
                btn.addEventListener('click', () => {
                    document.getElementById('metaName').value = item.name;
                    document.getElementById('metaArtist').value = item.artist;
                    document.getElementById('metaAlbum').value = item.album;
                    document.getElementById('metaYear').value = item.year || '2026';
                    document.getElementById('metaGenre').value = item.genre || 'Pop';
                    document.getElementById('metaAlbumTrack').value = item.albumTrack || 1;
                    if (item.artworkUrl) drawImageToCover(item.artworkUrl, true);
                    grid.innerHTML = '';
                    showToast(`Datos y portada aplicados: ${item.artist} - ${item.name}`, 'success');
                });
                grid.appendChild(btn);
            });
        } catch (err) {
            if (statusEl) statusEl.textContent = 'No se pudo conectar al catalogo online. Puedes usar Inferir Local.';
            showToast('Error al consultar el catalogo online.', 'warning');
        }
    });

    const collectMetadata = () => ({
        name: document.getElementById('metaName')?.value || 'Song Title',
        artist: document.getElementById('metaArtist')?.value || 'Artist',
        album: document.getElementById('metaAlbum')?.value || 'Album',
        albumTrack: document.getElementById('metaAlbumTrack')?.value || '1',
        year: document.getElementById('metaYear')?.value || '2026',
        genre: document.getElementById('metaGenre')?.value || 'Rock',
        subGenre: document.getElementById('metaSubGenre')?.value || '',
        charter: document.getElementById('metaCharter')?.value || 'Chart-Lab',
        previewStart: document.getElementById('metaPreviewStart')?.value || '15000',
        vocalGender: document.getElementById('metaVocalGender')?.value || 'female',
        delayMs: document.getElementById('audioOffsetMs')?.value || '0',
        icon: document.getElementById('metaIcon')?.value || 'chartlab',
        playlist: document.getElementById('metaPlaylist')?.value || '',
        loadingPhrase: document.getElementById('metaLoadingPhrase')?.value || 'Generado con Chart-Lab',
        diffBand: parseInt(document.getElementById('metaDiffBand')?.value ?? '-1', 10),
        diffGuitar: parseInt(document.getElementById('metaDiffGuitar')?.value ?? '-1', 10),
        diffBass: parseInt(document.getElementById('metaDiffBass')?.value ?? '-1', 10),
        diffRhythm: parseInt(document.getElementById('metaDiffRhythm')?.value ?? '-1', 10),
        diffGuitarCoop: parseInt(document.getElementById('metaDiffGuitarCoop')?.value ?? '-1', 10),
        diffGuitarGhl: parseInt(document.getElementById('metaDiffGuitarGhl')?.value ?? '-1', 10),
        diffBassGhl: parseInt(document.getElementById('metaDiffBassGhl')?.value ?? '-1', 10),
        diffDrums: parseInt(document.getElementById('metaDiffDrums')?.value ?? '-1', 10),
        diffDrumsReal: parseInt(document.getElementById('metaDiffDrumsReal')?.value ?? '-1', 10),
        diffKeys: parseInt(document.getElementById('metaDiffKeys')?.value ?? '-1', 10),
        diffVocals: parseInt(document.getElementById('metaDiffVocals')?.value ?? '-1', 10),
        diffVocalsHarm: parseInt(document.getElementById('metaDiffVocalsHarm')?.value ?? '-1', 10),
        diffDance: parseInt(document.getElementById('metaDiffDance')?.value ?? '-1', 10),
        proDrums: document.getElementById('metaProDrums')?.checked ?? true,
        fiveLaneDrums: document.getElementById('metaFiveLaneDrums')?.checked ?? false,
        vocalClampSafe: document.getElementById('metaVocalClampSafe')?.checked ?? true,
        sustainCutoff: document.getElementById('metaSustainCutoff')?.checked ?? false,
        ghwtDeReady: document.getElementById('metaGhwtDeReady')?.checked ?? false,
        creditComposedBy: document.getElementById('metaCreditComposedBy')?.value || '',
        creditProducedBy: document.getElementById('metaCreditProducedBy')?.value || '',
        linkSpotify: document.getElementById('metaLinkSpotify')?.value || '',
        linkYoutube: document.getElementById('metaLinkYoutube')?.value || ''
    });

    document.getElementById('btnExportZip')?.addEventListener('click', async () => {
        if (!parsedMidi) {
            showToast('Carga un archivo MIDI o la Demo antes de exportar.', 'warning');
            return;
        }
        const meta = collectMetadata();
        const exportFormat = document.getElementById('exportFormatSelect')?.value || 'dual';
        const chartStr = PackageExporter.buildChartString(parsedMidi, generatedCharts, lyricEvents, sections, meta);
        const midiBytes = MidiWriter.buildNotesMid(parsedMidi, generatedCharts, vocalNotes, vocalPhrases, sections, meta);
        const iniStr = PackageExporter.buildSongIniString(meta, audioManager.durationSec * 1000);
        await PackageExporter.exportZipPackage(chartStr, midiBytes, iniStr, albumCanvas, audioManager.stems, meta, exportFormat);
        markStepDone('tab-export', true);
        showToast('Paquete ZIP generado y descargado listo para la carpeta Songs/.', 'success');
    });

    document.getElementById('btnExportChartOnly')?.addEventListener('click', () => {
        const meta = collectMetadata();
        const chartStr = PackageExporter.buildChartString(parsedMidi, generatedCharts, lyricEvents, sections, meta);
        PackageExporter.triggerDownload(new Blob([chartStr], { type: 'text/plain;charset=utf-8' }), 'notes.chart');
    });

    document.getElementById('btnExportMidiOnly')?.addEventListener('click', () => {
        const meta = collectMetadata();
        const midiBytes = MidiWriter.buildNotesMid(parsedMidi, generatedCharts, vocalNotes, vocalPhrases, sections, meta);
        PackageExporter.triggerDownload(new Blob([midiBytes], { type: 'audio/midi' }), 'notes.mid');
        showToast('Archivo binario notes.mid (con PART VOCALS) descargado.', 'success');
    });

    document.getElementById('btnExportIniOnly')?.addEventListener('click', () => {
        const meta = collectMetadata();
        const iniStr = PackageExporter.buildSongIniString(meta, audioManager.durationSec * 1000);
        PackageExporter.triggerDownload(new Blob([iniStr], { type: 'text/plain;charset=utf-8' }), 'song.ini');
    });

    const openInspector = (mode) => {
        const meta = collectMetadata();
        const txt = mode === 'ini'
            ? PackageExporter.buildSongIniString(meta, audioManager.durationSec * 1000)
            : PackageExporter.buildChartString(parsedMidi, generatedCharts, lyricEvents, sections, meta);
        document.getElementById('chartTextPreview').value = txt;
    };

    document.getElementById('btnViewChartText')?.addEventListener('click', () => {
        openInspector('chart');
        const modal = new bootstrap.Modal(document.getElementById('chartPreviewModal'));
        modal.show();
    });
    document.getElementById('btnInspectChartTab')?.addEventListener('click', () => openInspector('chart'));
    document.getElementById('btnInspectIniTab')?.addEventListener('click', () => openInspector('ini'));

    document.getElementById('btnCopyChartText')?.addEventListener('click', () => {
        const txt = document.getElementById('chartTextPreview')?.value || '';
        navigator.clipboard.writeText(txt);
        showToast('Codigo copiado al portapapeles.', 'success');
    });
});
