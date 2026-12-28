# Chart-Lab

Estudio web y de linea de comandos para crear, importar, ajustar y validar charts multi-instrumento y vocales tonales para Clone Hero, YARG, Phase Shift, Moonscraper y Guitar Hero World Tour: Definitive Edition.

**Aplicacion web:** [https://ey-liam.github.io/Chart-Lab/](https://ey-liam.github.io/Chart-Lab/)

---

## Proposito del Proyecto

**Chart-Lab** es un entorno estilo estudio DAW desarrollado desde cero por **Ey-Liam** con un enfoque practico y educativo. Permite tanto crear charts desde archivos MIDI como **importar charts ya hechos** (`.chart`, `notes.mid`, `song.ini`, `.zip` o carpetas completas de `Songs/`) para ajustarlos, generar dificultades faltantes, calibrar tempos y editar vocales sin la complejidad de editores dedicados.

---

## Que Puedes Hacer

* **Importar y Editar Charts Existentes:** Abre cualquier `notes.chart`, `notes.mid`, `song.ini`, paquete `.zip` o carpeta completa de Clone Hero / YARG preservando sus notas, vocales, portada y stems. Genera automaticamente dificultades inferiores (`Hard`, `Medium`, `Easy`) desde `Expert`, recorta sustains a 70 ms y regenera Star Power.
* **Crear desde MIDI con Sugerencias Inteligentes:** Analiza programas General MIDI (GM), rango tonal, polifonia y pitch bends para sugerir el instrumento ideal por pista y combinar multiples pistas en un mismo instrumento.
* **Espacio de Trabajo DAW Unificado (Estudio):** Visualiza al mismo tiempo la autopista 3D interactiva, la forma de onda arrastrable con compases y el panel inspector de Chart, Tempos/Inicio y Mezclador de Stems.
* **Estudio Vocal Pro (Slides, Whistle Notes, Vibrato y LRC):** Piano Roll vocal interactivo con deteccion automatica de pitch bends, botones de 1 clic para slides (`+`), whistle notes con divisor de rango (`%`), vibrato, talkies (`#`/`^`), importacion `.lrc` y grabacion en vivo con Tap-Sync.
* **Autocompletado de Datos y Exportacion Dual:** Lee etiquetas ID3v2/portadas de `.mp3`, incluye buscador de catalogo musical y exporta paquetes `.zip` en formato dual (`notes.chart` + `notes.mid` con `PART VOCALS` + `song.ini`).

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
