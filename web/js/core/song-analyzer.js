/**
 * Chart-Lab - Analizador Inteligente de Canciones y Motor de Mejoras Automaticas (Auto-Doctor)
 * Analiza estructura musical (Intro/Verse/Chorus/Solo/Outro), sincronizacion Audio/MIDI,
 * ergonomia de trastes y bateria, cascada de dificultades E/M/H/X y calidad vocal RBN/YARG.
 * Autor: Ey-Liam
 */
class SongAnalyzer {
    /**
     * Ejecuta un diagnostico integral de la cancion actual y genera hallazgos accionables
     */
    static analyzeSong(ctx) {
        const {
            parsedMidi,
            generatedCharts = {},
            vocalNotes = [],
            sections = [],
            audioManager = null,
            metadata = {},
            projectMode = 'midi'
        } = ctx || {};

        if (!parsedMidi) {
            return {
                score: 0,
                grade: 'Sin proyecto',
                summary: { style: '--', bpm: 0, durationSec: 0, measureCount: 0, peakChorusSec: 0, hasAudio: false },
                energyMap: [],
                suggestedSections: [],
                findings: []
            };
        }

        const res = parsedMidi.resolution || 480;
        const measureTicks = res * 4;
        const maxTick = Math.max(measureTicks * 4, parsedMidi.maxTick || measureTicks * 8);
        const totalMeasures = Math.max(4, Math.ceil(maxTick / measureTicks));
        const durationSec = parsedMidi.totalDurationSec || parsedMidi.tickToSeconds(maxTick) || 60;
        const baseBpm = Math.round((parsedMidi.tempos?.[0]?.bpm || 120) * 10) / 10;
        const hasAudio = !!(audioManager && audioManager.getPrimaryAudioBuffer && audioManager.getPrimaryAudioBuffer());

        // 1. Calcular mapa de energia y estructura real por compas (MIDI + Audio RMS + Voz + Bateria)
        const energyMap = this.computeMeasureEnergyMap(parsedMidi, generatedCharts, vocalNotes, audioManager, totalMeasures);
        const structureResult = this.detectSongStructure(energyMap, parsedMidi);
        const detectedStyle = this.detectMusicalStyle(parsedMidi, generatedCharts, baseBpm);

        const findings = [];
        let deductions = 0;

        const addFinding = (item) => {
            if (item.severity === 'critical') deductions += (item.penalty || 14);
            else if (item.severity === 'warn') deductions += (item.penalty || 7);
            findings.push(item);
        };

        // ==================== A. INICIO, LEAD-IN Y SINCRONIZACION AUDIO/MIDI ====================
        const firstNoteTick = parsedMidi.getFirstNoteTick ? parsedMidi.getFirstNoteTick() : 0;
        const firstNoteSec = parsedMidi.tickToSeconds(firstNoteTick);
        if (firstNoteSec < 1.25 && firstNoteTick < measureTicks) {
            addFinding({
                id: 'lead_in_short',
                category: 'Sincronizacion',
                severity: 'warn',
                penalty: 7,
                title: `Inicio muy brusco (1a nota en ${firstNoteSec.toFixed(2)}s)`,
                detail: 'En Clone Hero y YARG se recomienda dejar al menos 1 compas de respiro (~2s) antes de la primera nota para que el jugador se prepare.',
                canFix: true,
                fixAction: 'add_lead_in',
                fixLabel: 'Agregar 1 Compas de Respiro',
                payload: { deltaTicks: measureTicks - firstNoteTick }
            });
        } else {
            addFinding({
                id: 'lead_in_ok',
                category: 'Sincronizacion',
                severity: 'good',
                title: `Margen de entrada comodo (${firstNoteSec.toFixed(2)}s)`,
                detail: 'La cancion ofrece buen margen antes de la primera nota jugable.',
                canFix: false
            });
        }

        // Verificar silencio inicial de audio vs Offset actual
        if (hasAudio) {
            const detectedOnsetMs = audioManager.detectAudioOnsetMs ? audioManager.detectAudioOnsetMs() : null;
            const curOffsetMs = audioManager.offsetMs || 0;
            if (detectedOnsetMs !== null && Math.abs(detectedOnsetMs - curOffsetMs) >= 35) {
                addFinding({
                    id: 'audio_offset_mismatch',
                    category: 'Sincronizacion',
                    severity: 'critical',
                    penalty: 12,
                    title: `Desfase de silencio en el audio (${curOffsetMs} ms vs ${detectedOnsetMs} ms)`,
                    detail: `El audio cargado comienza a sonar en ${detectedOnsetMs} ms, pero el Offset actual es ${curOffsetMs} ms. Ajustarlo alinea las notas con el sonido real.`,
                    canFix: true,
                    fixAction: 'apply_audio_offset',
                    fixLabel: `Calibrar a ${detectedOnsetMs} ms`,
                    payload: { offsetMs: detectedOnsetMs }
                });
            }

            // Verificar si el BPM del MIDI es ~2x o ~0.5x respecto al BPM estimado del audio
            const audioBpm = audioManager.estimateAudioBpm ? audioManager.estimateAudioBpm() : null;
            if (audioBpm && baseBpm > 0) {
                const ratio = baseBpm / audioBpm;
                if (ratio >= 1.82 && ratio <= 2.18 && baseBpm >= 170) {
                    addFinding({
                        id: 'bpm_double_detected',
                        category: 'Tempo',
                        severity: 'warn',
                        penalty: 9,
                        title: `BPM posiblemente duplicado (${baseBpm} BPM vs ~${audioBpm} BPM en audio)`,
                        detail: 'Muchos MIDIs vienen a doble velocidad. Dividir el BPM a 0.5x hace los compases y el Star Power mucho mas naturales.',
                        canFix: true,
                        fixAction: 'scale_bpm',
                        fixLabel: `Ajustar a ${(baseBpm / 2).toFixed(1)} BPM (0.5x)`,
                        payload: { factor: 0.5 }
                    });
                } else if (ratio >= 0.44 && ratio <= 0.56 && baseBpm <= 82) {
                    addFinding({
                        id: 'bpm_half_detected',
                        category: 'Tempo',
                        severity: 'warn',
                        penalty: 9,
                        title: `BPM posiblemente a mitad de velocidad (${baseBpm} BPM vs ~${audioBpm} BPM en audio)`,
                        detail: 'Duplicar el BPM a 2x mejora la velocidad de lectura de la autopista y la rejilla ritmica.',
                        canFix: true,
                        fixAction: 'scale_bpm',
                        fixLabel: `Ajustar a ${(baseBpm * 2).toFixed(1)} BPM (2x)`,
                        payload: { factor: 2.0 }
                    });
                }
            }
        } else {
            // Sin audio: detectar BPM extremo tipico de MIDI mal exportado
            if (baseBpm >= 215) {
                addFinding({
                    id: 'bpm_extreme_high',
                    category: 'Tempo',
                    severity: 'warn',
                    penalty: 6,
                    title: `Tempo muy alto detectado (${baseBpm} BPM)`,
                    detail: 'Si la cancion no es Speed Metal, probablemente el MIDI fue grabado a doble tempo. Puedes bajarlo a 0.5x en 1 clic.',
                    canFix: true,
                    fixAction: 'scale_bpm',
                    fixLabel: `Probar 0.5x (${(baseBpm / 2).toFixed(1)} BPM)`,
                    payload: { factor: 0.5 }
                });
            } else if (baseBpm > 0 && baseBpm <= 58) {
                addFinding({
                    id: 'bpm_extreme_low',
                    category: 'Tempo',
                    severity: 'warn',
                    penalty: 6,
                    title: `Tempo muy bajo detectado (${baseBpm} BPM)`,
                    detail: 'Con un BPM menor a 60 las notas pasan demasiado apretadas. Duplicarlo a 2x suele mejorar mucho la lectura.',
                    canFix: true,
                    fixAction: 'scale_bpm',
                    fixLabel: `Probar 2x (${(baseBpm * 2).toFixed(1)} BPM)`,
                    payload: { factor: 2.0 }
                });
            }
        }

        // ==================== B. ESTRUCTURA INTELIGENTE Y PREVIEW START ====================
        const currentSig = (sections || []).map(s => `${s.tick}:${(s.name || '').trim().toLowerCase()}`).join('|');
        const suggestedSig = structureResult.suggestedSections.map(s => `${s.tick}:${s.name.toLowerCase()}`).join('|');
        const alreadyMatchesSuggested = currentSig === suggestedSig;
        const needsSmartSections = structureResult.suggestedSections.length >= 3 &&
            !alreadyMatchesSuggested &&
            (!sections || sections.length < 3 || sections.every(s => /^(intro|section|part|verse 1|chorus 1|outro)$/i.test((s.name || '').trim())));

        if (needsSmartSections) {
            const namesPreview = structureResult.suggestedSections.slice(0, 5).map(s => s.name).join(' -> ');
            addFinding({
                id: 'smart_sections',
                category: 'Estructura',
                severity: 'warn',
                penalty: 6,
                title: `Secciones automaticas detectadas (${structureResult.suggestedSections.length} bloques)`,
                detail: `Analisis de energia y voz detecto: ${namesPreview}${structureResult.suggestedSections.length > 5 ? '...' : ''}. Mejora el modo Practica del juego.`,
                canFix: true,
                fixAction: 'apply_smart_sections',
                fixLabel: 'Aplicar Secciones Inteligentes',
                payload: { sections: structureResult.suggestedSections }
            });
        } else if (sections && sections.length >= 3) {
            addFinding({
                id: 'sections_ok',
                category: 'Estructura',
                severity: 'good',
                title: `Estructura de secciones lista (${sections.length} bloques)`,
                detail: `Secciones configuradas: ${sections.slice(0, 5).map(s => s.name).join(' -> ')}${sections.length > 5 ? '...' : ''}.`,
                canFix: false
            });
        }

        // Preview Start optimo en el estribillo mas energetico
        const currentPreviewMs = parseInt(metadata.previewStart || '15000', 10);
        const bestPreviewMs = Math.round(structureResult.peakChorusSec * 1000);
        if (bestPreviewMs > 0 && Math.abs(bestPreviewMs - currentPreviewMs) >= 3500) {
            addFinding({
                id: 'smart_preview_start',
                category: 'Metadatos',
                severity: 'warn',
                penalty: 4,
                title: `Vista previa del menu fuera del estribillo (${(currentPreviewMs / 1000).toFixed(1)}s vs ${(bestPreviewMs / 1000).toFixed(1)}s)`,
                detail: `El pico mas reconocible de la cancion (Chorus) inicia en ${(bestPreviewMs / 1000).toFixed(1)}s. Ajustar preview_start_time hace que suene la mejor parte al elegir la cancion.`,
                canFix: true,
                fixAction: 'set_preview_start',
                fixLabel: `Fijar Preview en ${(bestPreviewMs / 1000).toFixed(1)}s`,
                payload: { previewMs: bestPreviewMs }
            });
        }

        // ==================== C. ERGONOMIA DE TRASTES, SUSTAINS, BATERIA Y STAR POWER ====================
        let stretchCount = 0;
        let sustainCollisions = 0;
        let impossibleDrumTicks = 0;
        let missingSpInsts = 0;
        let poorSpInsts = 0;
        let missingDiffInsts = 0;
        let badLowerDiffRules = 0;

        Object.entries(generatedCharts).forEach(([instKey, diffsObj]) => {
            const instDef = CharterEngine.INSTRUMENTS[instKey];
            if (!instDef || instDef.category === 'vocals') return;

            const isDrums = instDef.category === 'drums';
            const expert = diffsObj.Expert;
            if (expert && expert.notes && expert.notes.length > 0) {
                // Checar dificultades faltantes
                const hasH = diffsObj.Hard && diffsObj.Hard.notes && diffsObj.Hard.notes.length > 0;
                const hasM = diffsObj.Medium && diffsObj.Medium.notes && diffsObj.Medium.notes.length > 0;
                const hasE = diffsObj.Easy && diffsObj.Easy.notes && diffsObj.Easy.notes.length > 0;
                if (!hasH || !hasM || !hasE) missingDiffInsts++;

                // Checar reglas CSC en Medium y Easy
                if (!isDrums) {
                    if (hasM && diffsObj.Medium.notes.some(n => n.fret !== 7 && n.fret > 3)) badLowerDiffRules++;
                    if (hasE && diffsObj.Easy.notes.some(n => n.fret !== 7 && n.fret > 2)) badLowerDiffRules++;
                }

                // Star Power en silencios o ausente
                const spList = expert.starPower || [];
                if (spList.length === 0 && expert.notes.length >= 24) {
                    missingSpInsts++;
                } else if (spList.length > 0) {
                    const emptySp = spList.filter(sp => {
                        const inside = expert.notes.filter(n => n.tick >= sp.tick && n.tick < sp.tick + sp.lengthTicks).length;
                        return inside < 2;
                    }).length;
                    if (emptySp > 0) poorSpInsts++;
                }
            }

            // Analizar notas en todas las dificultades existentes
            Object.entries(diffsObj).forEach(([diffName, td]) => {
                if (!td || !td.notes || !td.notes.length) return;
                const byTick = new Map();
                td.notes.forEach(n => {
                    if (!byTick.has(n.tick)) byTick.set(n.tick, []);
                    byTick.get(n.tick).push(n);
                });

                const ticks = Array.from(byTick.keys()).sort((a, b) => a - b);
                for (let i = 0; i < ticks.length; i++) {
                    const chord = byTick.get(ticks[i]);
                    if (isDrums) {
                        const hands = chord.filter(n => n.fret !== 0 && n.rawChartFret !== 32);
                        if (hands.length > 2) impossibleDrumTicks++;
                    } else {
                        const frets = chord.map(n => n.fret);
                        if (frets.includes(0) && frets.includes(4)) stretchCount++;
                    }

                    // Colision de sustain (< 62ms antes de la siguiente nota)
                    if (!isDrums && i + 1 < ticks.length) {
                        const nextSec = parsedMidi.tickToSeconds(ticks[i + 1]);
                        chord.forEach(n => {
                            if (n.sustainSec > 0 && (n.timeSec + n.sustainSec) > (nextSec - 0.062)) {
                                sustainCollisions++;
                            }
                        });
                    }
                }
            });
        });

        if (missingDiffInsts > 0 || badLowerDiffRules > 0) {
            addFinding({
                id: 'difficulty_cascade_repair',
                category: 'Dificultades',
                severity: 'critical',
                penalty: 14,
                title: missingDiffInsts > 0
                    ? `${missingDiffInsts} instrumento(s) sin todas las dificultades (H/M/E)`
                    : `Reglas de trastes incumplidas en Medium/Easy (${badLowerDiffRules} pista(s))`,
                detail: 'Regenera Hard (5 trastes sin 3-notas), Medium (solo 4 trastes sin Naranja) y Easy (3 trastes sin acordes) en cascada real desde Expert.',
                canFix: true,
                fixAction: 'repair_difficulties',
                fixLabel: 'Reparar Cascada E / M / H'
            });
        } else if (Object.keys(generatedCharts).length > 0) {
            addFinding({
                id: 'difficulty_cascade_ok',
                category: 'Dificultades',
                severity: 'good',
                title: 'Cascada de dificultades E / M / H / X balanceada',
                detail: 'Todos los instrumentos respetan limites de trastes, acordes y densidad progresiva.',
                canFix: false
            });
        }

        if (stretchCount > 0 || impossibleDrumTicks > 0) {
            const parts = [];
            if (stretchCount > 0) parts.push(`${stretchCount} acordes con estiramiento Verde+Naranja (G+O)`);
            if (impossibleDrumTicks > 0) parts.push(`${impossibleDrumTicks} golpes de bateria con 3+ pads a la vez`);
            addFinding({
                id: 'ergonomics_fix',
                category: 'Ergonomia',
                severity: 'critical',
                penalty: 12,
                title: `Patrones incomodos detectados (${stretchCount + impossibleDrumTicks})`,
                detail: `Se encontraron ${parts.join(' y ')}. Corregirlos hace el chart mucho mas comodo y natural al jugar.`,
                canFix: true,
                fixAction: 'fix_ergonomics',
                fixLabel: 'Corregir Ergonomia Automaticamente'
            });
        } else if (Object.keys(generatedCharts).length > 0) {
            addFinding({
                id: 'ergonomics_ok',
                category: 'Ergonomia',
                severity: 'good',
                title: 'Ergonomia limpia (0 estiramientos G+O y bateria a 2 manos)',
                detail: 'No se detectaron acordes imposibles ni golpes simultaneos de mas de 2 baquetas.',
                canFix: false
            });
        }

        if (sustainCollisions > 0) {
            addFinding({
                id: 'sustain_collisions',
                category: 'Pulido',
                severity: 'warn',
                penalty: 7,
                title: `${sustainCollisions} colision(es) de sustain (< 65ms)`,
                detail: 'Recortar la cola de notas sostenidas a 70ms antes de la siguiente nota evita errores visuales y cortes bruscos en Clone Hero y YARG.',
                canFix: true,
                fixAction: 'fix_sustains',
                fixLabel: 'Recortar Sustains a 70ms'
            });
        }

        if (missingSpInsts > 0 || poorSpInsts > 0) {
            addFinding({
                id: 'smart_star_power',
                category: 'Jugabilidad',
                severity: 'warn',
                penalty: 6,
                title: missingSpInsts > 0
                    ? `${missingSpInsts} instrumento(s) sin frases de Star Power`
                    : `Star Power en compases con pocas notas (${poorSpInsts} pista(s))`,
                detail: 'Coloca frases de Star Power automaticamente en los compases de mayor actividad musical (evitando silencios y el cierre final).',
                canFix: true,
                fixAction: 'optimize_star_power',
                fixLabel: 'Optimizar Star Power por Energia'
            });
        }

        // ==================== D. DIAGNOSTICO INTELIGENTE DE VOCALES (YARG / RBN) ====================
        if (vocalNotes.length > 0) {
            let vocalOverlaps = 0;
            let missingWhistleDividers = 0;
            let microVibratoNotes = 0;
            const shortThresh = Math.round(res / 4);

            for (let i = 0; i < vocalNotes.length; i++) {
                const cur = vocalNotes[i];
                const prev = i > 0 ? vocalNotes[i - 1] : null;
                if (prev) {
                    if (prev.tick + prev.durationTicks > cur.tick - Math.round(res / 32)) {
                        vocalOverlaps++;
                    }
                    if (cur.durationTicks <= shortThresh && prev.durationTicks <= shortThresh * 2 &&
                        Math.abs(cur.pitch - prev.pitch) <= 1 && (cur.tick - (prev.tick + prev.durationTicks)) <= Math.round(res / 8)) {
                        microVibratoNotes++;
                    }
                    if ((cur.isWhistle || cur.pitch >= 82) && cur.phraseIdx !== prev.phraseIdx && !prev.hasRangeDivider && prev.pitch < 76) {
                        missingWhistleDividers++;
                    }
                }
            }

            if (vocalOverlaps > 0 || missingWhistleDividers > 0 || microVibratoNotes >= 3) {
                const vParts = [];
                if (vocalOverlaps > 0) vParts.push(`${vocalOverlaps} tubos solapados`);
                if (microVibratoNotes >= 3) vParts.push(`${microVibratoNotes} micro-vibratos ruidosos`);
                if (missingWhistleDividers > 0) vParts.push(`${missingWhistleDividers} cambios a Whistle sin divisor %`);
                addFinding({
                    id: 'vocal_polish',
                    category: 'Vocales',
                    severity: 'warn',
                    penalty: 8,
                    title: `Vocales mejorables para YARG / RBN (${vParts.length} puntos)`,
                    detail: `Detectado: ${vParts.join(', ')}. Limpiar huecos de slide, suavizar micro-vibrato e insertar divisores % mejora drasticamente la precision vocal.`,
                    canFix: true,
                    fixAction: 'polish_vocals',
                    fixLabel: 'Pulir Vocales (Estandar RBN)'
                });
            } else {
                addFinding({
                    id: 'vocal_ok',
                    category: 'Vocales',
                    severity: 'good',
                    title: `Pista vocal limpia (${vocalNotes.length} tubos verificados)`,
                    detail: 'Sin solapamientos de tubos ni saltos de rango sin divisor.',
                    canFix: false
                });
            }
        }

        // ==================== E. PERFIL OPTIMO RECOMENDADO POR ESTILO (SOLO MODO MIDI) ====================
        if (projectMode === 'midi' && detectedStyle.recommendedPreset) {
            const presetDef = CharterEngine.PRESETS[detectedStyle.recommendedPreset];
            if (presetDef) {
                addFinding({
                    id: 'style_profile_rec',
                    category: 'Estilo',
                    severity: 'good',
                    title: `Estilo musical detectado: ${detectedStyle.label}`,
                    detail: `${detectedStyle.reason}. Perfil recomendado: ${presetDef.name}.`,
                    canFix: true,
                    fixAction: 'apply_style_preset',
                    fixLabel: `Aplicar Perfil ${detectedStyle.shortPreset}`,
                    payload: { presetKey: detectedStyle.recommendedPreset }
                });
            }
        }

        // Ordenar: criticos primero, luego advertencias, luego optimos
        const order = { critical: 0, warn: 1, good: 2 };
        findings.sort((a, b) => (order[a.severity] ?? 2) - (order[b.severity] ?? 2));

        const score = Math.max(15, Math.min(100, Math.round(100 - deductions)));
        const grade = score >= 90 ? 'Listo para Jugar'
            : (score >= 75 ? 'Buen Nivel' : (score >= 55 ? 'Mejorable' : 'Requiere Ajustes'));

        return {
            score,
            grade,
            summary: {
                style: detectedStyle.label,
                bpm: baseBpm,
                durationSec,
                measureCount: totalMeasures,
                peakChorusSec: structureResult.peakChorusSec,
                detectedSectionsCount: structureResult.suggestedSections.length,
                hasAudio
            },
            energyMap,
            suggestedSections: structureResult.suggestedSections,
            findings
        };
    }

