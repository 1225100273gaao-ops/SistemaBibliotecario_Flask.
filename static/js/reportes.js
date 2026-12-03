// ===================== REPORTES =====================
// Cada pestaña (Préstamos, Devoluciones, Adeudos) pide sus datos a /api/reportes/<tipo>
// y llena: tarjetas, gráfica, información del reporte y tabla.

var REPORTES = {
    panelPrestamos: {
        tipo: 'prestamos',
        nombre: 'Préstamos',
        fechaGrafica: function (r) { return r.prestamo; },
        tarjetas: function (filas) {
            return [filas.length, usuariosUnicos(filas), sumar(filas, function (r) { return r.totalLibros; })];
        },
        columnas: ['Id', 'Libros', 'Usuario', 'Rol', 'Préstamo', 'Vence', 'Estado', 'Multa'],
        fila: function (r) {
            return [r.id, r.libros, r.usuario, r.rol, r.prestamo, r.vence, r.estado, dinero(r.multa)];
        }
    },
    panelDevoluciones: {
        tipo: 'devoluciones',
        nombre: 'Devoluciones',
        fechaGrafica: function (r) { return r.devuelto; },
        tarjetas: function (filas) {
            return [filas.length, usuariosUnicos(filas), filas.filter(function (r) { return r.retraso > 0; }).length];
        },
        columnas: ['Id', 'Libros', 'Usuario', 'Rol', 'Préstamo', 'Vencía', 'Devuelto', 'Retraso', 'Multa', 'Observaciones'],
        fila: function (r) {
            var obs = r.estadoLibro + (r.observaciones ? ': ' + r.observaciones : '');
            return [r.id, r.libros, r.usuario, r.rol, r.prestamo, r.vence, r.devuelto,
                    r.retraso + ' días', dinero(r.multa), obs];
        }
    },
    panelAdeudos: {
        tipo: 'adeudos',
        nombre: 'Adeudos',
        fechaGrafica: function (r) { return r.vence; },
        tarjetas: function (filas) {
            var sinDevolver = filas.filter(function (r) { return r.estado === 'Vencido'; });
            return [filas.length, usuariosUnicos(filas), sumar(sinDevolver, function (r) { return r.totalLibros; })];
        },
        columnas: ['Id', 'Libros', 'Usuario', 'Rol', 'Vencía', 'Retraso', 'Estado', 'Multa'],
        fila: function (r) {
            return [r.id, r.libros, r.usuario, r.rol, r.vence, r.retraso + ' días', r.estado, dinero(r.multa)];
        }
    }
};


function usuariosUnicos(filas) {
    var vistos = [];
    filas.forEach(function (r) { if (vistos.indexOf(r.usuario) === -1) { vistos.push(r.usuario); } });
    return vistos.length;
}

function sumar(filas, valor) {
    var total = 0;
    filas.forEach(function (r) { total += valor(r); });
    return total;
}

// "dd/mm/aaaa" -> "aaaa-mm-dd".  Regresa '' si está vacío y null si es inválido.
function fechaISO(texto) {
    texto = texto.trim();
    if (texto === '') { return ''; }
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto);
    if (!m) { return null; }
    var d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    if (d.getDate() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1) { return null; }
    return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}

// "dd/mm/aaaa" -> número aaaammdd (para ordenar fechas)
function claveFecha(texto) {
    var p = texto.split('/');
    return Number(p[2] + p[1] + p[0]);
}

