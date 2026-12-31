# Validación 0.3.0

## Verificaciones locales

- 18 pruebas Node: geometría RANSAC robusta, triangulación y poses; estimación de escala por tracks; extracción y emparejamiento real de características; reconstrucción de imágenes sintéticas no planas; rechazo de un caso sin movimiento; muestreo acotado; parser y exportación PLY; ZIP; guía, manifest y caché.
- Prueba adicional de software con MP4 sintético empaquetado: FFmpeg decodificó 10 fotogramas a RGBA; el nuevo motor JS/CPU registró los 10 y obtuvo 961 puntos. En un muestreo más denso de 20 fotogramas, registró 10 y obtuvo 973 puntos (rechazó 10 vistas con paralaje/consenso insuficiente). La calidad no se infiere solo por número de puntos.
- No se utilizó FFmpeg en la PWA; solo para producir y comprobar la muestra en la máquina de desarrollo.
- Prueba sintética no equivale a un escaneo de habitación real. No se aportó un video real en esta conversación.
- Sintaxis de todos los módulos JS y estructura de archivos estáticos revisadas.
- Prueba navegador Playwright incluida en CI, pero no ejecutada localmente porque falta un binario Chromium funcional. WebGPU real, decodificación HTMLVideoElement en Samsung, cámara, migración IndexedDB y renderizado móvil no verificados físicamente.

## Plan de aceptación en Samsung Galaxy S25 Ultra

1. Actualizar GitHub Pages sin borrar datos locales. Revisar que videos existentes sigan disponibles.
2. Ejecutar Comprobar WebGPU, luego diagnóstico sintético en modo Rápida; validar que se genere un modelo y que el estado indique WebGPU o CPU. No hay resultado esperado idéntico entre plataformas para la extracción HTMLVideoElement.
3. Probar calidad equilibrada, cancelar una ejecución, comprobar que conserva el modelo anterior.
4. Comprobar exportación PLY e informe, apertura del modelo, navegación libre, recorrido por posiciones registradas.
5. Capturar una habitación real de 10–20 s con desplazamiento lateral y luz estable; verificar visualmente si puntos y poses corresponden a la escena.
6. Repetir captura con un giro fijo; debe fallar o advertir registro insuficiente, no inventar una habitación.
7. Evaluar memoria, temperatura y tiempo en el dispositivo antes de aumentar el perfil.

## Pendiente

- Refinamiento mediante bundle adjustment y cierre de bucle.
- Profundidad densa, malla, splats entrenados y reconstrucción fotorrealista.
- Calibración real de cámaras móviles, detección robusta de degeneraciones y escala métrica.
- Fusión de escenas grandes y colisiones.
- Medición de rendimiento, shader WebGPU y pruebas de escenas reales en la Galaxy.