    /**
     * Calcula energia por compas combinando densidad de instrumentos, bateria, voz y picos del audio
     */
    static computeMeasureEnergyMap(parsedMidi, generatedCharts, vocalNotes, audioManager, totalMeasures) {
        const res = parsedMidi.resolution || 480;
        const measureTicks = res * 4;
        const peaks = audioManager && audioManager.waveformPeaks ? audioManager.waveformPeaks : null;
        const audioDur = audioManager ? (audioManager.durationSec || 0) : 0;
        const offsetSec = audioManager ? ((audioManager.offsetMs || 0) / 1000) : 0;

        const map = [];
        for (let m = 0; m < totalMeasures; m++) {
            const startTick = m * measureTicks;
            const endTick = startTick + measureTicks;
            const startSec = parsedMidi.tickToSeconds(startTick);
            const endSec = parsedMidi.tickToSeconds(endTick);

            let instNoteCount = 0;
            let drumCount = 0;
            let leadCount = 0;

            Object.entries(generatedCharts).forEach(([instKey, diffsObj]) => {
                const td = diffsObj.Expert || diffsObj.Hard || diffsObj.Medium || diffsObj.Easy;
                if (!td || !td.notes) return;
                let cnt = 0;
                for (let i = 0; i < td.notes.length; i++) {
                    const t = td.notes[i].tick;
                    if (t >= startTick && t < endTick) cnt++;
                }
                instNoteCount += cnt;
                if (instKey === 'drums') drumCount += cnt;
                if (instKey === 'guitar' || instKey === 'keys') leadCount += cnt;
            });

            let vocalCount = 0;
            for (let i = 0; i < vocalNotes.length; i++) {
                const t = vocalNotes[i].tick;
                if (t >= startTick && t < endTick) vocalCount++;
            }

            let audioRms = 0;
            if (peaks && peaks.length > 0 && audioDur > 0) {
                const sIdx = Math.max(0, Math.floor(((startSec + offsetSec) / audioDur) * peaks.length));
                const eIdx = Math.min(peaks.length - 1, Math.ceil(((endSec + offsetSec) / audioDur) * peaks.length));
                let sum = 0, n = 0;
                for (let k = sIdx; k <= eIdx; k++) { sum += peaks[k] || 0; n++; }
                audioRms = n > 0 ? sum / n : 0;
            }

            map.push({
                measure: m,
                startTick,
                startSec,
                instNoteCount,
                drumCount,
                leadCount,
                vocalCount,
                audioRms,
                energy: 0,
                role: 'Verse'
            });
        }

        const maxInst = Math.max(1, ...map.map(x => x.instNoteCount));
        const maxVoc = Math.max(1, ...map.map(x => x.vocalCount));
        const maxRms = Math.max(0.01, ...map.map(x => x.audioRms));

        map.forEach(m => {
            const eInst = m.instNoteCount / maxInst;
            const eVoc = m.vocalCount / maxVoc;
            const eAud = peaks ? (m.audioRms / maxRms) : eInst;
            m.energy = Math.min(1, eInst * 0.52 + eAud * 0.28 + eVoc * 0.20);
        });

        return map;
    }

