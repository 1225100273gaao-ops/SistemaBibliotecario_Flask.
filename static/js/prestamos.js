// ===================== PRÉSTAMOS =====================

var prestamos = [];
var roles = [];
var librosDelPrestamo = [];   // libros agregados en "Nuevo préstamo"
var idPrestamoDevolviendo = null;

function cargarPrestamos() {
    pedir('/api/prestamos', function (datos) {
        prestamos = datos;
        mostrarPrestamos();
    });
}

function cargarRoles() {
    pedir('/api/roles', function (datos) { roles = datos; });
}

function buscarPrestamoPorId(id) {
    for (var i = 0; i < prestamos.length; i++) {
        if (prestamos[i].id === id) { return prestamos[i]; }
    }
    return null;
}

function mostrarPrestamos() {
    var pantalla = document.getElementById('prestamos');
    var texto = pantalla.querySelector('.toolbar .search-field').value.trim().toLowerCase();
    var estado = pantalla.querySelector('.row select').value;
    var html = '';

    for (var i = 0; i < prestamos.length; i++) {
        var p = prestamos[i];
        if (texto !== '' && (p.libros + ' ' + p.usuario).toLowerCase().indexOf(texto) === -1) { continue; }
        if (estado !== '' && p.estado !== estado) { continue; }

        var devolver = p.estado === 'Devuelto' ? '' :
            '<button class="btn-mini azul btn-devolver" data-id="' + p.id + '">Devolver</button>';
        html += '<tr>' +
            '<td>' + p.id + '</td><td>' + esc(p.libros) + '</td><td>' + esc(p.usuario) + '</td>' +
            '<td>' + esc(p.rol) + '</td><td>' + p.prestamo + '</td><td>' + p.vence + '</td>' +
            '<td>' + etiquetaEstado(p.estado) + '</td><td>' + dinero(p.multa) + '</td>' +
            '<td><div class="acciones">' +
            '<button class="btn-mini azul btn-detalle-prestamo" data-id="' + p.id + '">Detalle</button>' +
            devolver + '</div></td></tr>';
    }
    if (html === '') {
        html = '<tr><td colspan="9" class="sin-resultados">No se encontraron préstamos.</td></tr>';
    }
    pantalla.querySelector('tbody').innerHTML = html;
}

// Buscar y filtros
(function () {
    var pantalla = document.getElementById('prestamos');
    var buscador = pantalla.querySelector('.toolbar .search-field');
    var estado = pantalla.querySelector('.row select');
    pantalla.querySelector('.toolbar .btn-primary').addEventListener('click', mostrarPrestamos);
    buscador.addEventListener('input', mostrarPrestamos);
    estado.addEventListener('change', mostrarPrestamos);
    pantalla.querySelector('.row .btn-outline').addEventListener('click', function () {
        buscador.value = '';
        estado.value = '';
        mostrarPrestamos();
    });
})();


// ===================== NUEVO PRÉSTAMO =====================

var ventanaPrestamo = document.getElementById('formPrestamo');
var campoTelefono = document.getElementById('prestTelefono');
var campoNombre = document.getElementById('prestNombre');
var campoApellido = document.getElementById('prestApellido');
var campoCorreo = document.getElementById('prestCorreo');
var selectRol = document.getElementById('prestRol');
var estadoPersona = document.getElementById('estadoPersona');
var camposLibro = ventanaPrestamo.querySelectorAll('.grid-form')[1].querySelectorAll('input');

var personaEncontrada = null;   // usuario que ya existe con ese teléfono
var telefonoBuscado = '';       // último teléfono consultado (para no repetir la búsqueda)


// ---------- Búsqueda de la persona por teléfono ----------

function avisoPersona(texto, tipo) {
    estadoPersona.textContent = texto;
    estadoPersona.className = 'estado-persona' + (tipo ? ' ' + tipo : '');
}

// Si la persona ya existe, sus datos no se pueden cambiar desde aquí (se editan en Usuarios)
function bloquearDatosPersona(bloquear) {
    [campoNombre, campoApellido, campoCorreo].forEach(function (c) {
        c.readOnly = bloquear;
        c.classList.toggle('bloqueado', bloquear);
    });
    selectRol.disabled = bloquear;
}

