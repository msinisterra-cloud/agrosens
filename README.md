# AgrosensIA · Prototipo navegable

Simulación del servicio AgrosensIA en la finca ficticia «La Esperanza» (Palmira), con 3 lotes, 6 variables del suelo, semáforo por lote y alertas en un chat tipo mensajería.

> **Prototipo con datos simulados. No es una recomendación agronómica real.**

## Cómo abrirlo

Abre `index.html` con doble clic. Funciona sin internet y se ve bien en un proyector de 1366 × 768 y en el celular.

Para la exposición, pulsa **Demostración automática**. Dura unos 30 segundos y sale igual cada vez porque usa una semilla fija:
día normal → 3 días sin lluvia → alerta roja del tomate (con voz) → «Ya regué» → el lote vuelve a verde → reporte de ahorro (~15 %).

Para que se escuche el mensaje de voz, usa Chrome o Edge y deja el sonido activado (botón de la bocina, arriba a la derecha).

## Publicarlo gratis

### Netlify (lo más rápido)
1. Entra a https://app.netlify.com/drop.
2. Arrastra la carpeta `agrosensia-prototipo` completa. En segundos te da un enlace público.
3. Si quieres un nombre más corto, cámbialo en *Site configuration → Change site name* (por ejemplo, `agrosensia-demo.netlify.app`).

### GitHub Pages
1. Crea un repositorio público en https://github.com/new.
2. Entra a *Add file → Upload files* y sube el contenido de la carpeta (`index.html`, `styles.css`, `app.js`, `sim.js`, `assets/`). Luego pulsa *Commit changes*.
3. Ve a *Settings → Pages* y elige *Deploy from a branch*, rama `main`, carpeta `/ (root)`. Queda en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/`.

### Cloudflare Pages
En https://dash.cloudflare.com, entra a *Workers & Pages → Create → Pages → Upload assets* y arrastra la carpeta.

La carpeta `preview/` (capturas de prueba) no hace falta para publicar.

## Archivos

- `sim.js`: **toda la lógica de la simulación**, comentada en español. Al inicio está el objeto `CONFIG` con los umbrales por cultivo, el efecto del clima, la semilla y los supuestos del reporte de ahorro. Para cambiar un umbral, se edita ahí.
- `app.js`: dibuja el tablero, el chat, el panel y el reporte. También maneja el sonido, la voz (Web Speech API) y la demostración automática.
- `index.html` y `styles.css`: la estructura y el diseño (paleta AgrosensIA, Rubik y Nunito Sans, íconos Lucide).
- `assets/fonts/`: fuentes guardadas para que funcione sin internet.

## Cómo decide el semáforo (resumen para preguntas)

1. Cada variable se compara con el rango de su cultivo. Por ejemplo, la humedad del tomate está en verde por encima del 25 %, en amarillo entre el 18 % y el 25 %, y en rojo por debajo del 18 %.
2. El semáforo del lote es el **peor color** de sus 6 variables.
3. Cuando un lote cambia de color, llega un mensaje con la recomendación:
   - Riego: los mm que faltan para volver a la humedad objetivo (1,5 mm por cada punto de humedad).
   - Abono: los kg/ha de urea que faltan para que el nitrógeno vuelva al rango verde.
4. Si no llueve, la humedad baja cada día según el cultivo: el tomate es el que más agua gasta. Los nutrientes bajan despacio. Con lluvia, la humedad sube hasta la capacidad de campo.
5. El reporte de ahorro compara un calendario fijo de riego y abono ("a ojo") con regar y abonar solo cuando hace falta. Sale alrededor del 15 %, que es la meta del proyecto. Es un estimado con datos simulados.