    /**
     * Agrupa compases en bloques de 4/8 para detectar Intro, Verse, Chorus, Solo y Outro
     */
    static detectSongStructure(energyMap, parsedMidi) {
        if (!energyMap || energyMap.length === 0) {
            return { suggestedSections: [{ tick: 0, name: 'Intro' }], peakChorusSec: 15 };
        }

        const totalM = energyMap.length;
        const blockSize = totalM >= 40 ? 8 : 4;
        const blocks = [];

        for (let m = 0; m < totalM; m += blockSize) {
            const slice = energyMap.slice(m, Math.min(totalM, m + blockSize));
            const avgEnergy = slice.reduce((a, x) => a + x.energy, 0) / Math.max(1, slice.length);
            const avgVoc = slice.reduce((a, x) => a + x.vocalCount, 0) / Math.max(1, slice.length);
            const avgLead = slice.reduce((a, x) => a + x.leadCount, 0) / Math.max(1, slice.length);
            const avgInst = slice.reduce((a, x) => a + x.instNoteCount, 0) / Math.max(1, slice.length);
            blocks.push({
                startMeasure: m,
                startTick: slice[0].startTick,
                startSec: slice[0].startSec,
                avgEnergy,
                avgVoc,
                avgLead,
                avgInst
            });
        }

        const meanEnergy = blocks.reduce((a, b) => a + b.avgEnergy, 0) / Math.max(1, blocks.length);
        const meanLead = blocks.reduce((a, b) => a + b.avgLead, 0) / Math.max(1, blocks.length);

        let verseNum = 0;
        let chorusNum = 0;
        let soloNum = 0;
        let bridgeNum = 0;
        let peakChorusBlock = null;

        const sections = [];
        let lastRoleBase = '';

        blocks.forEach((b, idx) => {
            let roleBase = 'Verse';
            let label = 'Verse';

            if (idx === 0 && (b.avgVoc < 0.8 || b.avgEnergy < meanEnergy * 0.92)) {
                roleBase = 'Intro';
                label = 'Intro';
            } else if (idx === blocks.length - 1 && (b.avgEnergy < meanEnergy * 0.9 || b.avgInst < 4)) {
                roleBase = 'Outro';
                label = 'Outro';
            } else if (b.avgVoc < 0.5 && b.avgLead > meanLead * 1.18 && idx > 0 && idx < blocks.length - 1) {
                roleBase = 'Solo';
                soloNum++;
                label = soloNum > 1 ? `Guitar Solo ${soloNum}` : 'Guitar Solo';
            } else if (b.avgEnergy >= meanEnergy * 1.08) {
                roleBase = 'Chorus';
                if (lastRoleBase !== 'Chorus') {
                    chorusNum++;
                    label = `Chorus ${chorusNum}`;
                } else {
                    label = null; // Continuacion del mismo estribillo
                }
                if (!peakChorusBlock || b.avgEnergy > peakChorusBlock.avgEnergy) {
                    peakChorusBlock = b;
                }
            } else if (chorusNum >= 2 && idx >= Math.floor(blocks.length * 0.55) && lastRoleBase !== 'Bridge' && bridgeNum === 0) {
                roleBase = 'Bridge';
                bridgeNum++;
                label = 'Bridge';
            } else {
                roleBase = 'Verse';
                if (lastRoleBase !== 'Verse') {
                    verseNum++;
                    label = `Verse ${verseNum}`;
                } else {
                    label = null;
                }
            }

            // Etiquetar los compases en energyMap para el grafico visual
            for (let k = b.startMeasure; k < Math.min(totalM, b.startMeasure + blockSize); k++) {
                energyMap[k].role = roleBase;
            }

            if (label) {
                sections.push({ tick: b.startTick, name: label });
                lastRoleBase = roleBase;
            }
        });

        if (sections.length === 0) sections.push({ tick: 0, name: 'Intro' });
        else if (sections[0].tick > 0) sections.unshift({ tick: 0, name: 'Intro' });

        const bestChorus = peakChorusBlock || blocks[Math.min(blocks.length - 1, Math.floor(blocks.length * 0.3))] || blocks[0];
        const peakChorusSec = bestChorus ? bestChorus.startSec : 15;

        return { suggestedSections: sections, peakChorusSec };
    }

