/* =====================================================================
   AgrosensIA · Lógica de la simulación
   ---------------------------------------------------------------------
   Este archivo NO dibuja nada: solo calcula. Todo lo que se ve en la
   pantalla (app.js) sale de las funciones de aquí.

   Qué mide la finca (equipos que existen en el mercado):
   · En cada lote, un SENSOR DE SUELO "7 en 1" enterrado a 15 cm:
     humedad, temperatura, conductividad eléctrica (CE = sales),
     pH, nitrógeno (N), fósforo (P) y potasio (K).
   · En cada lote, un SENSOR DE HOJA MOJADA: cuenta las horas del día
     con la hoja mojada (rocío o lluvia). Muchas horas = riesgo de hongos.
   · En la casa, una ESTACIÓN DEL CLIMA: temperatura del aire, humedad
     relativa, lluvia (pluviómetro), radiación solar y viento. Con eso
     se calcula la ET₀ (agua que "pide" la atmósfera ese día).

   Idea general:
   1. Cada día el clima cambia TODAS las variables:
      - la humedad baja según la ET₀ y el cultivo; sube con la lluvia;
      - el suelo se calienta con el aire y más si está seco;
      - la CE sube cuando el suelo se seca (las sales se concentran)
        y baja con la lluvia (las lava);
      - el cultivo consume N, P y K más rápido con calor; la lluvia
        fuerte lava nitrógeno y potasio;
      - la lluvia y la humedad del aire alargan las horas de hoja mojada.
   2. Cada variable se compara con los umbrales de su cultivo y recibe
      un color: verde, amarillo o rojo.
   3. El semáforo del lote es el PEOR color de sus variables.
   4. Si el semáforo de un lote cambia, se arma el mensaje para el
      productor con una recomendación concreta (mm de riego, kg/ha…).

   IMPORTANTE: son datos simulados. Los umbrales son valores plausibles
   para la demostración, no una recomendación agronómica real.
   ===================================================================== */
