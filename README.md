# Chart-Lab

Estudio web y de linea de comandos para crear, importar, ajustar y validar charts multi-instrumento y vocales tonales para Clone Hero, YARG, Phase Shift, Moonscraper y Guitar Hero World Tour: Definitive Edition.

**Aplicacion web:** [https://ey-liam.github.io/Chart-Lab/](https://ey-liam.github.io/Chart-Lab/)

---

## Proposito del Proyecto

**Chart-Lab** es un entorno estilo estudio DAW desarrollado desde cero por **Ey-Liam** con un enfoque practico y educativo. Permite tanto crear charts desde archivos MIDI como **importar charts ya hechos** (`.chart`, `notes.mid`, `song.ini`, `.zip` o carpetas completas de `Songs/`) para ajustarlos, generar dificultades faltantes, calibrar tempos y editar vocales sin la complejidad de editores dedicados.

---

## Que Puedes Hacer

* **Centro de Inicio y Guia Integrada:** Pantalla de bienvenida con acceso directo para crear desde MIDI, importar un chart existente o cargar la cancion demo, junto a una sala de **Guia** paso a paso integrada en la aplicacion.
* **Importar y Editar Charts Existentes:** Abre cualquier `notes.chart`, `notes.mid`, `song.ini`, paquete `.zip` o carpeta completa de Clone Hero / YARG preservando sus notas, vocales, portada y stems. Genera automaticamente dificultades inferiores (`Hard`, `Medium`, `Easy`) desde `Expert`, recorta sustains a 70 ms y regenera Star Power.
* **Crear desde MIDI con Sugerencias Inteligentes:** Analiza programas General MIDI (GM), rango tonal, polifonia y pitch bends para sugerir el instrumento ideal por pista y combinar multiples pistas en un mismo instrumento.
* **Estudio Multi-Pista y Ajuste Fino MIDI:** Visualiza 1 pista o hasta **4 autopistas 3D simultaneas** con barra vocal superior, haz clic directo en cualquier nota 3D para editar traste (`1-5`), HOPO, Tap o Sustain, ajusta cuantizacion MIDI, salto de trastes, filtro de notas fantasma, rango MIDI y desfase por pista, y compara en vivo la progresion real en cascada `Easy / Medium / Hard / Expert`.
* **Estudio Vocal Pro con Editor Visual de Frases:** Vista previa Karaoke en vivo estilo YARG / Rock Band con barrido progresivo, **tarjetas visuales por frase** con chips editables por silaba, Piano Roll arrastrable sobre la onda de audio, ajuste fino `-25ms/+25ms`, slides (`+`), whistle notes (`%`), vibrato, talkies (`#`/`^`), `.lrc` y Tap-Sync.
* **Analizador Inteligente de Cancion (Auto-Mejoras):** Evalua la calidad jugable (`0-100`), dibuja un mapa visual de energia y estructura (`Intro / Verse / Chorus / Solo / Outro`), detecta el mejor `Preview Start` en el estribillo, verifica offset/BPM (`0.5x`/`2x`), ergonomia de trastes y 2 baquetas, cascada de dificultades, Star Power en picos de energia y limpieza vocal RBN, permitiendo aplicar mejoras individuales o todas en 1 clic (reversibles con `Ctrl+Z`).
* **Historial Deshacer / Rehacer y Portapapeles:** Soporte completo de `Ctrl+Z`, `Ctrl+Y`, `Ctrl+C`, `Ctrl+V`, `Ctrl+D` y `Supr` (hasta 60 pasos) en notas 3D, vocales, frases, tempos y perfiles MIDI.
* **Multimedia, Video, Fondo, 15 Stems e Icono del Charter:** Carga hasta **15 stems oficiales** (`song`, `guitar`, `rhythm`, `bass`, `drums`, `drums_1..4`, `keys`, `vocals`, `vocals_1..2`, `crowd`, `preview`) con Mute/Solo sin sobrescrituras, sube `video.mp4/.webm` (`video_start_time`, `video_loop`), `background.png/.jpg` (o genera un fondo difuminado automatico desde la portada) y el icono `.png` del charter (`<icon>.png`), con vista previa en vivo detras del escenario 3D.
* **Autocompletado de Datos y Exportacion Dual:** Lee etiquetas ID3v2/portadas de `.mp3`, incluye buscador de catalogo musical y exporta paquetes `.zip` en formato dual (`notes.chart` + `notes.mid` con `PART VOCALS` + `song.ini` + portada, video, fondo e icono).

---

## Ejecucion Local y Motores Auxiliares

* **Servidor Web Local (Node.js):** Ejecuta `node server.js` y abre `http://localhost:3000`.
* **CLI en Python:** Ejecuta `python python/cli.py archivo.mid --name "Cancion" --artist "Artista" --out ./output`.
* **Motor Java:** Compila con `cd java && mvn clean package` y ejecuta `java -jar target/chart-lab-core.jar archivo.mid ./output`.
* **Componentes Unity (C# / ShaderLab):** Importa `unity_csharp/` en Unity.

---

## Autor y Licencia

Creado y desarrollado por **Ey-Liam**. Distribuido bajo la licencia MIT.

<br>
<sub><small>Nota: El codigo de este proyecto ha sido escrito desde cero por Ey-Liam. Conceptos e ideas inspirados en herramientas de la comunidad como midi-ch (EFHIII), LyricEditor (TheBoxyBear), PenguinChartEditor, Chart-Forge y documentacion tecnica de RBN/CSC.</small></sub>