    /**
     * Detecta estilo musical segun BPM, densidad, acordes y doble pedal
     */
    static detectMusicalStyle(parsedMidi, generatedCharts, bpm) {
        const gtr = generatedCharts.guitar?.Expert || generatedCharts.keys?.Expert || generatedCharts.rhythm?.Expert;
        const gtrStats = CharterEngine.computeTrackStats(gtr);
        const drums = generatedCharts.drums?.Expert;
        const drumStats = CharterEngine.computeTrackStats(drums);

        if (bpm >= 152 || gtrStats.peakNps >= 10 || drumStats.avgNps >= 7.5) {
            return {
                label: 'Metal / Alta Energia',
                shortPreset: 'Metal',
                recommendedPreset: 'metal_shred',
                reason: `Tempo rapido (${bpm} BPM) o picos intensos (${gtrStats.peakNps} NPS)`
            };
        }
        if (gtrStats.chordsCount >= 35 && bpm >= 108) {
            return {
                label: 'Rock / Alternativo',
                shortPreset: 'Rock',
                recommendedPreset: 'rock_classic',
                reason: `Fuerte presencia de acordes (${gtrStats.chordsCount}) y pulso rock (${bpm} BPM)`
            };
        }
        if (bpm <= 96 && gtrStats.avgNps <= 2.6) {
            return {
                label: 'Balada / Pop Melodico',
                shortPreset: 'Pop',
                recommendedPreset: 'pop_melodic',
                reason: `Ritmo expresivo (${bpm} BPM) centrado en melodia y voz`
            };
        }
        return {
            label: 'Pop / Synth Balanceado',
            shortPreset: 'Balanceado',
            recommendedPreset: 'balanced',
            reason: `Densidad equilibrada (${gtrStats.avgNps} NPS a ${bpm} BPM)`
        };
    }