function limpiarDatosPersona() {
    campoNombre.value = '';
    campoApellido.value = '';
    campoCorreo.value = '';
    selectRol.value = '';
}

function llenarDatosPersona(u) {
    campoNombre.value = u.nombre;
    campoApellido.value = u.apellido;
    campoCorreo.value = u.correo;
    selectRol.value = u.rol;
}

function olvidarPersona() {
    if (personaEncontrada !== null) {
        limpiarDatosPersona();   // los datos eran de la persona anterior
        personaEncontrada = null;
    }
    bloquearDatosPersona(false);
    mostrarReglas();
}

function revisarTelefono() {
    var texto = campoTelefono.value;
    var digitos = texto.replace(/\D/g, '');

    if (/[^\d\s\-()]/.test(texto)) {
        telefonoBuscado = '';
        olvidarPersona();
        avisoPersona('El teléfono solo puede tener números.', 'error');
        return;
    }
    if (digitos.length !== 10) {
        telefonoBuscado = '';
        olvidarPersona();
        if (digitos.length === 0) {
            avisoPersona('', '');
        } else if (digitos.length < 10) {
            avisoPersona('Faltan ' + (10 - digitos.length) + ' dígito(s).', '');
        } else {
            avisoPersona('El teléfono debe tener exactamente 10 dígitos.', 'error');
        }
        return;
    }
    if (digitos === telefonoBuscado) { return; }
    telefonoBuscado = digitos;
    avisoPersona('Buscando...', '');

    pedir('/api/usuarios/buscar?telefono=' + digitos, function (r) {
        if (campoTelefono.value.replace(/\D/g, '') !== digitos) { return; }   // ya cambió el número
        if (!r.ok) {
            avisoPersona(r.mensaje, 'error');
            return;
        }
        if (!r.encontrado) {
            olvidarPersona();
            avisoPersona('No está registrado. Llena sus datos y se dará de alta al registrar el préstamo.', 'nuevo');
            campoNombre.focus();
            return;
        }
        personaEncontrada = r.usuario;
        llenarDatosPersona(r.usuario);
        bloquearDatosPersona(true);
        mostrarReglas();
        var u = r.usuario;
        if (!r.puedePedir) {
            avisoPersona('✗ ' + u.nombre + ' ' + u.apellido + ' es ' + u.rol + ': este rol no puede pedir préstamos.', 'error');
        } else if (r.adeudos > 0) {
            avisoPersona('✗ ' + u.nombre + ' ' + u.apellido + ' tiene adeudos pendientes: no puede llevarse libros hasta pagarlos.', 'error');
        } else {
            avisoPersona('✓ Usuario registrado: ' + u.nombre + ' ' + u.apellido + ' (' + u.rol + ').', 'encontrado');
        }
    });
}

campoTelefono.addEventListener('input', revisarTelefono);

function buscarRol(nombre) {
    for (var i = 0; i < roles.length; i++) {
        if (roles[i].nombre === nombre) { return roles[i]; }
    }
    return null;
}

function mostrarReglas() {
    var aviso = document.getElementById('reglasPrestamo');
    var rol = buscarRol(selectRol.value);
    if (rol === null) {
        aviso.textContent = 'Escribe el teléfono de la persona para ver sus reglas de préstamo.';
        return;
    }
    aviso.textContent = rol.nombre + ': hasta ' + rol.maxLibros + ' libro(s) por ' + rol.dias +
        ' días. Multa de ' + dinero(rol.multaPorDia) + ' por cada día de retraso.';
}

function mostrarLibrosDelPrestamo() {
    var html = '';
    for (var i = 0; i < librosDelPrestamo.length; i++) {
        var l = librosDelPrestamo[i];
        html += '<tr><td>' + esc(l.titulo) + '</td><td>' + esc(l.adquisicion) + '</td>' +
            '<td><button class="btn-mini rojo btn-quitar-libro" data-id="' + l.id + '">Quitar</button></td></tr>';
    }
    ventanaPrestamo.querySelector('tbody').innerHTML = html;
}