function ahoraTexto() {
    var d = new Date();
    function dos(n) { return ('0' + n).slice(-2); }
    return dos(d.getDate()) + '/' + dos(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' +
        dos(d.getHours()) + ':' + dos(d.getMinutes());
}

function generarReporte(idPanel) {
    var panel = document.getElementById(idPanel);
    var conf = REPORTES[idPanel];
    var fechas = panel.querySelectorAll('.date-box input');
    var desde = fechaISO(fechas[0].value);
    var hasta = fechaISO(fechas[1].value);

    if (desde === null || hasta === null) {
        alert('Escribe las fechas como dd/mm/aaaa.');
        return;
    }
    if (desde !== '' && hasta !== '' && desde > hasta) {
        alert('La fecha "Desde" no puede ser mayor que "Hasta".');
        return;
    }

    pedir('/api/reportes/' + conf.tipo + '?desde=' + desde + '&hasta=' + hasta, function (filas) {
        // Filtros que se aplican aquí: estado (solo en Préstamos) y texto
        var estado = panel.querySelector('select') ? panel.querySelector('select').value : '';
        var texto = panel.querySelector('.search-field').value.trim().toLowerCase();
        filas = filas.filter(function (r) {
            if (estado !== '' && r.estado !== estado) { return false; }
            if (texto !== '' && (r.libros + ' ' + r.usuario).toLowerCase().indexOf(texto) === -1) { return false; }
            return true;
        });

        // Tarjetas
        var valores = conf.tarjetas(filas);
        panel.querySelectorAll('.stat-value').forEach(function (el, i) { el.textContent = valores[i]; });

        // Gráfica: cuántos registros hay por fecha
        var porFecha = {};
        filas.forEach(function (r) {
            var f = conf.fechaGrafica(r);
            porFecha[f] = (porFecha[f] || 0) + 1;
        });
        var fechasOrdenadas = Object.keys(porFecha).sort(function (a, b) { return claveFecha(a) - claveFecha(b); });
        var grafica = {
            l: fechasOrdenadas.map(function (f) { return f.slice(0, 5); }),   // "dd/mm"
            v: fechasOrdenadas.map(function (f) { return porFecha[f]; })
        };
        panel.querySelector('.chart-box').setAttribute('data-chart', JSON.stringify(grafica));
        if (grafica.l.length === 0) {
            panel.querySelector('.chart-box').innerHTML = '<div class="sin-resultados">Sin datos en este período.</div>';
        } else if (window.dibujarGraficas) {
            window.dibujarGraficas();
        }

        // Información del reporte
        var periodo = (fechas[0].value || 'Inicio') + ' - ' + (fechas[1].value || 'Hoy');
        if (fechas[0].value === '' && fechas[1].value === '') { periodo = 'Todo el historial'; }
        var info = panel.querySelectorAll('.info-row');
        var textos = [conf.nombre, periodo, ahoraTexto(), sessionStorage.getItem('adminNombre') || '—'];
        info.forEach(function (fila, i) {
            var etiqueta = fila.querySelector('.field-label').outerHTML;
            fila.innerHTML = etiqueta + esc(textos[i]);
        });

        // Tabla
        var html = '';
        filas.forEach(function (r) {
            var celdas = conf.fila(r);
            html += '<tr>';
            celdas.forEach(function (c, i) {
                html += '<td>' + (conf.columnas[i] === 'Estado' ? etiquetaEstado(c) : esc(c)) + '</td>';
            });
            html += '</tr>';
        });
        if (html === '') {
            html = '<tr><td colspan="' + conf.columnas.length + '" class="sin-resultados">No hay registros.</td></tr>';
        }
        panel.querySelector('tbody').innerHTML = html;
    });
}

// Exportar a Excel o Word con los filtros que tiene puestos la pestaña
var panelExportando = null;

function exportarReporte(formato) {
    var panel = document.getElementById(panelExportando);
    var conf = REPORTES[panelExportando];
    var fechas = panel.querySelectorAll('.date-box input');
    var desde = fechaISO(fechas[0].value);
    var hasta = fechaISO(fechas[1].value);
    if (desde === null || hasta === null) {
        alert('Escribe las fechas como dd/mm/aaaa.');
        return;
    }
    var url = '/api/reportes/' + conf.tipo + '/exportar?formato=' + formato +
        '&desde=' + desde + '&hasta=' + hasta +
        '&estado=' + encodeURIComponent(panel.querySelector('select') ? panel.querySelector('select').value : '') +
        '&texto=' + encodeURIComponent(panel.querySelector('.search-field').value.trim());
    cerrarVentana('alertaExportarReporte');
    descargar(url);
}

document.getElementById('btnExportarReporteExcel').addEventListener('click', function () { exportarReporte('xlsx'); });
document.getElementById('btnExportarReporteWord').addEventListener('click', function () { exportarReporte('docx'); });

// Botones Generar, Limpiar y Exportar de cada pestaña
Object.keys(REPORTES).forEach(function (idPanel) {
    var panel = document.getElementById(idPanel);
    panel.querySelector('.btn-primary').addEventListener('click', function () { generarReporte(idPanel); });
    panel.querySelector('.search-field').addEventListener('keyup', function (ev) {
        if (ev.key === 'Enter') { generarReporte(idPanel); }
    });
    panel.querySelector('.btn-outline').addEventListener('click', function () {
        panel.querySelectorAll('input').forEach(function (i) { i.value = ''; });
        if (panel.querySelector('select')) { panel.querySelector('select').value = ''; }
        generarReporte(idPanel);
    });
    panel.querySelector('.btn-exportar').addEventListener('click', function () { panelExportando = idPanel; });
});

document.addEventListener('pantalla', function (ev) {
    if (ev.detail === 'reportes') {
        Object.keys(REPORTES).forEach(generarReporte);
    }
});


// ===================== ARRANQUE =====================
// app.js muestra la pantalla del # antes de que existan estos archivos;
// aquí se vuelve a avisar para que cargue sus datos.
(function () {
    var activa = document.querySelector('.screen.active');
    if (activa) { document.dispatchEvent(new CustomEvent('pantalla', { detail: activa.id })); }
})();
