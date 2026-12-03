// ===================== SESIÓN =====================
// Si el servidor responde 401 (sesión terminada), se regresa al login.
(function () {
    var fetchOriginal = window.fetch;
    window.fetch = function () {
        return fetchOriginal.apply(this, arguments).then(function (respuesta) {
            if (respuesta.status === 401) {
                sessionStorage.removeItem('adminId');
                sessionStorage.removeItem('adminNombre');
                location.hash = 'login';
            }
            return respuesta;
        });
    };
})();

// Pantallas que se pueden ver sin iniciar sesión
var PANTALLAS_PUBLICAS = ['login', 'publica'];


(function () {
    'use strict';

    var screens = document.querySelectorAll('.screen');

    function mostrarPantalla(id) {
        // Sin sesión solo se puede ver el login y la consulta pública
        if (PANTALLAS_PUBLICAS.indexOf(id) === -1 && !sessionStorage.getItem('adminId')) { id = 'login'; }
        var destino = document.getElementById(id);
        if (!destino) { return; }
        screens.forEach(function (s) { s.classList.remove('active'); });
        destino.classList.add('active');
        cerrarModales();
        if (id === 'reportes') { dibujarGraficas(); }
        try { history.replaceState(null, '', '#' + id); } catch (e) { /* ignorado */ }
        // Avisa a usuarios.js, prestamos.js y reportes.js para que recarguen sus datos.
        document.dispatchEvent(new CustomEvent('pantalla', { detail: id }));
    }

    function abrirModal(id) {
        var m = document.getElementById(id);
        if (!m) { return; }
        // Las alertas se muestran por encima de los demás diálogos.
        if (!m.classList.contains('top')) { cerrarModales(true); }
        m.classList.add('open');
    }

    function cerrarModales(soloNormales) {
        document.querySelectorAll('.modal-backdrop.open').forEach(function (m) {
            if (soloNormales && m.classList.contains('top')) { return; }
            m.classList.remove('open');
        });
    }

    document.addEventListener('click', function (ev) {
        var el = ev.target.closest('[data-goto],[data-modal],[data-close],[data-tab]');

        
        if (ev.target.classList && ev.target.classList.contains('modal-backdrop')) {
            ev.target.classList.remove('open');
            return;
        }

        
        var fila = ev.target.closest('table.tabla tbody tr');
        if (fila && !el) {
            fila.parentNode.querySelectorAll('tr.selected').forEach(function (r) { r.classList.remove('selected'); });
            fila.classList.add('selected');
            return;
        }
        if (!el) { return; }

        if (el.hasAttribute('data-goto')) {
            mostrarPantalla(el.getAttribute('data-goto'));
        } else if (el.hasAttribute('data-modal')) {
            abrirModal(el.getAttribute('data-modal'));
        } else if (el.hasAttribute('data-tab')) {
            var contenedor = el.closest('.content-area');
            contenedor.querySelectorAll('[data-tab]').forEach(function (t) {
                t.className = (t === el) ? 'report-tab-active' : 'report-tab';
            });
            contenedor.querySelectorAll('.panel').forEach(function (p) {
                p.classList.toggle('active', p.id === el.getAttribute('data-tab'));
            });
            dibujarGraficas();
        } else if (el.hasAttribute('data-close')) {
            el.closest('.modal-backdrop').classList.remove('open');
        }
    });

    document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') {
            var abiertos = document.querySelectorAll('.modal-backdrop.open');
            if (abiertos.length) { abiertos[abiertos.length - 1].classList.remove('open'); }
        }
    });

   
    function dibujarGrafica(caja) {
        var datos;
        try { datos = JSON.parse(caja.getAttribute('data-chart')); } catch (e) { return; }
        var W = caja.clientWidth, H = caja.clientHeight;
        if (!W || !H) { return; }
        var mI = 44, mD = 16, mS = 12, mB = 30;
        var w = W - mI - mD, h = H - mS - mB;
        var max = Math.max.apply(null, datos.v.concat([1]));
        var topY = Math.ceil(max / 1) + (max % 1 === 0 && max < 4 ? 1 : 0);
        topY = Math.max(topY, 2);
        var paso = topY > 8 ? Math.ceil(topY / 8) : 1;
        topY = Math.ceil(topY / paso) * paso;
        var n = datos.l.length;
        function x(i) { return mI + (w / n) * (i + 0.5); }
        function y(v) { return mS + h - (v / topY) * h; }

        var s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" font-family="Segoe UI, Arial, sans-serif">';
        s += '<rect x="' + mI + '" y="' + mS + '" width="' + w + '" height="' + h + '" fill="#f4f4f4"/>';
        for (var v = 0; v <= topY; v += paso) {
            s += '<line x1="' + mI + '" x2="' + (mI + w) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#dddddd"/>';
            s += '<text x="' + (mI - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="11" fill="#555">' + v + '</text>';
        }
        for (var i = 0; i < n; i++) {
            s += '<line y1="' + mS + '" y2="' + (mS + h) + '" x1="' + x(i) + '" x2="' + x(i) + '" stroke="#dddddd"/>';
            s += '<text x="' + x(i) + '" y="' + (mS + h + 18) + '" text-anchor="middle" font-size="11" fill="#555">' + datos.l[i] + '</text>';
        }
        s += '<line x1="' + mI + '" x2="' + mI + '" y1="' + mS + '" y2="' + (mS + h) + '" stroke="#999"/>';
        s += '<line x1="' + mI + '" x2="' + (mI + w) + '" y1="' + (mS + h) + '" y2="' + (mS + h) + '" stroke="#999"/>';
        var pts = datos.v.map(function (val, i) { return x(i) + ',' + y(val); }).join(' ');
        s += '<polyline points="' + pts + '" fill="none" stroke="#f3622d" stroke-width="3" stroke-linejoin="round"/>';
        datos.v.forEach(function (val, i) {
            s += '<circle cx="' + x(i) + '" cy="' + y(val) + '" r="5.5" fill="#f3622d"/><circle cx="' + x(i) + '" cy="' + y(val) + '" r="3" fill="#fff"/>';
        });
        caja.innerHTML = s + '</svg>';
    }

    function dibujarGraficas() {
        document.querySelectorAll('.panel.active .chart-box').forEach(dibujarGrafica);
    }
    window.dibujarGraficas = dibujarGraficas; // reportes.js la usa al generar un reporte
    window.addEventListener('resize', function () {
        if (document.getElementById('reportes').classList.contains('active')) { dibujarGraficas(); }
    });

   
    function desdeHash() {
        var id = (location.hash || '').replace('#', '');
        if (id && document.getElementById(id) && document.getElementById(id).classList.contains('screen')) { mostrarPantalla(id); }
    }
    window.addEventListener('hashchange', desdeHash);
    desdeHash();
})();