// "+ Préstamo" abre el formulario vacío
document.querySelector('#prestamos [data-modal="formPrestamo"]').addEventListener('click', function () {
    campoTelefono.value = '';
    limpiarDatosPersona();
    personaEncontrada = null;
    telefonoBuscado = '';
    bloquearDatosPersona(false);
    avisoPersona('', '');
    camposLibro.forEach(function (c) { c.value = ''; });
    librosDelPrestamo = [];
    mostrarLibrosDelPrestamo();
    mostrarReglas();
    cargarLibros();   // de libros.js: así se ve la disponibilidad más reciente
    setTimeout(function () { campoTelefono.focus(); }, 50);
});

selectRol.addEventListener('change', mostrarReglas);

// Agregar libro: busca un ejemplar disponible por título, autor o ISBN
document.getElementById('btnAgregarLibroPrestamo').addEventListener('click', function () {
    var titulo = camposLibro[0].value.trim().toLowerCase();
    var autor = camposLibro[1].value.trim().toLowerCase();
    var isbn = camposLibro[2].value.trim();

    if (titulo === '' && isbn === '') {
        alert('Escribe el título o el ISBN del libro.');
        return;
    }
    var rol = buscarRol(selectRol.value);
    if (rol !== null && librosDelPrestamo.length >= rol.maxLibros) {
        alert('Un ' + rol.nombre + ' puede llevarse máximo ' + rol.maxLibros + ' libro(s).');
        return;
    }

    var encontrado = null;
    var hayCoincidencias = false;
    for (var i = 0; i < libros.length && encontrado === null; i++) {
        var l = libros[i];
        if (titulo !== '' && l.titulo.toLowerCase().indexOf(titulo) === -1) { continue; }
        if (autor !== '' && l.autor.toLowerCase().indexOf(autor) === -1) { continue; }
        if (isbn !== '' && l.isbn !== isbn) { continue; }
        hayCoincidencias = true;
        var yaAgregado = librosDelPrestamo.some(function (x) { return x.id === l.id; });
        if (l.disponible === 'Sí' && !yaAgregado) { encontrado = l; }
    }

    if (encontrado === null) {
        alert(hayCoincidencias ? 'No hay ejemplares disponibles de ese libro.' : 'No se encontró ese libro en el catálogo.');
        return;
    }
    librosDelPrestamo.push(encontrado);
    camposLibro.forEach(function (c) { c.value = ''; });
    mostrarLibrosDelPrestamo();
});

// Registrar préstamo
document.getElementById('btnRegistrarPrestamo').addEventListener('click', function () {
    var datos = {
        // El teléfono identifica a la persona. Si ya existe, el servidor usa sus datos guardados.
        usuario: {
            telefono: campoTelefono.value.trim(),
            nombre: campoNombre.value.trim(),
            apellido: campoApellido.value.trim(),
            correo: campoCorreo.value.trim(),
            rol: selectRol.value
        },
        libros: librosDelPrestamo.map(function (l) { return l.id; })
    };
    enviar('POST', '/api/prestamos', datos, function (resultado) {
        cerrarVentana('formPrestamo');
        cargarPrestamos();
        cargarLibros();
        alert('Préstamo #' + resultado.id + ' registrado.');
    });
});


// ===================== ADEUDOS =====================

function cargarAdeudos() {
    pedir('/api/adeudos', function (datos) {
        var html = '';
        for (var i = 0; i < datos.length; i++) {
            var a = datos[i];
            html += '<tr><td>' + esc(a.usuario) + '</td><td>' + esc(a.libros) + '</td>' +
                '<td>' + etiquetaEstado(a.estado) + '</td><td>' + dinero(a.multa) + '</td>' +
                '<td><button class="btn-mini verde btn-pagar" data-id="' + a.id + '">Marcar pagada</button></td></tr>';
        }
        if (html === '') {
            html = '<tr><td colspan="5" class="sin-resultados">No hay adeudos pendientes.</td></tr>';
        }
        document.querySelector('#adeudos tbody').innerHTML = html;
    });
}

