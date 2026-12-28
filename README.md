# Chart-Lab

Estudio web y de linea de comandos para analisis de archivos MIDI, generacion automatizada de charts multi-instrumento, edicion vocal avanzada (slides, whistle notes y vibrato) y empaquetado listo para jugar en Clone Hero, YARG, Phase Shift, Moonscraper y Guitar Hero World Tour: Definitive Edition.

**Aplicacion web:** [https://ey-liam.github.io/Chart-Lab/](https://ey-liam.github.io/Chart-Lab/)

---

## Proposito del Proyecto

**Chart-Lab** es un entorno interactivo desarrollado desde cero por **Ey-Liam** con un enfoque practico y educativo. Su objetivo es ayudar a usuarios principiantes y jugadores casuales a crear sus propios charts a partir de archivos MIDI de forma rapida e intuitiva, comprendiendo en el proceso como funcionan los tempos, trastes, dificultades, vocales tonales y archivos `.chart` / `notes.mid` / `song.ini` sin la barrera tecnica de los editores profesionales dedicados.

---

## Que Puedes Hacer

* **Piloto Automatico y Sugeridor Inteligente de Pistas MIDI:** Analiza programas General MIDI (GM), rango tonal, polifonia y pitch bends para sugerir automaticamente el instrumento ideal de cada pista y combinar multiples pistas en un mismo instrumento.
* **Generacion Automatica de 4 Dificultades:** Crea Expert, Hard, Medium y Easy (Guitarra 5/6 trastes GHL, Bajo, Ritmica, Coop, Pro Drums con platillos y doble pedal, Teclados, Vocales y Dance) aplicando reducciones CSC, recorte de sustain de 70 ms, HOPOs, Taps y Star Power, calculando automaticamente los niveles de dificultad (0-6) para `song.ini`.
* **Control de Inicio, Mapa de Tempos y Audio:** Arrastra la forma de onda para calibrar el desfase (offset), detecta silencio inicial y BPM automaticamente, desplaza el inicio del chart por compases (lead-in), usa Tap Tempo y edita cualquier cambio de BPM o compas en `[SyncTrack]`.
* **Estudio Vocal Pro (Slides, Whistle Notes, Vibrato y LRC):** Piano Roll vocal interactivo con deteccion automatica de pitch bends del MIDI, botones de 1 clic para slides (`+`), notas silbido (Whistle Notes con divisor de rango `%`), vibrato por micro-tubos, talkies (`#` / `^`), importacion de letras `.lrc` y grabacion en vivo con Tap-Sync.
* **Autocompletado de Datos y Exportacion Dual:** Extrae metadatos de archivos MIDI y etiquetas ID3v2/portadas de MP3, incluye buscador de catalogo musical y exporta el paquete `.zip` con `notes.chart`, `notes.mid` binario (con `PART VOCALS` tonal para YARG), `song.ini`, portada y stems.

---

## Como Funciona

1. **Cargar MIDI (o Demo):** Arrastra un archivo `.mid` (junto con audio o portada si los tienes) en **1. MIDI e Instrumentos**, o pulsa **Piloto Automatico**.
2. **Ajustar Inicio, Tempos y Vocales:** Calibra el inicio y BPM en **2. Inicio, Tempos y Audio**, y edita letras, slides, whistle notes o vibrato en **3. Estudio Vocal y Letras**.
3. **Previsualizar y Exportar:** Prueba la cancion en el **4. Visualizador 3D** con el sintetizador MIDI y stems, completa los metadatos en **5. Datos y Exportar** y descarga el `.zip` listo para la carpeta `Songs/`.

---

## Ejecucion Local y Motores Auxiliares

* **Servidor Web Local (Node.js):** Ejecuta `node server.js` y abre `http://localhost:3000`.
* **CLI en Python:** Ejecuta `python python/cli.py archivo.mid --name "Cancion" --artist "Artista" --out ./output`.
* **Motor Java:** Compila con `cd java && mvn clean package` y ejecuta `java -jar target/chart-lab-core.jar archivo.mid ./output`.
* **Componentes Unity (C# / ShaderLab):** Importa el directorio `unity_csharp/` en Unity.

---

## Autor y Licencia

Creado y desarrollado por **Ey-Liam**. Distribuido bajo la licencia MIT.

<br>
<sub><small>Nota: El codigo de este proyecto ha sido escrito desde cero por Ey-Liam. Conceptos e ideas inspirados en herramientas de la comunidad como midi-ch (EFHIII), LyricEditor (TheBoxyBear), PenguinChartEditor, Chart-Forge y documentacion tecnica de RBN/CSC.</small></sub>
