/* =====================================================================
   AgrosensIA · Lógica de la simulación
   ---------------------------------------------------------------------
   Este archivo NO dibuja nada: solo calcula. Todo lo que se ve en la
   pantalla (app.js) sale de las funciones de aquí.

   Idea general:
   1. Cada lote tiene 6 variables del suelo (humedad, N, P, K, pH y
      temperatura).
   2. Cada día el clima cambia esas variables: si no llueve, la humedad
      baja según el cultivo; los nutrientes bajan despacio.
   3. Cada variable se compara con los umbrales de su cultivo y recibe
      un color: verde, amarillo o rojo.
   4. El semáforo del lote es el PEOR color de sus variables.
   5. Si el semáforo de un lote cambia, se arma el mensaje para el
      productor con una recomendación concreta (mm de riego o kg/ha).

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

    variables: {
      humedad:     { nombre: "Humedad",     corto: "Humedad", unidad: "%",     dec: 0 },
      nitrogeno:   { nombre: "Nitrógeno",   corto: "N",       unidad: "mg/kg", dec: 0 },
      fosforo:     { nombre: "Fósforo",     corto: "P",       unidad: "mg/kg", dec: 0 },
      potasio:     { nombre: "Potasio",     corto: "K",       unidad: "mg/kg", dec: 0 },
      ph:          { nombre: "pH",          corto: "pH",      unidad: "",      dec: 1 },
      temperatura: { nombre: "Temperatura", corto: "Temp.",   unidad: "°C",    dec: 1 }
    },

    // Efecto del clima del día
    clima: {
      sol:     { icono: "☀️", nombre: "Soleado", factorET: 1.0, lluviaMm: 0,  temp: 27 },
      nublado: { icono: "⛅", nombre: "Nublado", factorET: 0.6, lluviaMm: 0,  temp: 24 },
      lluvia:  { icono: "🌧️", nombre: "Lluvia",  factorET: 0.2, lluviaMm: 12, temp: 22 },
      aguacero:{ icono: "⛈️", nombre: "Aguacero", factorET: 0.1, lluviaMm: 30, temp: 21 }
    },
    // Puntos de humedad que sube el suelo por cada mm de lluvia o riego
    // (suelo franco, primeros 15 cm: ~1,5 mm por cada punto de humedad).
    mmPorPuntoHumedad: 1.5,
    humedadMaxima: 42,
    // Capacidad de campo: lo que el suelo retiene después de una lluvia;
    // el agua de más se drena hacia abajo.
    capacidadCampo: 33,

    // Parámetros por cultivo
    cultivos: {
      cana: {
        nombre: "Caña",
        et: 2.0,               // puntos de humedad que pierde en un día soleado
        consumo: { nitrogeno: 0.6, fosforo: 0.15, potasio: 0.9 },  // mg/kg por día
        riegoObjetivo: 32,     // humedad a la que se quiere llegar al regar
        ureaPorPuntoN: 8,      // kg/ha de urea por cada mg/kg de N que falta
        umbrales: {
          humedad:     { verde: [23, 38],  amarillo: [16, 42] },
          nitrogeno:   { verde: [25, 60],  amarillo: [15, 80] },
          fosforo:     { verde: [12, 40],  amarillo: [8, 60] },
          potasio:     { verde: [120, 250], amarillo: [80, 300] },
          ph:          { verde: [5.5, 7.0], amarillo: [5.0, 7.8] },
          temperatura: { verde: [18, 32],  amarillo: [15, 35] }
        }
      },
      tomate: {
        nombre: "Tomate",
        et: 3.6,
        consumo: { nitrogeno: 0.5, fosforo: 0.2, potasio: 1.2 },
        riegoObjetivo: 31,
        ureaPorPuntoN: 6,
        umbrales: {
          humedad:     { verde: [25, 38],  amarillo: [18, 42] },
          nitrogeno:   { verde: [30, 70],  amarillo: [20, 90] },
          fosforo:     { verde: [25, 60],  amarillo: [15, 80] },
          potasio:     { verde: [150, 300], amarillo: [100, 350] },
          ph:          { verde: [5.8, 7.0], amarillo: [5.3, 7.5] },
          temperatura: { verde: [18, 30],  amarillo: [15, 33] }
        }
      },
      aguacate: {
        nombre: "Aguacate",
        et: 1.6,
        consumo: { nitrogeno: 0.3, fosforo: 0.1, potasio: 0.6 },
        riegoObjetivo: 30,
        ureaPorPuntoN: 5,
        umbrales: {
          // el aguacate sufre si el suelo se encharca: por eso el tope es más bajo
          humedad:     { verde: [22, 34],  amarillo: [16, 38] },
          nitrogeno:   { verde: [20, 50],  amarillo: [12, 70] },
          fosforo:     { verde: [15, 45],  amarillo: [10, 60] },
          potasio:     { verde: [120, 250], amarillo: [80, 300] },
          ph:          { verde: [5.5, 6.8], amarillo: [5.0, 7.3] },
          temperatura: { verde: [18, 30],  amarillo: [15, 33] }
        }
      }
    },

    // La finca ficticia «La Esperanza», en Palmira
    lotes: [
      { id: 1, nombre: "Lote 1", cultivo: "cana",     ha: 12,
        inicial: { humedad: 31, nitrogeno: 27, fosforo: 20, potasio: 165, ph: 6.4, temperatura: 26 } },
      { id: 2, nombre: "Lote 2", cultivo: "tomate",   ha: 3,
        inicial: { humedad: 31, nitrogeno: 42, fosforo: 34, potasio: 210, ph: 6.3, temperatura: 25 } },
      { id: 3, nombre: "Lote 3", cultivo: "aguacate", ha: 5,
        inicial: { humedad: 33, nitrogeno: 32, fosforo: 26, potasio: 180, ph: 6.0, temperatura: 24 } }
    ],

    // Abono que sube cada aplicación (mg/kg en el suelo)
    abono: { nitrogeno: 14, fosforo: 7, potasio: 40, ph: -0.05 },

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
      lotes: [],
      _azar: azar
    };
    CONFIG.lotes.forEach(function (def) {
      var lote = {
        id: def.id, nombre: def.nombre, cultivo: def.cultivo, ha: def.ha,
        valores: copiar(def.inicial),
        historial: {},
        senal: true,            // ¿el sensor tiene señal?
        diasGuardados: 0,       // días de datos guardados mientras no hay señal
        recibido: null,         // últimos datos que sí llegaron a la plataforma
        color: "verde"
      };
      // Historial de 14 días hacia atrás, con variaciones suaves
      Object.keys(CONFIG.variables).forEach(function (v) {
        var serie = [];
        var x = def.inicial[v];
        for (var i = 0; i < CONFIG.diasHistorial; i++) {
          serie.unshift(Number(x.toFixed(2)));
          x = x + ruido(azar, v === "ph" ? 0.03 : v === "temperatura" ? 0.8 : v === "humedad" ? 1.2 : 0.8);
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

  // El semáforo del lote es el peor color de sus 6 variables
  function semaforoLote(lote, valores) {
    valores = valores || lote.valores;
    var peor = "verde";
    Object.keys(CONFIG.variables).forEach(function (v) {
      var c = colorVariable(lote.cultivo, v, valores[v]);
      if (ORDEN[c] > ORDEN[peor]) peor = c;
    });
    return peor;
  }

  // La variable que más preocupa en un lote (para armar el mensaje)
  function variableCritica(lote) {
    var peor = null, peorOrden = -1, peorDist = -1;
    Object.keys(CONFIG.variables).forEach(function (v) {
      var c = colorVariable(lote.cultivo, v, lote.valores[v]);
      var u = CONFIG.cultivos[lote.cultivo].umbrales[v].verde;
      var rango = u[1] - u[0];
      var dist = Math.max(u[0] - lote.valores[v], lote.valores[v] - u[1], 0) / rango;
      if (ORDEN[c] > peorOrden || (ORDEN[c] === peorOrden && dist > peorDist)) {
        peor = v; peorOrden = ORDEN[c]; peorDist = dist;
      }
    });
    return peor;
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
  function aplicarDia(estado, lote, clima) {
    var azar = estado._azar;
    var c = CONFIG.clima[clima];
    var p = CONFIG.cultivos[lote.cultivo];
    var v = lote.valores;

    // Agua: la lluvia sube la humedad; el sol y el cultivo la gastan
    var sube = c.lluviaMm / CONFIG.mmPorPuntoHumedad;
    var baja = p.et * c.factorET + ruido(azar, 0.15);
    var conLluvia = sube > 0 ? Math.max(v.humedad, Math.min(v.humedad + sube, CONFIG.capacidadCampo)) : v.humedad;
    v.humedad = limitar(conLluvia - baja, 5, CONFIG.humedadMaxima);

    // Nutrientes: el cultivo los consume despacio; la lluvia fuerte lava un poco de N
    var lavado = c.lluviaMm > 20 ? 1.2 : 0;
    v.nitrogeno = Math.max(0, v.nitrogeno - p.consumo.nitrogeno - lavado + ruido(azar, 0.1));
    v.fosforo = Math.max(0, v.fosforo - p.consumo.fosforo + ruido(azar, 0.05));
    v.potasio = Math.max(0, v.potasio - p.consumo.potasio + ruido(azar, 0.3));

    // pH casi no cambia; la temperatura sigue al clima
    v.ph = limitar(v.ph + ruido(azar, 0.02), 4, 9);
    v.temperatura = c.temp + ruido(azar, 1.2) - (lote.cultivo === "aguacate" ? 1.5 : 0);
  }

  // Guarda los valores de hoy en el historial (para las minigráficas)
  function registrarHistorial(lote) {
    Object.keys(CONFIG.variables).forEach(function (k) {
      var serie = lote.historial[k];
      serie.push(Number(lote.valores[k].toFixed(2)));
      if (serie.length > CONFIG.diasHistorial) serie.shift();
    });
  }

  /**
   * Avanza la simulación uno o varios días.
   * opciones.climaForzado: "sol" para una sequía, "aguacero" para lluvia fuerte.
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
      if (CONFIG.clima[clima].lluviaMm > 0) estado.diasLluvia++;

      estado.lotes.forEach(function (lote) {
        aplicarDia(estado, lote, clima);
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
  // Riega un lote hasta la humedad objetivo de su cultivo
  function regar(estado, lote) {
    var antes = estado.lotes.map(function (l) { return l.color; });
    var p = CONFIG.cultivos[lote.cultivo];
    var mm = Math.max(0, (p.riegoObjetivo - lote.valores.humedad) * CONFIG.mmPorPuntoHumedad);
    lote.valores.humedad = p.riegoObjetivo + ruido(estado._azar, 0.4);
    lote.historial.humedad[lote.historial.humedad.length - 1] = Number(lote.valores.humedad.toFixed(2));
    if (lote.senal) lote.recibido = copiar(lote.valores);
    return { mm: Math.round(mm), cambios: actualizarColores(estado, antes) };
  }

  // Aplica abono a un lote: suben N, P y K
  function abonar(estado, lote) {
    var antes = estado.lotes.map(function (l) { return l.color; });
    var a = CONFIG.abono;
    lote.valores.nitrogeno += a.nitrogeno;
    lote.valores.fosforo += a.fosforo;
    lote.valores.potasio += a.potasio;
    lote.valores.ph += a.ph;
    ["nitrogeno", "fosforo", "potasio", "ph"].forEach(function (k) {
      lote.historial[k][lote.historial[k].length - 1] = Number(lote.valores[k].toFixed(2));
    });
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
  function fmt(n, dec) {
    return Number(n).toFixed(dec || 0).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }
  function pesos(n) { return "$" + fmt(Math.round(n / 1000) * 1000, 0); }
  function etiquetaLote(lote) { return lote.nombre + " · " + CONFIG.cultivos[lote.cultivo].nombre; }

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
  function tendencia(lote, v) {
    var s = lote.historial[v];
    return s[s.length - 1] - s[Math.max(0, s.length - 4)];
  }

  /**
   * Arma el mensaje de alerta para un lote que cambió de color.
   * Devuelve { color, texto, voz }.
   */
  function mensajeAlerta(estado, lote) {
    var nombre = etiquetaLote(lote);
    if (lote.color === "verde") {
      return { color: "verde", texto: nombre + ": volvió a verde. Todo en orden en este lote.", voz: true };
    }
    var v = variableCritica(lote);
    var cfg = CONFIG.variables[v];
    var val = lote.valores[v];
    var u = CONFIG.cultivos[lote.cultivo].umbrales[v].verde;
    var rojo = lote.color === "rojo";
    var texto;

    if (v === "humedad" && val < u[0]) {
      var dias = lluviaEnPronostico(estado);
      var lluvia = dias ? "Se espera lluvia en " + dias + (dias === 1 ? " día." : " días.") : "No se espera lluvia en 3 días.";
      texto = rojo
        ? nombre + ": humedad del " + fmt(val) + " %. Riegue hoy unos " + mmRiego(lote) + " mm. " + lluvia
        : nombre + ": la humedad bajó al " + fmt(val) + " %. Revise mañana; si no llueve, riegue unos " + mmRiego(lote) + " mm. " + lluvia;
    } else if (v === "humedad") {
      texto = nombre + ": el suelo está muy húmedo (" + fmt(val) + " %). No riegue y revise el drenaje.";
    } else if (v === "nitrogeno") {
      texto = rojo
        ? nombre + ": el nitrógeno está muy bajo (" + fmt(val) + " mg/kg). Aplique hoy " + kgUrea(lote) + " kg/ha de urea."
        : nombre + ": el nitrógeno viene bajando. Revise esta semana; si sigue así, aplique " + kgUrea(lote) + " kg/ha de urea.";
    } else if (v === "fosforo" || v === "potasio") {
      texto = nombre + ": el " + cfg.nombre.toLowerCase() + " está " + (val < u[0] ? "bajo" : "alto") + " (" + fmt(val) + " mg/kg). " +
        (val < u[0] ? "Aplique abono compuesto en la próxima fertilización." : "No aplique más abono por ahora.");
    } else if (v === "ph") {
      texto = nombre + ": el pH está en " + fmt(val, 1) + ". " + (val < u[0] ? "El suelo se está acidificando: consulte con el técnico." : "El suelo está alcalino: consulte con el técnico.");
    } else {
      texto = nombre + ": el suelo está a " + fmt(val, 1) + " °C. " + (val > u[1] ? "Riegue temprano o en la tarde para refrescar." : "Temperatura baja: vigile el cultivo.");
    }
    return { color: lote.color, texto: texto, voz: true };
  }

  // Mensaje de "todo en orden"
  function mensajeTodoBien(estado) {
    return { color: "verde", texto: "Todo en orden en sus " + estado.lotes.length + " lotes. Próxima revisión mañana a las " + CONFIG.horaRevision, voz: true };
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
        if (colorVariable(l.cultivo, "nitrogeno", l.valores.nitrogeno) !== "verde") {
          return etiquetaLote(l) + ": N en " + fmt(l.valores.nitrogeno) + " mg/kg, aplique " + kgUrea(l) + " kg/ha de urea";
        }
        return etiquetaLote(l) + ": aplique abono compuesto (P " + fmt(l.valores.fosforo) + ", K " + fmt(l.valores.potasio) + " mg/kg)";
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
      var texto = "Listo, registramos el riego en el " + etiquetaLote(seco) + ": la humedad subió al " + fmt(seco.valores.humedad) + " %. " +
        (seco.color === "verde" ? "El lote quedó en verde. 🟢" : "La humedad ya está bien; el lote sigue en " + seco.color + " por otra variable.");
      return { color: "verde", texto: texto, lote: seco, cambios: r.cambios };
    }

    if (tipo === "ahorro") {
      var rep = reporteAhorro(estado);
      return { color: "verde", texto: "En los últimos 30 días ahorró unos " + pesos(rep.pesos.ahorro) + " (" + fmt(rep.porcentaje) + " %) frente a regar y abonar a ojo. Le abro el reporte. (Estimado con datos simulados)." };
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
    mensajeAlerta: mensajeAlerta,
    mensajeTodoBien: mensajeTodoBien,
    responder: responder,
    reporteAhorro: reporteAhorro,
    lluviaEnPronostico: lluviaEnPronostico,
    etiquetaLote: etiquetaLote,
    fmt: fmt,
    pesos: pesos
  };
})(window);