document.querySelector('#prestamos [data-modal="adeudos"]').addEventListener('click', cargarAdeudos);


// ===================== DETALLE Y DEVOLUCIÓN =====================

function mostrarDetallePrestamo(id) {
    pedir('/api/prestamos/' + id, function (p) {
        if (!p.ok) { alert(p.mensaje); return; }
        var ventana = document.getElementById('detallePrestamo');
        var valores = ventana.querySelectorAll('.dialog-value');
        ventana.querySelector('.dialog-header').textContent = 'Detalle del préstamo #' + p.id;
        valores[0].textContent = p.usuario;
        valores[1].textContent = p.rol;
        valores[2].textContent = p.prestamo;
        valores[3].textContent = p.vence;
        valores[4].innerHTML = etiquetaEstado(p.estado);

        var html = '';
        for (var i = 0; i < p.detalle.length; i++) {
            var d = p.detalle[i];
            html += '<tr><td>' + esc(d.titulo) + '</td><td>' + esc(d.adquisicion) + '</td><td>' + d.cantidad + '</td></tr>';
        }
        ventana.querySelector('tbody').innerHTML = html;
        abrirVentana('detallePrestamo');
    });
}

var ventanaDevolucion = document.getElementById('devolucion');
var selectEstadoLibro = ventanaDevolucion.querySelector('select');

function avisoEstadoLibro() {
    var aviso = ventanaDevolucion.querySelector('.aviso-rojo');
    if (selectEstadoLibro.value === 'Perdido') {
        aviso.textContent = 'El libro quedará como NO disponible en el catálogo.';
    } else if (selectEstadoLibro.value === 'Dañado') {
        aviso.textContent = 'Describe el daño en las observaciones.';
    } else {
        aviso.textContent = '';
    }
}

function abrirDevolucion(p) {
    idPrestamoDevolviendo = p.id;
    ventanaDevolucion.querySelector('.dialog-form-label').textContent =
        'Préstamo #' + p.id + ': ' + p.libros + ' — ' + p.usuario + ' (' + p.rol + ')';
    ventanaDevolucion.querySelector('.dialog-hint').textContent =
        'Retraso: ' + p.retraso + ' días · Multa por atraso: ' + dinero(p.multa);
    selectEstadoLibro.value = 'Buen estado';
    ventanaDevolucion.querySelector('textarea').value = '';
    avisoEstadoLibro();
    abrirVentana('devolucion');
}

selectEstadoLibro.addEventListener('change', avisoEstadoLibro);

document.getElementById('btnRegistrarDevolucion').addEventListener('click', function () {
    var datos = {
        estado: selectEstadoLibro.value,
        observaciones: ventanaDevolucion.querySelector('textarea').value.trim()
    };
    enviar('POST', '/api/prestamos/' + idPrestamoDevolviendo + '/devolucion', datos, function () {
        cerrarVentana('devolucion');
        cargarPrestamos();
        cargarLibros();
    });
});

// Botones dentro de las tablas: Detalle, Devolver, Quitar, Marcar pagada
document.addEventListener('click', function (ev) {
    var boton = ev.target.closest('.btn-detalle-prestamo, .btn-devolver, .btn-quitar-libro, .btn-pagar');
    if (!boton) { return; }
    var id = Number(boton.getAttribute('data-id'));

    if (boton.classList.contains('btn-detalle-prestamo')) {
        mostrarDetallePrestamo(id);
    } else if (boton.classList.contains('btn-devolver')) {
        var p = buscarPrestamoPorId(id);
        if (p !== null) { abrirDevolucion(p); }
    } else if (boton.classList.contains('btn-quitar-libro')) {
        librosDelPrestamo = librosDelPrestamo.filter(function (l) { return l.id !== id; });
        mostrarLibrosDelPrestamo();
    } else {
        enviar('POST', '/api/prestamos/' + id + '/pagar', null, function () {
            cargarAdeudos();
            cargarPrestamos();
        });
    }
});

document.addEventListener('pantalla', function (ev) {
    if (ev.detail === 'prestamos') {
        cargarPrestamos();
        cargarRoles();
    }
});
