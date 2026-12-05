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

## Qué miden los equipos simulados

Son equipos que existen en el mercado:

- **En cada lote, un sensor de suelo «7 en 1»** enterrado a 15 cm. Mide humedad, temperatura del suelo, conductividad eléctrica (CE, que indica las sales), pH, nitrógeno (N), fósforo (P) y potasio (K).
- **En cada lote, un sensor de hoja mojada.** Cuenta las horas del día con la hoja mojada por rocío o lluvia. Muchas horas significan riesgo de hongos, como la gota del tomate o la antracnosis del aguacate.
- **En la casa, una estación del clima.** Mide la temperatura del aire, la humedad relativa, la lluvia, la radiación solar y el viento. Con esos datos se calcula la **ET₀**, el agua que la atmósfera le «pide» al cultivo ese día (fórmula de Hargreaves).

En total, el tablero muestra 8 variables por lote y 6 datos del clima.

## Cómo cambia cada día

| Variable | Qué la mueve |
|---|---|
| Humedad | Baja según la ET₀ y el cultivo; el tomate es el que más gasta. Sube con la lluvia hasta la capacidad de campo. |
| Temperatura del suelo | Sigue a la del aire. Sube más si el suelo está seco y baja con la sombra del follaje y con el riego. |
| Sales (CE) | Suben cuando el suelo se seca, porque se concentran, y cuando se abona. Bajan con el riego y la lluvia, que las diluyen y las lavan. |
| N, P y K | El cultivo los consume más rápido con calor y más despacio con el suelo seco. La lluvia fuerte lava nitrógeno y potasio. El abono los sube. |
| pH | Casi no cambia: la lluvia y la urea lo bajan un poquito. |
| Hoja mojada | Sube con la lluvia y con la humedad del aire, y es más alta en follaje denso. |

Los días secos seguidos van calentando el ambiente, hasta 3 °C más. El botón **«2 días de calor»** simula una ola de calor.

## Cómo decide el semáforo (resumen para preguntas)

1. Cada variable se compara con el rango de su cultivo. Por ejemplo, la humedad del tomate está en verde por encima del 25 %, en amarillo entre el 18 % y el 25 %, y en rojo por debajo del 18 %. Para el aguacate, que es muy sensible a las sales, la CE está en verde hasta 1,2 dS/m.
2. El semáforo del lote es el **peor color** de sus 8 variables.
3. Cuando un lote cambia de color, llega un mensaje con la recomendación de la variable más grave. Si hay otras fuera de rango, el mensaje las nombra («También vigile…»). Las recomendaciones son:
   - Riego: los mm que faltan para volver a la humedad objetivo (1,5 mm por cada punto de humedad).
   - Abono: los kg/ha de urea que faltan para que el nitrógeno vuelva al rango verde. Si las sales están altas, primero recomienda regar.
   - Sales altas: regar para diluirlas y no abonar hasta que bajen.
   - Hoja mojada: revisar las hojas y consultar al técnico.
4. Con **«Avanzar un día»** llega el reporte de las 6 a. m. Trae el clima de ayer y la variable que más cambió en cada lote.
5. El reporte de ahorro compara un calendario fijo de riego y abono («a ojo») con regar y abonar solo cuando hace falta. Sale alrededor del 15 %, que es la meta del proyecto. Es un estimado con datos simulados.
