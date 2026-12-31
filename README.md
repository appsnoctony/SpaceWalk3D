# SpaceWalk 3D — Local Processing Edition v0.3.0

**PWA estática experimental**, orientada a Google Chrome en Samsung Galaxy S25 Ultra. Procesa videos en el navegador, sin enviar el contenido a servidores, sin Firebase y sin APK. GitHub Pages solo distribuye los archivos de la aplicación. Todo el cálculo se ejecuta en el dispositivo.

## Importante: alcance del modelo

Esta versión implementa una reconstrucción fotogramétrica **dispersa** genuina (Structure from Motion incremental): estima poses desde correspondencias visuales y triangula puntos 3D. Representa los puntos mediante gaussianas isotrópicas coloreadas inicializadas a partir de las mediciones para reutilizar el visor PLY.

**No entrena 3D Gaussian Splatting**, no genera una malla densa, texturas completas, profundidad de superficies sin características, colisiones ni escala métrica, y no promete fidelidad de Matterport. No se usa cámara inventada ni una habitación preconstruida como resultado de un video real. Si la geometría no es suficiente, reporta un error. Puede reconstruir solo un subconjunto conectado de vistas; muestra cuántas vistas y clips se registraron. El algoritmo no incorpora bundle adjustment global ni cierre de bucle.

## 1. Actualizar la aplicación que ya tienes en GitHub

**Antes de actualizar:** abre la versión 0.2 en el celular y descarga los videos o exporta el ZIP de cada inmueble como respaldo.