    /**
     * Aplica una mejora especifica sobre el proyecto (mutacion limpia reversible con HistoryManager)
     */
    static applyFix(finding, ctx) {
        if (!finding || !finding.canFix) return { applied: false, message: '' };
        const { parsedMidi, generatedCharts, vocalNotes, audioManager, tuning = {} } = ctx;
        const res = parsedMidi.resolution || 480;

        switch (finding.fixAction) {
            case 'add_lead_in': {
                const delta = Math.max(res * 2, finding.payload?.deltaTicks || res * 4);
                const actual = parsedMidi.shiftAllTicks(delta);
                CharterEngine.shiftAndRefreshCharts(parsedMidi, generatedCharts, actual);
                vocalNotes.forEach(vn => { vn.tick = Math.max(0, vn.tick + actual); });
                ctx.sections.forEach(s => { if (s.tick > 0 || actual > 0) s.tick = Math.max(0, s.tick + actual); });
                return { applied: true, refreshTimeline: true, message: 'Se agrego 1 compas de respiro al inicio.' };
            }

            case 'apply_audio_offset': {
                const ms = finding.payload?.offsetMs || 0;
                if (ctx.setGlobalOffsetMs) ctx.setGlobalOffsetMs(ms);
                return { applied: true, message: `Offset del audio calibrado a ${ms} ms.` };
            }

            case 'scale_bpm': {
                const factor = finding.payload?.factor || 1;
                parsedMidi.tempos.forEach(t => {
                    t.bpm = Math.max(25, Math.min(360, Math.round(t.bpm * factor * 10) / 10));
                });
                parsedMidi.rebuildTempoMap();
                CharterEngine.shiftAndRefreshCharts(parsedMidi, generatedCharts, 0);
                return { applied: true, refreshTimeline: true, message: `Tempos ajustados x${factor}.` };
            }

            case 'apply_smart_sections': {
                const nextSecs = finding.payload?.sections || [];
                ctx.sections.length = 0;
                nextSecs.forEach(s => ctx.sections.push({ ...s }));
                return { applied: true, refreshSections: true, message: `${nextSecs.length} secciones inteligentes aplicadas.` };
            }

            case 'set_preview_start': {
                const ms = finding.payload?.previewMs || 15000;
                if (ctx.setPreviewStartMs) ctx.setPreviewStartMs(ms);
                return { applied: true, message: `Preview Start fijado en ${(ms / 1000).toFixed(1)}s (estribillo).` };
            }

            case 'repair_difficulties': {
                const created = CharterEngine.generateMissingLowerDifficulties(parsedMidi, generatedCharts, true, tuning);
                ChartValidator.validateAndRepair(generatedCharts, res);
                return { applied: true, refreshCharts: true, message: `Cascada E / M / H reparada (${created} pistas).` };
            }

            case 'fix_ergonomics': {
                let fixed = 0;
                Object.entries(generatedCharts).forEach(([instKey, diffsObj]) => {
                    const isDrums = CharterEngine.INSTRUMENTS[instKey]?.category === 'drums';
                    Object.values(diffsObj).forEach(td => {
                        if (!td || !td.notes) return;
                        const byTick = new Map();
                        td.notes.forEach(n => {
                            if (!byTick.has(n.tick)) byTick.set(n.tick, []);
                            byTick.get(n.tick).push(n);
                        });
                        const rebuilt = [];
                        Array.from(byTick.keys()).sort((a, b) => a - b).forEach(t => {
                            const chord = byTick.get(t);
                            if (isDrums) {
                                const kicks = chord.filter(n => n.fret === 0 || n.rawChartFret === 32);
                                const hands = chord.filter(n => n.fret !== 0 && n.rawChartFret !== 32);
                                if (kicks.length) rebuilt.push(kicks[0]);
                                if (hands.length > 2) {
                                    hands.sort((a, b) => (b.fret === 1 ? 5 : 2) - (a.fret === 1 ? 5 : 2));
                                    fixed += (hands.length - 2);
                                    rebuilt.push(...hands.slice(0, 2));
                                } else {
                                    rebuilt.push(...hands);
                                }
                            } else {
                                const frets = chord.map(n => n.fret);
                                if (frets.includes(0) && frets.includes(4)) {
                                    const maxF = 5;
                                    const norm = CharterEngine.normalizeChordFrets(frets, maxF, true);
                                    norm.forEach((f, idx) => {
                                        const base = chord[Math.min(idx, chord.length - 1)];
                                        rebuilt.push({ ...base, fret: f, rawChartFret: f });
                                    });
                                    fixed++;
                                } else {
                                    rebuilt.push(...chord);
                                }
                            }
                        });
                        td.notes = rebuilt;
                    });
                });
                ChartValidator.validateAndRepair(generatedCharts, res);
                return { applied: true, refreshCharts: true, message: `${fixed} patron(es) ergonomico(s) corregidos.` };
            }

            case 'fix_sustains': {
                const gapMs = parseInt(tuning.sustainGapMs || '70', 10);
                const cnt = CharterEngine.polishImportedCharts(parsedMidi, generatedCharts, parseInt(tuning.starPower || '16', 10), gapMs);
                return { applied: true, refreshCharts: true, message: `${cnt} sustains recortados limpiamente a ${gapMs}ms.` };
            }

            case 'optimize_star_power': {
                const measureTicks = res * 4;
                const totalM = Math.max(4, Math.ceil((parsedMidi.maxTick || measureTicks * 8) / measureTicks));
                const freshEnergy = this.computeMeasureEnergyMap(parsedMidi, generatedCharts, vocalNotes, audioManager, totalM);
                // Elegir compases de mayor energia espaciados al menos 6-8 compases, evitando los ultimos 2 compases
                const minGapMeasures = totalM >= 24 ? 8 : 5;
                const sortedByEnergy = freshEnergy
                    .filter(m => m.measure >= 2 && m.measure < totalM - 2 && m.instNoteCount >= 2)
                    .sort((a, b) => b.energy - a.energy);

                const chosenMeasures = [];
                for (const m of sortedByEnergy) {
                    if (chosenMeasures.every(cm => Math.abs(cm - m.measure) >= minGapMeasures)) {
                        chosenMeasures.push(m.measure);
                    }
                    if (chosenMeasures.length >= Math.max(2, Math.floor(totalM / 10))) break;
                }
                chosenMeasures.sort((a, b) => a - b);

                Object.entries(generatedCharts).forEach(([instKey, diffsObj]) => {
                    if (CharterEngine.INSTRUMENTS[instKey]?.category === 'vocals') return;
                    Object.values(diffsObj).forEach(td => {
                        if (!td || !td.notes || !td.notes.length) return;
                        td.starPower = chosenMeasures
                            .filter(mIdx => {
                                const inside = td.notes.filter(n => n.tick >= mIdx * measureTicks && n.tick < (mIdx + 1) * measureTicks).length;
                                return inside >= 2;
                            })
                            .map(mIdx => {
                                const st = mIdx * measureTicks;
                                return {
                                    tick: st,
                                    lengthTicks: measureTicks,
                                    timeSec: parsedMidi.tickToSeconds(st),
                                    endSec: parsedMidi.tickToSeconds(st + measureTicks)
                                };
                            });
                    });
                });
                return { applied: true, refreshCharts: true, message: `Star Power optimizado en ${chosenMeasures.length} picos de energia.` };
            }

            case 'polish_vocals': {
                if (!vocalNotes.length) return { applied: false, message: '' };
                const gapTicks = Math.max(8, Math.round(res / 16));
                const cleaned = LyricsAligner.smoothMicroVibrato(vocalNotes, res);
                cleaned.sort((a, b) => a.tick - b.tick);
                for (let i = 0; i < cleaned.length - 1; i++) {
                    const cur = cleaned[i];
                    const nxt = cleaned[i + 1];
                    if (cur.tick + cur.durationTicks > nxt.tick - gapTicks) {
                        cur.durationTicks = Math.max(Math.round(res / 16), nxt.tick - cur.tick - gapTicks);
                    }
                }
                LyricsAligner.recomputePhrasesAndDividers(cleaned, parsedMidi);
                vocalNotes.length = 0;
                cleaned.forEach(n => vocalNotes.push(n));
                return { applied: true, refreshVocals: true, message: 'Vocales pulidas (huecos limpios, micro-vibrato suavizado y divisores %).' };
            }

            case 'apply_style_preset': {
                const key = finding.payload?.presetKey;
                if (key && ctx.applyPresetByKey) ctx.applyPresetByKey(key);
                return { applied: true, refreshCharts: true, message: `Perfil optimo "${key}" aplicado.` };
            }

            default:
                return { applied: false, message: '' };
        }
    }
}

window.SongAnalyzer = SongAnalyzer;
