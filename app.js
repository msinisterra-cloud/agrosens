/* =========================================================
   AgrosensIA · Prototipo (interfaz)
   Dibuja el tablero, el chat y el panel de demostración.
   Toda la lógica de los datos está en sim.js.
   ========================================================= */
(function () {
  "use strict";

  var S = window.Sim;
  var C = S.CONFIG;
  var $ = function (id) { return document.getElementById(id); };
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var VARS = Object.keys(C.variables);
  var ICONO_VAR = { humedad: "i-droplet", temperatura: "i-thermo", ce: "i-zap", ph: "i-beaker", nitrogeno: "i-leaf", fosforo: "i-flask", potasio: "i-sprout", hojaMojada: "i-drizzle" };
  var NOMBRE_VAR = { humedad: "Humedad", temperatura: "Temp. suelo", ce: "Sales (CE)", ph: "pH", nitrogeno: "Nitrógeno (N)", fosforo: "Fósforo (P)", potasio: "Potasio (K)", hojaMojada: "Hoja mojada" };
  var AYUDA_VAR = {
    humedad: "agua en el suelo (sensor 7 en 1)",
    temperatura: "temperatura del suelo a 15 cm",
    ce: "conductividad eléctrica: cantidad de sales en el suelo",
    ph: "acidez del suelo",
    nitrogeno: "nitrógeno disponible", fosforo: "fósforo disponible", potasio: "potasio disponible",
    hojaMojada: "horas del día con la hoja mojada (riesgo de hongos)"
  };
  var LUZ = {
    verde:    { icono: "i-ok",   palabra: "Bien",       emoji: "🟢", tag: "Todo bien" },
    amarillo: { icono: "i-warn", palabra: "Revisar",    emoji: "🟡", tag: "Revisar" },
    rojo:     { icono: "i-stop", palabra: "Actuar hoy", emoji: "🔴", tag: "Actuar hoy" }
  };

  var estado;              // estado de la simulación
  var generacion = 0;      // cambia al reiniciar: cancela mensajes y demos pendientes
  var cola = Promise.resolve();
  var minuto = 6 * 60;     // reloj simulado del chat (empieza a las 6:00 a. m.)
  var sonido = true;
  var demoActiva = false;
  var audioCtx = null;

  /* ---------------------------------------------------------
     Utilidades
     --------------------------------------------------------- */
  function ico(id, cls) { return '<svg class="ic ' + (cls || "") + '" aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function hora() {
    var h = Math.floor(minuto / 60) % 24, m = minuto % 60;
    var suf = h < 12 ? "a. m." : "p. m.";
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ":" + ("0" + m).slice(-2) + " " + suf;
  }
  function esperar(ms) {
    var g = generacion;
    return new Promise(function (res, rej) {
      setTimeout(function () { g === generacion ? res() : rej("cancelado"); }, reduced ? Math.min(ms, 250) : ms);
    });
  }

  /* ---------------------------------------------------------
     Sonido suave (generado, sin archivos) y voz
     --------------------------------------------------------- */
  // El navegador solo deja sonar audio después de que la persona toca la página
  var interactuo = false;
  ["pointerdown", "keydown", "touchstart"].forEach(function (ev) {
    window.addEventListener(ev, function () { interactuo = true; }, { capture: true, passive: true });
  });
  function tono(urgente) {
    if (!sonido || !interactuo) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var t = audioCtx.currentTime;
      var notas = urgente ? [880, 660, 880] : [784, 1046];
      notas.forEach(function (f, i) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        var t0 = t + i * 0.16;
        o.type = "sine";
        o.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t0); o.stop(t0 + 0.3);
      });
    } catch (e) { /* sin audio: no pasa nada */ }
  }

  function textoParaVoz(t) {
    return t
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
      .replace(/ /g, " ")
      .replace(/(\d+) mm/g, "$1 milímetros")
      .replace(/kg\/ha/g, "kilos por hectárea")
      .replace(/mg\/kg/g, "miligramos por kilo")
      .replace(/dS\/m/g, "decisiemens por metro")
      .replace(/\(CE\)/g, "")
      .replace(/CE /g, "")
      .replace(/ %/g, " por ciento")
      .replace(/°C/g, " grados")
      .replace(/Lote (\d) · /g, "Lote $1, ")
      .replace(/·/g, ",");
  }
  var botonVozActivo = null;
  function hablar(texto, boton) {
    if (!("speechSynthesis" in window)) { narrar("Este navegador no tiene voz. Pruebe con Chrome o Edge."); return; }
    var synth = window.speechSynthesis;
    if (synth.speaking) {
      synth.cancel();
      if (botonVozActivo === boton) { boton.classList.remove("playing"); botonVozActivo = null; return; }
    }
    if (!sonido) { narrar("El sonido está silenciado: actívelo arriba a la derecha para escuchar el mensaje."); return; }
    var u = new SpeechSynthesisUtterance(textoParaVoz(texto));
    var voces = synth.getVoices();
    var pref = ["es-CO", "es-419", "es-US", "es-MX", "es-ES"];
    var voz = null;
    for (var i = 0; i < pref.length && !voz; i++) voz = voces.filter(function (v) { return v.lang.replace("_", "-") === pref[i]; })[0];
    voz = voz || voces.filter(function (v) { return /^es/i.test(v.lang); })[0];
    if (voz) u.voice = voz;
    u.lang = voz ? voz.lang : "es-CO";
    u.rate = 0.98;
    if (botonVozActivo) botonVozActivo.classList.remove("playing");
    botonVozActivo = boton || null;
    if (boton) boton.classList.add("playing");
    u.onend = u.onerror = function () { if (boton) boton.classList.remove("playing"); botonVozActivo = null; };
    synth.speak(u);
  }
  if ("speechSynthesis" in window) window.speechSynthesis.getVoices();

  /* ---------------------------------------------------------
     Tablero: tarjetas de lote
     --------------------------------------------------------- */
  function crearTarjetas() {
    var html = estado.lotes.map(function (l) {
      var filas = VARS.map(function (k) {
        var cfg = C.variables[k];
        return '<li class="var verde" data-k="' + k + '">' +
          '<span class="vi">' + ico(ICONO_VAR[k]) + '</span>' +
          '<span class="vn">' + NOMBRE_VAR[k] + '</span>' +
          '<span class="vv"><span class="num">0</span>' + (cfg.unidad ? "<small>" + cfg.unidad + "</small>" : "") + '</span>' +
          '<svg class="spark" viewBox="0 0 64 24" aria-hidden="true"><polyline points=""/><circle r="2.6"/></svg>' +
          '<span class="vs" role="img"></span></li>';
      }).join("");
      return '<article class="lot verde" id="card-' + l.id + '" aria-label="' + S.etiquetaLote(l) + '">' +
        '<div class="lot-h"><h3>' + S.etiquetaLote(l) + '<small>' + l.ha + ' ha · sensor ' + l.id + '</small></h3>' +
        '<span class="light verde" role="status"></span></div>' +
        '<ul class="vars">' + filas + '</ul>' +
        '<div class="offline"><div>' + ico("i-wifi-off") + '<b>Sin señal</b><span>El equipo guarda los datos (hasta 30 días).<br>Días guardados: <strong class="saved">0</strong></span></div></div>' +
        '</article>';
    }).join("");
    $("lots").innerHTML = html;
  }

  function animarNumero(el, hasta, dec) {
    var desde = parseFloat(el.getAttribute("data-v"));
    el.setAttribute("data-v", hasta);
    if (isNaN(desde) || reduced || desde === hasta) { el.textContent = S.fmt(hasta, dec); return; }
    var t0 = null, dur = 650;
    function paso(ts) {
      if (!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = S.fmt(desde + (hasta - desde) * e, dec);
      if (p < 1) requestAnimationFrame(paso);
    }
    requestAnimationFrame(paso);
  }

  function minigrafica(svg, serie) {
    var min = Math.min.apply(null, serie), max = Math.max.apply(null, serie);
    if (max - min < 1e-6) { max += 1; min -= 1; }
    var pts = serie.map(function (v, i) {
      var x = 2 + (i / (serie.length - 1)) * 60;
      var y = 21 - ((v - min) / (max - min)) * 18;
      return x.toFixed(1) + "," + y.toFixed(1);
    });
    svg.querySelector("polyline").setAttribute("points", pts.join(" "));
    var u = pts[pts.length - 1].split(",");
    var c = svg.querySelector("circle");
    c.setAttribute("cx", u[0]); c.setAttribute("cy", u[1]);
  }

  function pintarTarjetas() {
    estado.lotes.forEach(function (l) {
      var card = $("card-" + l.id);
      var datos = l.recibido;
      card.classList.remove("verde", "amarillo", "rojo");
      card.classList.add(l.color);
      card.classList.toggle("off", !l.senal);
      card.querySelector(".saved").textContent = l.diasGuardados;

      var luz = card.querySelector(".light");
      var antes = luz.getAttribute("data-c");
      if (l.senal) {
        luz.className = "light " + l.color;
        luz.innerHTML = ico(LUZ[l.color].icono) + "<span>" + LUZ[l.color].palabra + "</span>";
        luz.setAttribute("aria-label", "Semáforo del lote: " + LUZ[l.color].palabra);
      } else {
        luz.className = "light off";
        luz.innerHTML = ico("i-wifi-off") + "<span>Sin señal</span>";
        luz.setAttribute("aria-label", "Semáforo del lote: sin señal");
      }
      if (antes && antes !== l.color && !reduced) { void luz.offsetWidth; luz.classList.add("bump"); }
      luz.setAttribute("data-c", l.color);

      VARS.forEach(function (k) {
        var li = card.querySelector('[data-k="' + k + '"]');
        var color = S.colorVariable(l.cultivo, k, datos[k]);
        li.className = "var " + color;
        animarNumero(li.querySelector(".num"), datos[k], C.variables[k].dec);
        var serie = l.senal ? l.historial[k] : l.historial[k].slice(0, l.historial[k].length - l.diasGuardados);
        minigrafica(li.querySelector(".spark"), serie.length > 1 ? serie : l.historial[k]);
        var vs = li.querySelector(".vs");
        vs.innerHTML = ico(LUZ[color].icono);
        vs.setAttribute("aria-label", LUZ[color].palabra);
        var u = C.cultivos[l.cultivo].umbrales[k].verde;
        li.title = NOMBRE_VAR[k] + " (" + AYUDA_VAR[k] + "). Rango ideal para " + C.cultivos[l.cultivo].nombre.toLowerCase() + " de " + S.fmt(u[0], C.variables[k].dec) + " a " + S.fmt(u[1], C.variables[k].dec) + " " + C.variables[k].unidad;
      });
    });
  }

  /* ---------------------------------------------------------
     Tablero: estado, pronóstico, señal y mapa
     --------------------------------------------------------- */
  function pintarEstado() {
    $("day").textContent = "Día " + estado.dia;
    var c = C.clima[estado.climaHoy];
    var e = estado.estacion;
    $("today").innerHTML = '<span class="emoji" aria-hidden="true">' + c.icono + "</span>" + c.nombre;
    $("today-lbl").textContent = "Hoy · " + S.fmt(e.tAire, 0) + " °C";
    // Estación del clima: lo que midió ayer
    function chip(icono, titulo, texto) { return '<span class="chip" title="' + titulo + '">' + ico(icono) + "<span>" + texto + "</span></span>"; }
    $("station").innerHTML = '<span class="st-lbl">Estación</span>' +
      chip("i-thermo", "Temperatura del aire", "<b>" + S.fmt(e.tAire, 1) + "</b>&nbsp;°C") +
      chip("i-droplet", "Humedad relativa del aire", "HR <b>" + S.fmt(e.hr) + "</b>&nbsp;%") +
      chip("i-rain", "Lluvia (pluviómetro)", "<b>" + e.lluvia + "</b>&nbsp;mm") +
      chip("i-sun", "Radiación solar", "<b>" + S.fmt(e.rad, 0) + "</b>&nbsp;MJ/m²") +
      chip("i-wind", "Viento promedio", "<b>" + S.fmt(e.viento) + "</b>&nbsp;km/h") +
      chip("i-chart", "ET₀: agua que la atmósfera le pide al cultivo", "ET₀ <b>" + S.fmt(e.et0, 1) + "</b>&nbsp;mm");
    $("forecast").innerHTML = estado.pronostico.map(function (p, i) {
      return '<span title="' + C.clima[p].nombre + '"><b aria-hidden="true">' + C.clima[p].icono + "</b>Día " + (estado.dia + i + 1) + "</span>";
    }).join("");
    var sin = estado.lotes.filter(function (l) { return !l.senal; });
    var sig = $("signal");
    sig.className = "val sig " + (sin.length ? "off" : "ok");
    sig.innerHTML = sin.length
      ? ico("i-wifi-off") + sin.map(function (l) { return l.nombre; }).join(", ") + " sin señal"
      : ico("i-wifi") + estado.lotes.length + "/" + estado.lotes.length + " conectados";

    estado.lotes.forEach(function (l) {
      var g = $("lot-" + l.id);
      g.setAttribute("class", "lot-shape " + (l.senal ? l.color : "off"));
      $("sensor-" + l.id).setAttribute("class", "sensor" + (l.senal ? "" : " off"));
    });
  }

  function latirSensores() {
    estado.lotes.forEach(function (l) {
      if (!l.senal) return;
      var s = $("sensor-" + l.id);
      s.setAttribute("class", "sensor");
      void s.getBoundingClientRect();
      s.setAttribute("class", "sensor ping");
    });
  }

  function pintarTodo() { pintarEstado(); pintarTarjetas(); }

  /* ---------------------------------------------------------
     Chat
     --------------------------------------------------------- */
  var chat = $("chat");
  function bajar() { chat.scrollTop = chat.scrollHeight; }
  function agregar(el) { chat.appendChild(el); bajar(); return el; }

  function separadorDia() {
    var d = document.createElement("div");
    d.className = "day-sep";
    d.textContent = "Día " + estado.dia + " · " + hora();
    agregar(d);
  }

  function burbujaEntrante(msg) {
    var b = document.createElement("div");
    var luz = msg.color ? LUZ[msg.color] : null;
    b.className = "bubble in" + (msg.alerta ? " alert " + msg.color : "");
    var html = "";
    if (msg.alerta && luz) html += '<span class="tag">' + ico(luz.icono) + luz.tag + "</span><br>";
    html += "<span class=\"tx\">" + esc((msg.alerta && luz ? luz.emoji + " " : "") + msg.texto) + "</span>";
    if (msg.voz) html += '<br><button class="voice" type="button"><i aria-hidden="true">▶</i>Escuchar mensaje</button>';
    html += '<div class="meta">' + hora() + "</div>";
    b.innerHTML = html;
    var bv = b.querySelector(".voice");
    if (bv) bv.addEventListener("click", function () { hablar(msg.texto, bv); });
    return agregar(b);
  }

  function burbujaSaliente(texto) {
    minuto += 1;
    var b = document.createElement("div");
    b.className = "bubble out";
    b.innerHTML = esc(texto) + '<div class="meta">' + hora() + ' <span class="ticks" aria-label="Leído">✓✓</span></div>';
    return agregar(b);
  }

  function burbujaSistema(html) {
    var b = document.createElement("div");
    b.className = "bubble sys";
    b.innerHTML = html;
    return agregar(b);
  }

  // Encola un mensaje entrante con el indicador de "escribiendo…"
  function recibir(msg, demora) {
    var g = generacion;
    var p = cola.then(function () {
      if (g !== generacion) return;
      var t = document.createElement("div");
      t.className = "typing";
      t.innerHTML = "<span></span><span></span><span></span>";
      agregar(t);
      $("typing").textContent = "escribiendo…";
      return esperar(demora == null ? 700 : demora).then(function () {
        t.remove();
        $("typing").textContent = "en línea";
        minuto += 1;
        var el = burbujaEntrante(msg);
        tono(msg.color === "rojo");
        return el;
      }, function () { t.remove(); });
    });
    cola = p.catch(function () {});
    return p;
  }

  // Convierte los cambios de semáforo en mensajes para el productor
  function avisarCambios(cambios) {
    if (!cambios || !cambios.length) return Promise.resolve([]);
    var todosVerdes = estado.lotes.every(function (l) { return l.color === "verde" || !l.senal; });
    if (todosVerdes) {
      var m = S.mensajeTodoBien(estado);
      m.alerta = true;
      return recibir(m).then(function (el) { return [el]; });
    }
    // primero lo más urgente
    cambios.sort(function (a, b) { return (b.a === "rojo") - (a.a === "rojo"); });
    return Promise.all(cambios.map(function (c) {
      var m = S.mensajeAlerta(estado, c.lote);
      m.alerta = true;
      return recibir(m);
    }));
  }

  /* ---------------------------------------------------------
     Narración (para guiar la exposición)
     --------------------------------------------------------- */
  function narrar(t) { $("narr-text").textContent = t; }

  /* ---------------------------------------------------------
     Acciones del panel
     --------------------------------------------------------- */
  function nuevoDia() { minuto = 6 * 60; separadorDia(); }

  // Datos recibidos antes de avanzar (para el reporte de las 6 a. m.)
  function fotoRecibidos() {
    var f = {};
    estado.lotes.forEach(function (l) { f[l.id] = JSON.parse(JSON.stringify(l.recibido)); });
    return f;
  }

  function accionDia() {
    var previos = fotoRecibidos();
    var c = S.avanzar(estado, 1);
    nuevoDia(); latirSensores(); pintarTodo();
    var e = estado.estacion;
    narrar("Día " + estado.dia + ": " + C.clima[estado.climaHoy].nombre.toLowerCase() + ", " + S.fmt(e.tAire) + " °C y ET₀ de " + S.fmt(e.et0, 1) +
      " mm. Cambian las 8 variables de cada lote: humedad, temperatura, sales, pH, N, P, K y hoja mojada.");
    var p = recibir(S.resumenDia(estado, previos));
    return p.then(function () { return avisarCambios(c); });
  }

  function accionSequia() {
    var c = S.avanzar(estado, 3, { climaForzado: "sol", pronosticoForzado: "sol" });
    nuevoDia(); latirSensores(); pintarTodo();
    var t = estado.lotes[1].recibido;
    narrar("Tres días de sol sin lluvia: la humedad del tomate cae al " + S.fmt(t.humedad) + " %, el suelo se calienta a " + S.fmt(t.temperatura, 1) +
      " °C y las sales se concentran (CE " + S.fmt(t.ce, 2) + " dS/m).");
    if (!c.length) recibir({ texto: "Sin cambios en el semáforo: sus lotes siguen igual. Le aviso si algo cambia.", color: "verde" });
    return avisarCambios(c);
  }

  function accionAguacero() {
    var c = S.avanzar(estado, 1, { climaForzado: "aguacero" });
    nuevoDia(); latirSensores(); pintarTodo();
    narrar("Llegó un aguacero: la humedad se recupera y la lluvia lava las sales, pero las hojas pasan muchas horas mojadas: sube el riesgo de hongos y se lava algo de nitrógeno.");
    var p = recibir({ texto: "Cayó un aguacero de " + estado.estacion.lluvia + " mm. Aproveche: hoy no necesita regar. Ojo: la lluvia fuerte lava parte del nitrógeno.", color: "verde" });
    return p.then(function () { return avisarCambios(c); });
  }

  function accionCalor() {
    var c = S.avanzar(estado, 2, { climaForzado: "calor" });
    nuevoDia(); latirSensores(); pintarTodo();
    var e = estado.estacion;
    narrar("Dos días de calor fuerte (" + S.fmt(e.tAire) + " °C, humedad del aire " + S.fmt(e.hr) + " %): la ET₀ sube a " + S.fmt(e.et0, 1) +
      " mm, el suelo se calienta y se seca más rápido.");
    if (!c.length) recibir({ texto: "Dos días de calor fuerte. Sus lotes aguantan por ahora; le aviso si algo cambia.", color: "verde" });
    return avisarCambios(c);
  }

  function accionAbono() {
    var lote = estado.lotes[parseInt($("fert-lot").value, 10)];
    var c = S.abonar(estado, lote);
    pintarTodo();
    narrar("Se aplicó abono en el " + S.etiquetaLote(lote) + ": suben el nitrógeno, el fósforo y el potasio, y también las sales (CE).");
    burbujaSaliente("Apliqué abono en el " + lote.nombre + ".");
    var v = lote.senal ? lote.recibido : lote.valores;
    recibir({ color: "verde", texto: "Registrado. " + S.etiquetaLote(lote) + " ahora tiene N " + S.fmt(v.nitrogeno) + ", P " + S.fmt(v.fosforo) + " y K " + S.fmt(v.potasio) + " mg/kg. Las sales subieron a " + S.fmt(v.ce, 2) + " dS/m." + (lote.senal ? "" : " (Se verá en el tablero cuando vuelva la señal).") });
    return avisarCambios(c);
  }

  function accionSenal() {
    var lote = estado.lotes[2];   // el lote 3, el más lejos de la casa
    var btn = $("b-signal");
    if (lote.senal) {
      S.cambiarSenal(estado, lote, false);
      pintarTodo();
      btn.classList.add("on");
      btn.querySelector("span").textContent = "Vuelve la señal";
      btn.querySelector("use").setAttribute("href", "#i-wifi");
      narrar("Se cayó la señal del Lote 3: el equipo guarda los datos en su memoria y avisa por SMS.");
      var sms = "AgrosensIA: Lote 3 sin conexión. Datos guardados. Revisaremos hoy";
      var toast = $("sms-toast");
      toast.innerHTML = '<div class="h">' + ico("i-sms") + " Mensajes · SMS · ahora</div>" + esc(sms);
      toast.classList.add("show");
      tono(false);
      setTimeout(function () { toast.classList.remove("show"); }, 4200);
      minuto += 1;
      burbujaSistema("<b>SMS recibido · " + hora() + "</b><br>" + esc(sms));
      return Promise.resolve();
    }
    var r = S.cambiarSenal(estado, lote, true);
    pintarTodo(); latirSensores();
    btn.classList.remove("on");
    btn.querySelector("span").textContent = "Se cae la señal";
    btn.querySelector("use").setAttribute("href", "#i-wifi-off");
    narrar("Volvió la señal: el sensor envía los datos que tenía guardados.");
    var p = recibir({ color: "verde", texto: "Volvió la señal del Lote 3 · Aguacate. Recibimos " + r.guardados + (r.guardados === 1 ? " día" : " días") + " de datos guardados." });
    return p.then(function () { return avisarCambios(r.cambios); });
  }

  /* ---------------------------------------------------------
     Respuestas rápidas del chat
     --------------------------------------------------------- */
  var PREGUNTA = { abono: "¿Y el abono?", lluvia: "¿Cuándo llueve?", regue: "Ya regué", ahorro: "Ver mi ahorro" };
  function preguntar(tipo) {
    burbujaSaliente(PREGUNTA[tipo]);
    var r = S.responder(estado, tipo);
    if (tipo === "regue") {
      pintarTodo();
      narrar("El productor riega y responde «Ya regué»: la humedad sube y el lote vuelve a verde.");
    }
    var p = recibir({ color: r.color, texto: r.texto, voz: tipo !== "ahorro" });
    if (tipo === "regue") {
      p = p.then(function () {
        var sigue = (r.cambios || []).filter(function (c) { return c.lote !== r.lote; });
        if (estado.lotes.every(function (l) { return l.color === "verde"; })) {
          var m = S.mensajeTodoBien(estado); m.alerta = true;
          return recibir(m);
        }
        return avisarCambios(sigue);
      });
    }
    if (tipo === "ahorro") p = p.then(function () { return esperar(500); }).then(abrirReporte, function () {});
    return p;
  }
  Array.prototype.forEach.call(document.querySelectorAll("#quick button"), function (b) {
    b.addEventListener("click", function () { preguntar(b.getAttribute("data-q")); });
  });

  /* ---------------------------------------------------------
     Reporte de ahorro
     --------------------------------------------------------- */
  var ultimoFoco = null;
  function abrirReporte() {
    var r = S.reporteAhorro(estado);
    $("rep-pesos").textContent = S.pesos(r.pesos.ahorro);
    $("rep-pct").textContent = S.fmt(r.porcentaje) + " % menos";
    function fila(titulo, unidad, d, formato) {
      var pct = (d.ahorro / d.ojo) * 100;
      return '<div class="rep-row"><h4>' + titulo + "<small>Ahorro: " + formato(d.ahorro) + " " + unidad + " (" + S.fmt(pct) + " %)</small></h4>" +
        '<div class="bars">' +
        '<div class="bar-l"><span>A ojo</span><div class="bar-t"><div class="bar-f ojo" style="width:100%">' + formato(d.ojo) + " " + unidad + "</div></div></div>" +
        '<div class="bar-l"><span>Con AgrosensIA</span><div class="bar-t"><div class="bar-f sens" style="width:' + (100 - pct).toFixed(1) + '%">' + formato(d.sensia) + " " + unidad + "</div></div></div>" +
        "</div></div>";
    }
    var num = function (n) { return S.fmt(Math.round(n)); };
    var plata = function (n) { return S.pesos(n); };
    $("rep-grid").innerHTML =
      fila("Agua de riego", "m³", r.agua, num) +
      fila("Abono", "kg", r.abono, num) +
      fila("Plata", "", r.pesos, plata);
    ultimoFoco = document.activeElement;
    $("report").hidden = false;
    $("rep-close").focus();
    narrar("Cada mes llega el reporte: ahorro estimado del " + S.fmt(r.porcentaje) + " % frente a regar y abonar a ojo (datos simulados).");
  }
  function cerrarReporte() {
    $("report").hidden = true;
    if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
  }
  $("rep-close").addEventListener("click", cerrarReporte);
  $("report").addEventListener("click", function (e) { if (e.target === $("report")) cerrarReporte(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("report").hidden) cerrarReporte(); });

  /* ---------------------------------------------------------
     Reiniciar
     --------------------------------------------------------- */
  function reiniciar(silencioso) {
    generacion++;
    cola = Promise.resolve();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    estado = S.crearEstado();
    minuto = 6 * 60;
    chat.innerHTML = "";
    $("typing").textContent = "en línea";
    $("sms-toast").classList.remove("show");
    $("report").hidden = true;
    var btn = $("b-signal");
    btn.classList.remove("on");
    btn.querySelector("span").textContent = "Se cae la señal";
    btn.querySelector("use").setAttribute("href", "#i-wifi-off");
    Array.prototype.forEach.call(document.querySelectorAll(".lot .num"), function (n) { n.removeAttribute("data-v"); });
    pintarTodo();
    latirSensores();
    separadorDia();
    burbujaEntrante({ texto: "¡Buenos días! Soy AgrosensIA 🌱. Cuando un lote necesite riego o abono, le aviso por aquí con un semáforo.", color: "verde" });
    var m = S.mensajeTodoBien(estado); m.alerta = true;
    recibir(m, silencioso ? 300 : 700);
    if (!demoActiva) narrar("Día 1 · La finca «La Esperanza» amanece con sus 3 lotes en verde. Use los botones o la demostración automática.");
  }

  /* ---------------------------------------------------------
     Demostración automática (~30 segundos)
     --------------------------------------------------------- */
  function bloquear(si) {
    Array.prototype.forEach.call(document.querySelectorAll(".panel .ctl, .panel select"), function (b) {
      if (b.id !== "b-reset") b.disabled = si;
    });
  }
  function destellar(id) {
    var b = $(id);
    b.classList.add("flash");
    setTimeout(function () { b.classList.remove("flash"); }, 900);
  }
  function senalarChip(tipo) {
    var b = document.querySelector('#quick [data-q="' + tipo + '"]');
    b.classList.remove("hint"); void b.offsetWidth; b.classList.add("hint");
    setTimeout(function () { b.classList.remove("hint"); }, 2700);
  }

  function demo() {
    if (demoActiva) return;
    demoActiva = true;
    reiniciar(true);
    bloquear(true);
    var bar = $("demo-bar");
    bar.style.transition = "none"; bar.style.width = "0";
    void bar.offsetWidth;
    bar.style.transition = "width " + (reduced ? 3 : 30) + "s linear";
    bar.style.width = "100%";
    $("b-demo").querySelector("span").textContent = "Demostración en curso…";

    narrar("Día 1 · La finca amanece con sus 3 lotes en verde. Los sensores miden el suelo todos los días.");
    esperar(3500)
      .then(function () { destellar("b-day"); return accionDia(); })
      .then(function () { narrar("Día 2 · Un día normal: el sol baja la humedad y los nutrientes bajan despacio."); return esperar(3200); })
      .then(function () { destellar("b-dry"); return accionSequia(); })
      .then(function () {
        var t = estado.lotes[1].recibido;
        narrar("Tres días sin lluvia: la humedad del tomate cae al " + S.fmt(t.humedad) + " %, el suelo se calienta y las sales suben. Llega la alerta en rojo, con dosis exacta y en voz.");
        // reproducir en voz la alerta roja, como lo escucharía el productor
        var lista = chat.querySelectorAll(".bubble.alert.rojo .voice");
        var btn = lista.length ? lista[lista.length - 1] : null;
        if (btn && sonido && !reduced) btn.click();
        return esperar(5200);
      })
      .then(function () { senalarChip("regue"); narrar("El productor riega el lote 2 y responde con un toque: «Ya regué»."); return esperar(1800); })
      .then(function () { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); return preguntar("regue"); })
      .then(function () { narrar("El lote vuelve a verde, sin abrir ninguna aplicación ni esperar al laboratorio."); return esperar(4200); })
      .then(function () { senalarChip("ahorro"); return esperar(1400); })
      .then(function () { return preguntar("ahorro"); })
      .then(function () { return esperar(4500); })
      .then(function () { narrar("Fin de la demostración: del suelo al mensaje, y del mensaje al ahorro. Cierre el reporte para seguir explorando."); })
      .catch(function () { /* se reinició en medio de la demo */ })
      .then(function () {
        demoActiva = false;
        bloquear(false);
        $("b-demo").querySelector("span").textContent = "Demostración automática";
        bar.style.transition = "none"; bar.style.width = "0";
      });
  }

  /* ---------------------------------------------------------
     Botones
     --------------------------------------------------------- */
  $("b-day").addEventListener("click", accionDia);
  $("b-dry").addEventListener("click", accionSequia);
  $("b-rain").addEventListener("click", accionAguacero);
  $("b-heat").addEventListener("click", accionCalor);
  $("b-fert").addEventListener("click", accionAbono);
  $("b-signal").addEventListener("click", accionSenal);
  $("b-demo").addEventListener("click", demo);
  $("b-reset").addEventListener("click", function () { demoActiva = false; reiniciar(false); });
  $("btn-sound").addEventListener("click", function () {
    sonido = !sonido;
    this.setAttribute("aria-pressed", String(sonido));
    this.querySelector("use").setAttribute("href", sonido ? "#i-vol" : "#i-mute");
    this.title = sonido ? "Silenciar sonido y voz" : "Activar sonido y voz";
    if (!sonido && "speechSynthesis" in window) window.speechSynthesis.cancel();
  });

  // Inicio
  estado = S.crearEstado();
  crearTarjetas();
  reiniciar(true);

  // Acceso para pruebas automatizadas
  window.app = { get estado() { return estado; }, demo: demo, reiniciar: reiniciar };
})();