1. Descomprime este paquete.
2. Abre tu repositorio GitHub existente de SpaceWalk (misma rama y misma URL). Sube los archivos internos de esta carpeta conservando las rutas, especialmente **docs/**. Si GitHub pregunta si deseas reemplazar los archivos, acepta.
3. Comprueba que existe `docs/index.html` y `docs/local/reconstruct-worker.js` en la rama principal. La aplicación no requiere npm, Docker, Python ni compilar APK.
4. Si ya habilitaste Pages con **Settings → Pages → Deploy from a branch → main → /docs**, conserva esa configuración. Si es un repositorio nuevo, configúralo así.
5. Espera que Pages publique el cambio. Abre **la misma URL HTTPS** en Chrome, por ejemplo `https://TU-USUARIO.github.io/SpaceWalk-3D/`. Cierra y vuelve a abrir la PWA, recarga si aún aparece la interfaz anterior. El service worker tiene nueva versión para invalidar la caché antigua.
6. En Mis inmuebles entra a un proyecto que ya grabaste. La base IndexedDB usa el mismo nombre anterior y migra de versión 1 a 2 sin eliminar proyectos ni clips. Esto requiere mantener el mismo origen, perfil del navegador y contexto de la PWA; una URL de proyecto diferente dentro de la misma cuenta GitHub puede compartir origen y datos, pero no se garantiza continuidad entre dominios/perfiles. **No borres los datos del sitio para actualizar.** Si no aparecen los videos, importa la copia que descargaste.

La distribución 0.3 incluye exclusivamente la PWA y pruebas. El código anterior 0.2 con backend/Android sigue en el ZIP anterior; no hace falta removerlo de un repositorio existente, pero no es referenciado ni usado por la PWA local. El antiguo docs/api.js puede quedar físicamente en el repo hasta que lo borres; no se incluye ni se carga en 0.3.

## 2. Probar reconstrucción en tu Galaxy S25 Ultra

1. Usa Google Chrome actualizado. En Ajustes, pulsa **Comprobar WebGPU**. Solo se confirma el adaptador; se verifica el shader durante la reconstrucción y se informa el motor realmente utilizado.
2. Crea un nuevo proyecto "Diagnóstico", pulsa **Añadir video de diagnóstico sintético** y confirma. No se utiliza un inmueble real: el MP4 es una escena artificial con varios planos de textura a distintas profundidades.
3. Selecciona ese video individualmente; calidad **Rápida**, inicio 0 s, FOV 68°, WebGPU activado; pulsa **Reconstruir en este celular**. Comprueba que el estado muestre el número de vistas y puntos. Si WebGPU no funciona, el emparejamiento pasa a CPU. El diagnóstico no genera un inmueble fotorrealista.
4. Pulsa Abrir recorrido 3D. Arrastra para mirar, mantén flechas para caminar y usa las flechas de vistas capturadas para transiciones interpoladas entre posiciones estimadas.
5. Luego utiliza un proyecto de una habitación real. Selecciona un clip corto de 10–20 s. Graba lentamente con la cámara trasera principal, sin zoom, caminando lateralmente y apuntando al mismo espacio desde distintas posiciones. Evita girar desde un punto fijo, reflejos y paredes lisas.
6. Usa calidad rápida primero. Si termina con pocos puntos o falla, recaptura con más textura y solapamiento. Ajusta el FOV aproximado solo si conoces el de la lente/crop; 68° es una hipótesis del lado largo, no una calibración del dispositivo.
7. Si quieres estudiar otro tramo, indica el segundo inicial. Los modelos no se fusionan automáticamente entre tramos; se conserva un modelo por proyecto y el anterior solo se reemplaza tras obtener un nuevo modelo.
8. Exporta el PLY y el JSON de reconstrucción para respaldarlos. Los datos se conservan localmente. El PLY contiene puntos con parámetros de gaussianas no entrenadas y es compatible con el visor de SpaceWalk.

No proceses con el teléfono demasiado caliente. Mantén la PWA visible, no bloquees la pantalla, cancela si hay sobrecalentamiento. La reconstrucción se ejecuta en un Worker y se cancela al pasar la app a segundo plano; no se reanuda desde cero automáticamente. La memoria, temperatura y tiempo varían según dispositivo.

## 3. Presupuestos y parámetros

| Perfil | Máximo de vistas total | Lado largo del fotograma | Máximo de características/vista |
|---|---:|---:|---:|
| Rápida | 20 | 480 px | 700 |
| Equilibrada | 36 | 640 px | 1050 |
| Detalle | 48 | 800 px | 1450 |

Hasta 6 clips, se distribuye el presupuesto entre ellos. Muestra los tramos muestreados: primero los segundos iniciales elegidos, máximo ~0,7 s entre vistas (para videos largos no se analiza todo el clip). No mezcla diagnóstico sintético y videos reales. Para clips breves, usa muestras más próximas. Un clip demasiado corto o sin duración legible es rechazado. Cada clip debe compartir zonas con los demás; la ruta principal solo une vistas conectadas con tracks comunes y rechaza las que no puede alinear. No implica fusión global de habitaciones.

WebGPU se usa realmente para distancias Hamming en el emparejamiento de descriptores binarios, si el worker dispone de adaptador y el shader funciona. La extracción de características, RANSAC, pose y triangulación se ejecutan en JavaScript/CPU; no hay WebAssembly ni CUDA en v0.3. El worker tiene límite de ocho minutos después de la extracción, cancelación manual y liberación de memoria. El procesamiento de frames se realiza en el main thread mediante APIs de video/canvas con pausas breves; puede ralentizarse.

## 4. Arquitectura de los módulos

- `docs/index.html`, `pwa-app.js`, `pwa.css`: UX de captura, proyectos y reconstrucción.
- `docs/storage.js`: IndexedDB, misma identidad que v0.2 y nueva colección de modelos.
- `docs/local/video.js`: decodificación local de MP4/WebM mediante HTMLVideoElement y Canvas 2D, extracción acotada, control de cancelación.
- `docs/local/features.js`: esquinas Shi-Tomasi, supresión, descriptores BRIEF, matching mutuo/ratio.
- `docs/local/gpu-match.js`: compute shader WGSL para Hamming y fallback CPU.
- `docs/local/geometry.js`, `math.js`: matriz esencial ocho puntos normalizados, RANSAC, descomposición, cheirality/paralaje y triangulación.
- `docs/local/sfm.js`: poses incrementales y escala relativa mediante tracks compartidos.
- `docs/local/export.js`: PLY binario con puntos gaussianizados, sin entrenamiento.
- `docs/local/reconstruct-worker.js`: worker separado.
- `docs/renderer.js`: visor WebGL2 y trayectorias interpoladas.
- `docs/service-worker.js`: recursos locales para caché offline; primera visita necesita red.
- `tests/`: tests automatizados y video diagnóstico reproducible.

No hay llamadas API ni librerías CDN en el flujo actual, y ningún video es enviado a terceros. Los únicos fetch son a los recursos estáticos propios del diagnóstico/demo y al service worker. GitHub Pages puede ser público; no subas videos o modelos privados al repositorio. 

## 5. Pruebas

```bash
node --test tests/*.test.mjs
# servidor local opcional solo para desarrollo (no es un servidor de procesamiento)
python -m http.server 8000 --directory docs
# prueba navegador opcional:
pip install playwright
python -m playwright install chromium
python tests/browser_pwa.py
```

La PWA en Chrome Android necesita HTTPS para permisos de cámara; no uses file://. El servidor local de arriba no es necesario en GitHub Pages.

Ver [validación](docs/VALIDACION-LOCAL.md). No se ha probado físicamente en Galaxy S25 Ultra. No se ha publicado el proyecto externamente.

Licencia MIT propuesta del proyecto original.