(function (global) {
  "use strict";

  /* -------------------------------------------------------------------
     CONFIGURACIÓN: todo lo que se quiera ajustar está aquí.
     Umbrales: "verde" es el rango ideal; "amarillo" es el rango
     tolerable (más amplio). Fuera de "amarillo" el color es rojo.
     ------------------------------------------------------------------- */
  var CONFIG = {
    semilla: 2026,          // semilla fija: la demostración sale siempre igual
    diasHistorial: 14,      // días que muestran las minigráficas
    probLluvia: 0.3,        // probabilidad de lluvia en un día cualquiera
    horaRevision: "6 a. m.",

    // Variables que llegan de cada lote (en este orden se muestran)
    variables: {
      humedad:     { nombre: "Humedad",       corto: "Humedad",  unidad: "%",     dec: 0 },
      temperatura: { nombre: "Temp. suelo",   corto: "Temp.",    unidad: "°C",    dec: 1 },
      ce:          { nombre: "Sales (CE)",    corto: "CE",       unidad: "dS/m",  dec: 2 },
      ph:          { nombre: "pH",            corto: "pH",       unidad: "",      dec: 1 },
      nitrogeno:   { nombre: "Nitrógeno",     corto: "N",        unidad: "mg/kg", dec: 0 },
      fosforo:     { nombre: "Fósforo",       corto: "P",        unidad: "mg/kg", dec: 0 },
      potasio:     { nombre: "Potasio",       corto: "K",        unidad: "mg/kg", dec: 0 },
      hojaMojada:  { nombre: "Hoja mojada",   corto: "Hoja",     unidad: "h",     dec: 0 }
    },

    // Clima típico de cada tipo de día (lo que mide la estación)
    //   tAire °C · hr % humedad relativa · rad MJ/m² radiación solar
    //   viento km/h · lluviaMm · hoja: horas base de hoja mojada
    clima: {
      sol:      { icono: "☀️", nombre: "Soleado",      tAire: 29, hr: 62, rad: 21, viento: 9,  lluviaMm: 0,  hoja: 2 },
      nublado:  { icono: "⛅", nombre: "Nublado",      tAire: 26, hr: 74, rad: 14, viento: 7,  lluviaMm: 0,  hoja: 5 },
      lluvia:   { icono: "🌧️", nombre: "Lluvia",       tAire: 23, hr: 88, rad: 9,  viento: 6,  lluviaMm: 12, hoja: 9 },
      aguacero: { icono: "⛈️", nombre: "Aguacero",     tAire: 22, hr: 95, rad: 6,  viento: 16, lluviaMm: 30, hoja: 13 },
      calor:    { icono: "🔥", nombre: "Calor fuerte", tAire: 34, hr: 46, rad: 24, viento: 12, lluviaMm: 0,  hoja: 1 }
    },
    // Cada día seco seguido calienta un poco más el aire (hasta +3 °C)
    calorPorDiaSeco: 0.8,
    calorMaximo: 3,

    // Agua en el suelo (suelo franco, primeros 15 cm):
    // ~1,5 mm de agua por cada punto de humedad.
    mmPorPuntoHumedad: 1.5,
    humedadMaxima: 42,
    // Capacidad de campo: lo que el suelo retiene después de una lluvia;
    // el agua de más se drena hacia abajo.
    capacidadCampo: 33,
    // Sales: la CE se calcula con las sales del lote y la humedad.
    // Con menos agua, las mismas sales quedan más concentradas.
    humedadReferenciaCE: 30,

    // Parámetros por cultivo
    cultivos: {
      cana: {
        nombre: "Caña",
        kc: 0.55,              // qué tanta agua de la ET₀ saca de la capa que mide el sensor
        sombra: 1.5,           // °C que el follaje le quita al suelo
        follaje: 1.1,          // follaje denso: la hoja tarda más en secarse
        consumo: { nitrogeno: 0.55, fosforo: 0.12, potasio: 0.9 },  // mg/kg por día a 24 °C
        riegoObjetivo: 32,     // humedad a la que se quiere llegar al regar
        ureaPorPuntoN: 8,      // kg/ha de urea por cada mg/kg de N que falta
        umbrales: {
          humedad:     { verde: [23, 38],   amarillo: [16, 42] },
          temperatura: { verde: [18, 31],   amarillo: [15, 34] },
          ce:          { verde: [0, 1.8],   amarillo: [0, 3.0] },
          ph:          { verde: [5.5, 7.0], amarillo: [5.0, 7.8] },
          nitrogeno:   { verde: [25, 60],   amarillo: [15, 80] },
          fosforo:     { verde: [12, 40],   amarillo: [8, 60] },
          potasio:     { verde: [120, 250], amarillo: [80, 300] },
          hojaMojada:  { verde: [0, 17],    amarillo: [0, 21] }
        }
      },
      tomate: {
        nombre: "Tomate",
        kc: 0.95,              // el que más agua gasta
        sombra: 0,
        follaje: 1.0,
        consumo: { nitrogeno: 0.45, fosforo: 0.18, potasio: 1.2 },
        riegoObjetivo: 31,
        ureaPorPuntoN: 6,
        umbrales: {
          humedad:     { verde: [25, 38],   amarillo: [18, 42] },
          temperatura: { verde: [16, 29],   amarillo: [13, 32] },
          ce:          { verde: [0, 2.0],   amarillo: [0, 3.0] },
          ph:          { verde: [5.8, 7.0], amarillo: [5.3, 7.5] },
          nitrogeno:   { verde: [30, 70],   amarillo: [20, 90] },
          fosforo:     { verde: [25, 60],   amarillo: [15, 80] },
          potasio:     { verde: [150, 300], amarillo: [100, 350] },
          // el tomate es muy sensible a la gota (tizón tardío)
          hojaMojada:  { verde: [0, 11],    amarillo: [0, 16] }
        }
      },
      aguacate: {
        nombre: "Aguacate",
        kc: 0.45,
        sombra: 2.5,
        follaje: 0.9,
        consumo: { nitrogeno: 0.3, fosforo: 0.1, potasio: 0.6 },
        riegoObjetivo: 30,
        ureaPorPuntoN: 5,
        umbrales: {
          // el aguacate sufre si el suelo se encharca: por eso el tope es más bajo
          humedad:     { verde: [22, 34],   amarillo: [16, 38] },
          temperatura: { verde: [16, 28],   amarillo: [13, 31] },
          // el aguacate es muy sensible a las sales
          ce:          { verde: [0, 1.2],   amarillo: [0, 2.0] },
          ph:          { verde: [5.5, 6.8], amarillo: [5.0, 7.3] },
          nitrogeno:   { verde: [20, 50],   amarillo: [12, 70] },
          fosforo:     { verde: [15, 45],   amarillo: [10, 60] },
          potasio:     { verde: [120, 250], amarillo: [80, 300] },
          hojaMojada:  { verde: [0, 12],    amarillo: [0, 16] }
        }
      }
    },

    // La finca ficticia «La Esperanza», en Palmira
    // "sales": CE (dS/m) que tendría el suelo con 30 % de humedad
    lotes: [
      { id: 1, nombre: "Lote 1", cultivo: "cana",     ha: 12, sales: 1.1,
        inicial: { humedad: 31, temperatura: 25.5, nitrogeno: 27, fosforo: 20, potasio: 165, ph: 6.4, hojaMojada: 3 } },
      { id: 2, nombre: "Lote 2", cultivo: "tomate",   ha: 3,  sales: 1.35,
        inicial: { humedad: 31, temperatura: 26,   nitrogeno: 42, fosforo: 34, potasio: 210, ph: 6.3, hojaMojada: 3 } },
      { id: 3, nombre: "Lote 3", cultivo: "aguacate", ha: 5,  sales: 0.7,
        inicial: { humedad: 33, temperatura: 23.5, nitrogeno: 32, fosforo: 26, potasio: 180, ph: 6.0, hojaMojada: 2 } }
    ],

    // Lo que cambia cada aplicación de abono compuesto
    abono: { nitrogeno: 14, fosforo: 7, potasio: 40, ph: -0.05, sales: 0.25 },
    // Al regar: el agua refresca el suelo y trae algo de sales
    riego: { enfriaC: 2.5, sales: 0.02 },

    // Reporte de ahorro (30 días). Valores de referencia para la demo.
    ahorro: {
      dias: 30,
      // "A ojo": calendario fijo de riego y abono, sin mirar el suelo
      laminaMensualMm: { cana: 60, tomate: 120, aguacate: 80 },  // mm de riego al mes
      abonoKgHaMes:    { cana: 25, tomate: 60, aguacate: 30 },   // kg/ha de abono al mes
      precioAguaM3: 180,     // $ por m³ (bombeo y tasa de uso), estimado
      precioAbonoKg: 3800,   // $ por kg de abono compuesto, estimado
      // Con AgrosensIA se evita regar con el suelo húmedo o con lluvia
      // cerca, y no se aplica abono de más. Meta de diseño: ~15 %.
      ahorroBaseAgua: 0.145,
      ahorroPorDiaLluvia: 0.004,   // cada día con lluvia aprovechada suma ahorro
      ahorroMaxAgua: 0.18,
      ahorroAbono: 0.15
    }
  };

  var VARS = Object.keys(CONFIG.variables);

  /* -------------------------------------------------------------------
     Azar con semilla (algoritmo mulberry32): mismos números cada vez.
     ------------------------------------------------------------------- */
  function crearAzar(semilla) {
    var a = semilla >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // número aleatorio entre -m y +m
  function ruido(azar, m) { return (azar() * 2 - 1) * m; }
  function limitar(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function copiar(o) { return JSON.parse(JSON.stringify(o)); }

  // CE que marca el sensor: sales del lote, más concentradas si el suelo está seco
  function calcularCE(lote) {
    var h = Math.max(8, lote.valores.humedad);
    return lote.sales * Math.pow(CONFIG.humedadReferenciaCE / h, 0.9);
  }

  /* -------------------------------------------------------------------
     Estación del clima: lo que mide en un día
     ------------------------------------------------------------------- */
  function medirClima(estado, clima) {
    var azar = estado._azar;
    var c = CONFIG.clima[clima];
    // los días secos seguidos van calentando el ambiente
    estado.diasSecos = c.lluviaMm > 0 ? 0 : estado.diasSecos + 1;
    var calor = Math.min(CONFIG.calorMaximo, Math.max(0, estado.diasSecos - 1) * CONFIG.calorPorDiaSeco);
    var t = c.tAire + calor + ruido(azar, 0.8);
    var rad = Math.max(3, c.rad + ruido(azar, 1.2));
    var e = {
      clima: clima,
      tAire: t,
      hr: limitar(c.hr - calor * 2.5 + ruido(azar, 3), 25, 99),
      lluvia: c.lluviaMm ? Math.round(c.lluviaMm * (1 + ruido(azar, 0.12))) : 0,
      rad: rad,
      viento: Math.max(1, c.viento + ruido(azar, 3)),
      // ET₀ simplificada (fórmula de Hargreaves con la radiación medida):
      // milímetros de agua que la atmósfera "le pide" al cultivo ese día
      et0: 0.0135 * (t + 17.8) * rad * 0.408
    };
    // con viento la ET₀ sube un poco
    e.et0 *= 1 + Math.max(0, e.viento - 8) * 0.012;
    return e;
  }

  /* -------------------------------------------------------------------
     Estado inicial de la finca
     ------------------------------------------------------------------- */
  function crearEstado() {
    var azar = crearAzar(CONFIG.semilla);
    var estado = {
      dia: 1,
      climaHoy: "sol",
      pronostico: ["sol", "nublado", "lluvia"],   // próximos 3 días
      diasLluvia: 0,
      diasSecos: 1,
      lotes: [],
      _azar: azar
    };
    estado.estacion = medirClima(estado, "sol");
    estado.diasSecos = 1;

    var pasos = { humedad: 1.2, temperatura: 0.6, ce: 0.04, ph: 0.03, nitrogeno: 0.7, fosforo: 0.5, potasio: 2, hojaMojada: 1.4 };
    CONFIG.lotes.forEach(function (def) {
      var lote = {
        id: def.id, nombre: def.nombre, cultivo: def.cultivo, ha: def.ha,
        sales: def.sales,
        valores: copiar(def.inicial),
        historial: {},
        senal: true,            // ¿el sensor tiene señal?
        diasGuardados: 0,       // días de datos guardados mientras no hay señal
        recibido: null,         // últimos datos que sí llegaron a la plataforma
        color: "verde"
      };
      lote.valores.ce = calcularCE(lote);
      // Historial de 14 días hacia atrás, con variaciones suaves
      VARS.forEach(function (v) {
        var serie = [];
        var x = lote.valores[v];
        for (var i = 0; i < CONFIG.diasHistorial; i++) {
          serie.unshift(Number(Math.max(0, x).toFixed(2)));
          x = x + ruido(azar, pasos[v]);
        }
        lote.historial[v] = serie;
      });
      lote.recibido = copiar(lote.valores);
      lote.color = semaforoLote(lote);
      estado.lotes.push(lote);
    });
    return estado;
  }

  /* -------------------------------------------------------------------
     Colores: compara un valor con los umbrales de su cultivo
     ------------------------------------------------------------------- */
  function colorVariable(cultivo, variable, valor) {
    var u = CONFIG.cultivos[cultivo].umbrales[variable];
    if (valor >= u.verde[0] && valor <= u.verde[1]) return "verde";
    if (valor >= u.amarillo[0] && valor <= u.amarillo[1]) return "amarillo";
    return "rojo";
  }
  var ORDEN = { verde: 0, amarillo: 1, rojo: 2 };

  // El semáforo del lote es el peor color de sus variables
  function semaforoLote(lote, valores) {
    valores = valores || lote.valores;
    var peor = "verde";
    VARS.forEach(function (v) {
      var c = colorVariable(lote.cultivo, v, valores[v]);
      if (ORDEN[c] > ORDEN[peor]) peor = c;
    });
    return peor;
  }

  // Variables fuera de verde, de la más grave a la menos grave
  function problemas(lote) {
    var lista = [];
    VARS.forEach(function (v) {
      var c = colorVariable(lote.cultivo, v, lote.valores[v]);
      if (c === "verde") return;
      var u = CONFIG.cultivos[lote.cultivo].umbrales[v].verde;
      var rango = (u[1] - u[0]) || 1;
      var dist = Math.max(u[0] - lote.valores[v], lote.valores[v] - u[1], 0) / rango;
      lista.push({ v: v, color: c, dist: dist });
    });
    lista.sort(function (a, b) { return (ORDEN[b.color] - ORDEN[a.color]) || (b.dist - a.dist); });
    return lista;
  }

  /* -------------------------------------------------------------------
     Un día de simulación
     ------------------------------------------------------------------- */
  // Elige el clima de un día nuevo del pronóstico
  function climaAleatorio(azar) {
    var r = azar();
    if (r < CONFIG.probLluvia) return "lluvia";
    if (r < CONFIG.probLluvia + 0.3) return "nublado";
    return "sol";
  }

  // Aplica el clima de UN día a un lote
  function aplicarDia(estado, lote) {
    var azar = estado._azar;
    var e = estado.estacion;
    var c = CONFIG.clima[e.clima];
    var p = CONFIG.cultivos[lote.cultivo];
    var u = p.umbrales;
    var v = lote.valores;

    // 1. Agua: la lluvia sube la humedad; la ET₀ y el cultivo la gastan.
    //    Con el suelo seco la planta cierra los poros y gasta un poco menos.
    var gasto = e.et0 * p.kc / CONFIG.mmPorPuntoHumedad;
    if (v.humedad < u.humedad.verde[0]) gasto *= 0.85;
    var sube = e.lluvia / CONFIG.mmPorPuntoHumedad;
    var conLluvia = sube > 0 ? Math.max(v.humedad, Math.min(v.humedad + sube, CONFIG.capacidadCampo)) : v.humedad;
    v.humedad = limitar(conLluvia - gasto + ruido(azar, 0.15), 5, CONFIG.humedadMaxima);

    // 2. Temperatura del suelo: sigue al aire con un día de retraso;
    //    el follaje la baja y el suelo seco se calienta más.
    var objetivoT = e.tAire - 3 - p.sombra + Math.max(0, 24 - v.humedad) * 0.2;
    v.temperatura = v.temperatura + 0.65 * (objetivoT - v.temperatura) + ruido(azar, 0.3);

    // 3. Sales: la lluvia las lava hacia abajo; la CE se recalcula con la humedad
    if (e.lluvia > 20) lote.sales *= 0.86;
    else if (e.lluvia > 0) lote.sales *= 0.96;
    v.ce = calcularCE(lote);

    // 4. Nutrientes: el cultivo consume más con calor y menos con el suelo seco;
    //    el suelo tibio y húmedo libera algo de N (mineralización);
    //    la lluvia fuerte lava nitrógeno y potasio.
    var factorT = limitar(1 + (v.temperatura - 24) * 0.06, 0.5, 1.5);
    var factorAgua = v.humedad < u.humedad.verde[0] ? 0.7 : 1;
    var mineraliza = v.humedad > 22 && v.temperatura > 20 ? 0.12 : 0;
    var lavadoN = e.lluvia > 20 ? 1.6 : e.lluvia > 0 ? 0.3 : 0;
    var lavadoK = e.lluvia > 20 ? 2.5 : 0;
    v.nitrogeno = Math.max(0, v.nitrogeno - p.consumo.nitrogeno * factorT * factorAgua - lavadoN + mineraliza + ruido(azar, 0.1));
    v.fosforo = Math.max(0, v.fosforo - p.consumo.fosforo * factorT * factorAgua + ruido(azar, 0.05));
    v.potasio = Math.max(0, v.potasio - p.consumo.potasio * factorT * factorAgua - lavadoK + ruido(azar, 0.3));

    // 5. pH: casi no cambia; la lluvia lo baja un poquito
    v.ph = limitar(v.ph + (e.lluvia > 0 ? -0.01 : 0) + ruido(azar, 0.015), 4, 9);

    // 6. Hoja mojada: horas con agua sobre la hoja (rocío o lluvia)
    v.hojaMojada = limitar(c.hoja * p.follaje + (e.hr - 70) * 0.08 + ruido(azar, 0.6), 0, 24);
  }

  // Guarda los valores de hoy en el historial (para las minigráficas)
  function registrarHistorial(lote) {
    VARS.forEach(function (k) {
      var serie = lote.historial[k];
      serie.push(Number(lote.valores[k].toFixed(2)));
      if (serie.length > CONFIG.diasHistorial) serie.shift();
    });
  }
  // Corrige el último punto del historial después de regar o abonar
  function corregirHistorial(lote, claves) {
    claves.forEach(function (k) {
      lote.historial[k][lote.historial[k].length - 1] = Number(lote.valores[k].toFixed(2));
    });
  }

  /**
   * Avanza la simulación uno o varios días.
   * opciones.climaForzado: "sol" para una sequía, "aguacero", "calor"…
   * Devuelve la lista de cambios de semáforo, para que app.js mande los mensajes.
   */
  function avanzar(estado, dias, opciones) {
    opciones = opciones || {};
    var antes = estado.lotes.map(function (l) { return l.color; });

    for (var d = 0; d < dias; d++) {
      // El clima de hoy sale del pronóstico (o se fuerza)
      var clima = opciones.climaForzado || estado.pronostico.shift();
      if (opciones.climaForzado) estado.pronostico.shift();
      estado.pronostico.push(opciones.pronosticoForzado || climaAleatorio(estado._azar));
      estado.climaHoy = clima;
      estado.dia++;
      estado.estacion = medirClima(estado, clima);
      if (estado.estacion.lluvia > 0) estado.diasLluvia++;

      estado.lotes.forEach(function (lote) {
        aplicarDia(estado, lote);
        registrarHistorial(lote);
        // Si no hay señal, el equipo guarda los datos en la memoria
        if (lote.senal) lote.recibido = copiar(lote.valores);
        else lote.diasGuardados++;
      });
    }
    if (opciones.pronosticoForzado) {
      estado.pronostico = [opciones.pronosticoForzado, opciones.pronosticoForzado, opciones.pronosticoForzado];
    }
    return actualizarColores(estado, antes);
  }

  // Recalcula los semáforos y devuelve qué lotes cambiaron de color
  function actualizarColores(estado, antes) {
    var cambios = [];
    estado.lotes.forEach(function (lote, i) {
      lote.color = semaforoLote(lote, lote.recibido);
      if (lote.color !== antes[i] && lote.senal) cambios.push({ lote: lote, de: antes[i], a: lote.color });
    });
    return cambios;
  }

  /* -------------------------------------------------------------------
     Acciones del productor
     ------------------------------------------------------------------- */
  // Riega un lote hasta la humedad objetivo de su cultivo.
  // El agua también diluye las sales (baja la CE) y refresca el suelo.
  function regar(estado, lote) {
    var antes = estado.lotes.map(function (l) { return l.color; });
    var p = CONFIG.cultivos[lote.cultivo];
    var mm = Math.max(0, (p.riegoObjetivo - lote.valores.humedad) * CONFIG.mmPorPuntoHumedad);
    lote.valores.humedad = p.riegoObjetivo + ruido(estado._azar, 0.4);
    lote.sales += CONFIG.riego.sales;
    lote.valores.ce = calcularCE(lote);
    if (mm > 5) lote.valores.temperatura -= CONFIG.riego.enfriaC;
    corregirHistorial(lote, ["humedad", "ce", "temperatura"]);
    if (lote.senal) lote.recibido = copiar(lote.valores);
    return { mm: Math.round(mm), cambios: actualizarColores(estado, antes) };
  }

  // Aplica abono a un lote: suben N, P, K y también las sales (CE)
  function abonar(estado, lote) {
    var antes = estado.lotes.map(function (l) { return l.color; });
    var a = CONFIG.abono;
    lote.valores.nitrogeno += a.nitrogeno;
    lote.valores.fosforo += a.fosforo;
    lote.valores.potasio += a.potasio;
    lote.valores.ph += a.ph;
    lote.sales += a.sales;
    lote.valores.ce = calcularCE(lote);
    corregirHistorial(lote, ["nitrogeno", "fosforo", "potasio", "ph", "ce"]);
    if (lote.senal) lote.recibido = copiar(lote.valores);
    return actualizarColores(estado, antes);
  }

  // Corta o recupera la señal de un lote
  function cambiarSenal(estado, lote, haySenal) {
    var antes = estado.lotes.map(function (l) { return l.color; });
    lote.senal = haySenal;
    var guardados = lote.diasGuardados;
    if (haySenal) {
      // Al volver la señal se envía lo guardado y se pone al día
      lote.recibido = copiar(lote.valores);
      lote.diasGuardados = 0;
    }
    return { guardados: guardados, cambios: actualizarColores(estado, antes) };
  }

  /* -------------------------------------------------------------------
     Recomendaciones y mensajes (texto para el chat)
     ------------------------------------------------------------------- */
  var NB = " ";  // espacio que no se parte: "20 mm" no queda en dos líneas
  function fmt(n, dec) {
    return Number(n).toFixed(dec || 0).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }
  function pesos(n) { return "$" + fmt(Math.round(n / 1000) * 1000, 0); }
  function etiquetaLote(lote) { return lote.nombre + " · " + CONFIG.cultivos[lote.cultivo].nombre; }
  // valor con su unidad: "2,31 dS/m"
  function conUnidad(v, valor) {
    var cfg = CONFIG.variables[v];
    return fmt(valor, cfg.dec) + (cfg.unidad ? (cfg.unidad === "%" ? NB + "%" : NB + cfg.unidad) : "");
  }

  // mm de riego para volver a la humedad objetivo (redondeado a 5)
  function mmRiego(lote) {
    var p = CONFIG.cultivos[lote.cultivo];
    var mm = (p.riegoObjetivo - lote.valores.humedad) * CONFIG.mmPorPuntoHumedad;
    return Math.max(5, Math.round(mm / 5) * 5);
  }
  // kg/ha de urea para devolver el N al rango verde con margen (redondeado a 5)
  function kgUrea(lote) {
    var p = CONFIG.cultivos[lote.cultivo];
    var falta = p.umbrales.nitrogeno.verde[0] + 3 - lote.valores.nitrogeno;
    return Math.max(20, Math.round(falta * p.ureaPorPuntoN / 5) * 5);
  }
  function lluviaEnPronostico(estado) {
    for (var i = 0; i < estado.pronostico.length; i++) {
      if (CONFIG.clima[estado.pronostico[i]].lluviaMm > 0) return i + 1;
    }
    return 0;
  }

  // Recomendación para UNA variable fuera de rango (frase corta)
  function consejo(estado, lote, v, rojo) {
    var val = lote.valores[v];
    var u = CONFIG.cultivos[lote.cultivo].umbrales[v].verde;
    var bajo = val < u[0];
    var cultivo = CONFIG.cultivos[lote.cultivo].nombre.toLowerCase();
    switch (v) {
      case "humedad":
        if (!bajo) return "el suelo está muy húmedo (" + conUnidad(v, val) + "). No riegue y revise el drenaje.";
        var dias = lluviaEnPronostico(estado);
        var lluvia = dias ? "Se espera lluvia en " + dias + (dias === 1 ? " día." : " días.") : "No se espera lluvia en 3 días.";
        return rojo
          ? "humedad del " + conUnidad(v, val) + ". Riegue hoy unos " + mmRiego(lote) + NB + "mm. " + lluvia
          : "la humedad bajó al " + conUnidad(v, val) + ". Revise mañana; si no llueve, riegue unos " + mmRiego(lote) + NB + "mm. " + lluvia;
      case "temperatura":
        return bajo
          ? "el suelo está frío (" + conUnidad(v, val) + "): el cultivo crece más lento. Vigile."
          : "el suelo se calentó a " + conUnidad(v, val) + ". Riegue temprano en la mañana o al final de la tarde para refrescarlo.";
      case "ce":
        return "las sales subieron (CE " + conUnidad(v, val) + "): con el suelo seco se concentran y la raíz absorbe menos agua. " +
          "Riegue para diluirlas y no aplique abono hasta que baje.";
      case "ph":
        return "el pH está en " + fmt(val, 1) + ". " + (bajo ? "El suelo se está acidificando: consulte con el técnico sobre cal agrícola." : "El suelo está alcalino: consulte con el técnico.");
      case "nitrogeno":
        return rojo
          ? "el nitrógeno está muy bajo (" + conUnidad(v, val) + "). Aplique hoy " + kgUrea(lote) + NB + "kg/ha de urea."
          : "el nitrógeno viene bajando (" + conUnidad(v, val) + "). Si sigue así, aplique " + kgUrea(lote) + NB + "kg/ha de urea esta semana.";
      case "fosforo":
      case "potasio":
        return "el " + CONFIG.variables[v].nombre.toLowerCase() + " está " + (bajo ? "bajo" : "alto") + " (" + conUnidad(v, val) + "). " +
          (bajo ? "Aplique abono compuesto en la próxima fertilización." : "No aplique más abono por ahora.");
      case "hojaMojada":
        return "la hoja estuvo mojada " + fmt(val) + NB + "horas: " + (rojo ? "riesgo alto" : "riesgo") + " de hongos" +
          (lote.cultivo === "tomate" ? " (gota del tomate)" : lote.cultivo === "aguacate" ? " (antracnosis)" : "") +
          ". Revise las hojas hoy y consulte al técnico si ve manchas.";
    }
    return "";
  }
  var NOMBRE_CORTO = { humedad: "humedad", temperatura: "temperatura del suelo", ce: "sales (CE)", ph: "pH",
    nitrogeno: "nitrógeno", fosforo: "fósforo", potasio: "potasio", hojaMojada: "hoja mojada" };

  /**
   * Arma el mensaje de alerta para un lote que cambió de color.
   * Dice la variable más grave con su recomendación y nombra las demás
   * que también están fuera de rango. Devuelve { color, texto, voz }.
   */
  function mensajeAlerta(estado, lote) {
    var nombre = etiquetaLote(lote);
    if (lote.color === "verde") {
      return { color: "verde", texto: nombre + ": volvió a verde. Las 8 variables están en su rango.", voz: true };
    }
    var lista = problemas(lote);
    var principal = lista[0];
    var texto = nombre + ": " + consejo(estado, lote, principal.v, lote.color === "rojo");
    var otras = lista.slice(1, 3).map(function (x) { return NOMBRE_CORTO[x.v] + " " + conUnidad(x.v, lote.valores[x.v]); });
    if (otras.length) texto += " También vigile: " + otras.join(" y ") + ".";
    return { color: lote.color, texto: texto, voz: true };
  }

  // Mensaje de "todo en orden"
  function mensajeTodoBien(estado) {
    return { color: "verde", texto: "Todo en orden en sus " + estado.lotes.length + " lotes. Próxima revisión mañana a las " + CONFIG.horaRevision, voz: true };
  }

  /**
   * Reporte corto de las 6 a. m.: el clima de ayer y lo que más cambió
   * en cada lote. "previos" son los datos recibidos el día anterior.
   */
  function resumenDia(estado, previos) {
    var e = estado.estacion;
    var c = CONFIG.clima[e.clima];
    var partes = estado.lotes.filter(function (l) { return l.senal; }).map(function (l, i) {
      var antes = previos[l.id];
      if (!antes) return "";
      // la variable que más se movió respecto a su rango ideal
      var mejor = null, mayor = 0;
      VARS.forEach(function (v) {
        var u = CONFIG.cultivos[l.cultivo].umbrales[v].verde;
        var d = Math.abs(l.recibido[v] - antes[v]) / ((u[1] - u[0]) || 1);
        if (d > mayor) { mayor = d; mejor = v; }
      });
      var cfg = CONFIG.variables[mejor];
      var flecha = l.recibido[mejor] > antes[mejor] ? "↑" : "↓";
      return CONFIG.cultivos[l.cultivo].nombre + ": " + NOMBRE_CORTO[mejor] + " " + flecha + " " + fmt(l.recibido[mejor], cfg.dec) + (cfg.unidad ? NB + cfg.unidad : "");
    }).filter(Boolean);
    var clima = c.icono + " Ayer: " + c.nombre.toLowerCase() + ", " + fmt(e.tAire) + NB + "°C, humedad del aire " + fmt(e.hr) + NB + "%" +
      (e.lluvia ? ", lluvia " + e.lluvia + NB + "mm" : "") + ". El cultivo pidió " + fmt(e.et0, 1) + NB + "mm de agua (ET₀).";
    return { color: "verde", texto: "Reporte de las 6 a. m. " + clima + " " + partes.join(" · ") + "." };
  }

  /**
   * Respuestas rápidas del chat.
   * tipo: "abono" | "lluvia" | "regue" | "ahorro"
   */
  function responder(estado, tipo) {
    if (tipo === "abono") {
      var necesitan = estado.lotes.filter(function (l) {
        return ["nitrogeno", "fosforo", "potasio"].some(function (k) { return colorVariable(l.cultivo, k, l.valores[k]) !== "verde"; });
      });
      if (!necesitan.length) {
        return { color: "verde", texto: "Sus 3 lotes tienen el nitrógeno, el fósforo y el potasio en buen nivel. No necesita abonar esta semana: así ahorra plata." };
      }
      var partes = necesitan.map(function (l) {
        var t;
        if (colorVariable(l.cultivo, "nitrogeno", l.valores.nitrogeno) !== "verde") {
          t = etiquetaLote(l) + ": N en " + conUnidad("nitrogeno", l.valores.nitrogeno) + ", aplique " + kgUrea(l) + NB + "kg/ha de urea";
        } else {
          t = etiquetaLote(l) + ": aplique abono compuesto (P " + fmt(l.valores.fosforo) + ", K " + fmt(l.valores.potasio) + NB + "mg/kg)";
        }
        // con las sales altas, abonar empeora: primero regar
        if (colorVariable(l.cultivo, "ce", l.valores.ce) !== "verde") t += ", pero primero riegue: las sales están altas (CE " + conUnidad("ce", l.valores.ce) + ")";
        else if (lluviaEnPronostico(estado) === 1) t += "; mejor después del aguacero de mañana, para que la lluvia no lo lave";
        return t;
      });
      var otros = estado.lotes.length - necesitan.length;
      return { color: "amarillo", texto: partes.join(". ") + "." + (otros ? " Los demás lotes no necesitan abono." : "") };
    }

    if (tipo === "lluvia") {
      var nombres = ["Mañana", "Pasado mañana", "En 3 días"];
      var txt = estado.pronostico.map(function (c, i) { return nombres[i] + ": " + CONFIG.clima[c].icono + " " + CONFIG.clima[c].nombre.toLowerCase(); }).join(" · ");
      var d = lluviaEnPronostico(estado);
      return { color: d ? "verde" : "amarillo", texto: txt + ". " + (d ? "Aproveche la lluvia: si puede, espere antes de regar." : "No se espera lluvia en 3 días: esté pendiente del riego.") };
    }

    if (tipo === "regue") {
      // Se registra el riego en el lote con el suelo más seco (respecto a su cultivo)
      var seco = estado.lotes.slice().sort(function (a, b) {
        var ua = CONFIG.cultivos[a.cultivo].umbrales.humedad.verde[0];
        var ub = CONFIG.cultivos[b.cultivo].umbrales.humedad.verde[0];
        return (a.valores.humedad - ua) - (b.valores.humedad - ub);
      })[0];
      var r = regar(estado, seco);
      var texto = "Listo, registramos el riego en el " + etiquetaLote(seco) + ": la humedad subió al " + conUnidad("humedad", seco.valores.humedad) +
        ", las sales bajaron a " + conUnidad("ce", seco.valores.ce) + " y el suelo se refrescó a " + conUnidad("temperatura", seco.valores.temperatura) + ". " +
        (seco.color === "verde" ? "El lote quedó en verde. 🟢" : "El lote sigue en " + seco.color + (problemas(seco).length ? " por " + NOMBRE_CORTO[problemas(seco)[0].v] : "") + ".");
      return { color: "verde", texto: texto, lote: seco, cambios: r.cambios };
    }

    if (tipo === "ahorro") {
      var rep = reporteAhorro(estado);
      return { color: "verde", texto: "En los últimos 30 días ahorró unos " + pesos(rep.pesos.ahorro) + " (" + fmt(rep.porcentaje) + NB + "%) frente a regar y abonar a ojo. Le abro el reporte. (Estimado con datos simulados)." };
    }
    return { color: "verde", texto: "" };
  }

  /* -------------------------------------------------------------------
     Reporte de ahorro: 30 días con AgrosensIA contra "a ojo"
     ------------------------------------------------------------------- */
  function reporteAhorro(estado) {
    var A = CONFIG.ahorro;
    var aguaOjo = 0, abonoOjo = 0;
    estado.lotes.forEach(function (l) {
      aguaOjo += A.laminaMensualMm[l.cultivo] * 10 * l.ha;   // 1 mm en 1 ha = 10 m³
      abonoOjo += A.abonoKgHaMes[l.cultivo] * l.ha;
    });
    // Los días de lluvia que AgrosensIA aprovecha (no se riega) suben el ahorro de agua
    var fAgua = Math.min(A.ahorroMaxAgua, A.ahorroBaseAgua + A.ahorroPorDiaLluvia * Math.min(estado.diasLluvia, 10));
    var aguaSens = aguaOjo * (1 - fAgua);
    var abonoSens = abonoOjo * (1 - A.ahorroAbono);
    var pesosOjo = aguaOjo * A.precioAguaM3 + abonoOjo * A.precioAbonoKg;
    var pesosSens = aguaSens * A.precioAguaM3 + abonoSens * A.precioAbonoKg;
    return {
      agua: { ojo: aguaOjo, sensia: aguaSens, ahorro: aguaOjo - aguaSens },
      abono: { ojo: abonoOjo, sensia: abonoSens, ahorro: abonoOjo - abonoSens },
      pesos: { ojo: pesosOjo, sensia: pesosSens, ahorro: pesosOjo - pesosSens },
      porcentaje: (1 - pesosSens / pesosOjo) * 100
    };
  }

  /* -------------------------------------------------------------------
     Lo que se expone a app.js
     ------------------------------------------------------------------- */
  global.Sim = {
    CONFIG: CONFIG,
    crearEstado: crearEstado,
    avanzar: avanzar,
    regar: regar,
    abonar: abonar,
    cambiarSenal: cambiarSenal,
    colorVariable: colorVariable,
    semaforoLote: semaforoLote,
    problemas: problemas,
    mensajeAlerta: mensajeAlerta,
    mensajeTodoBien: mensajeTodoBien,
    resumenDia: resumenDia,
    responder: responder,
    reporteAhorro: reporteAhorro,
    lluviaEnPronostico: lluviaEnPronostico,
    etiquetaLote: etiquetaLote,
    fmt: fmt,
    pesos: pesos
  };
})(typeof window !== "undefined" ? window : globalThis);
