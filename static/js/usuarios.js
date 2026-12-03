// ===================== USUARIOS =====================

var usuarios = [];
var idUsuarioEditando = null;
var idUsuarioEliminando = null;

function cargarUsuarios() {
    pedir('/api/usuarios', function (datos) {
        usuarios = datos;
        mostrarUsuarios();
    });
}

function mostrarUsuarios() {
    var pantalla = document.getElementById('usuarios');
    var texto = pantalla.querySelector('.toolbar .search-field').value.trim().toLowerCase();
    var html = '';

    for (var i = 0; i < usuarios.length; i++) {
        var u = usuarios[i];
        var buscable = (u.nombre + ' ' + u.apellido + ' ' + u.correo).toLowerCase();
        if (texto !== '' && buscable.indexOf(texto) === -1) { continue; }
        html += '<tr>' +
            '<td>' + u.id + '</td><td>' + esc(u.nombre) + '</td><td>' + esc(u.apellido) + '</td>' +
            '<td>' + esc(u.telefono) + '</td><td>' + esc(u.correo) + '</td><td>' + esc(u.rol) + '</td>' +
            '<td><div class="acciones">' +
            '<button class="btn-mini azul btn-editar-usuario" data-id="' + u.id + '">✏</button>' +
            '<button class="btn-mini rojo btn-eliminar-usuario" data-id="' + u.id + '">🗑</button>' +
            '</div></td></tr>';
    }
    if (html === '') {
        html = '<tr><td colspan="7" class="sin-resultados">No se encontraron usuarios.</td></tr>';
    }
    pantalla.querySelector('tbody').innerHTML = html;
}

function buscarUsuarioPorId(id) {
    for (var i = 0; i < usuarios.length; i++) {
        if (usuarios[i].id === id) { return usuarios[i]; }
    }
    return null;
}

// Los formularios tienen: select de rol, 4 campos de texto y la contraseña.
function ponerUsuarioEnFormulario(idVentana, u) {
    var ventana = document.getElementById(idVentana);
    var textos = ventana.querySelectorAll('.grid-form input[type="text"]');
    ventana.querySelector('.grid-form select').value = u.rol || '';
    textos[0].value = u.nombre || '';
    textos[1].value = u.apellido || '';
    textos[2].value = u.telefono || '';
    textos[3].value = u.correo || '';
    ventana.querySelector('.grid-form input[type="password"]').value = '';
}

function leerFormularioUsuario(idVentana) {
    var ventana = document.getElementById(idVentana);
    var textos = ventana.querySelectorAll('.grid-form input[type="text"]');
    return {
        rol: ventana.querySelector('.grid-form select').value,
        nombre: textos[0].value.trim(),
        apellido: textos[1].value.trim(),
        telefono: textos[2].value.trim(),
        correo: textos[3].value.trim(),
        contrasena: ventana.querySelector('.grid-form input[type="password"]').value
    };
}

// Buscar
(function () {
    var pantalla = document.getElementById('usuarios');
    var buscador = pantalla.querySelector('.toolbar .search-field');
    pantalla.querySelector('.toolbar .btn-primary').addEventListener('click', mostrarUsuarios);
    buscador.addEventListener('input', mostrarUsuarios);
})();

// "+ Agregar usuario" abre el formulario vacío (app.js lo abre por data-modal)
document.querySelector('#usuarios [data-modal="formUsuario"]').addEventListener('click', function () {
    ponerUsuarioEnFormulario('formUsuario', {});
});

document.getElementById('btnGuardarUsuario').addEventListener('click', function () {
    var datos = leerFormularioUsuario('formUsuario');
    enviar('POST', '/api/usuarios', datos, function () {
        cerrarVentana('formUsuario');
        cargarUsuarios();
    });
});

document.getElementById('btnGuardarUsuarioEditar').addEventListener('click', function () {
    var datos = leerFormularioUsuario('formUsuarioEditar');
    enviar('PUT', '/api/usuarios/' + idUsuarioEditando, datos, function () {
        cerrarVentana('formUsuarioEditar');
        cargarUsuarios();
    });
});

document.getElementById('btnConfirmarEliminarUsuario').addEventListener('click', function () {
    enviar('DELETE', '/api/usuarios/' + idUsuarioEliminando, null, function () {
        cerrarVentana('alertaEliminarUsuario');
        cargarUsuarios();
    });
});

// Botones de editar y eliminar dentro de la tabla
document.addEventListener('click', function (ev) {
    var boton = ev.target.closest('.btn-editar-usuario, .btn-eliminar-usuario');
    if (!boton) { return; }
    var u = buscarUsuarioPorId(Number(boton.getAttribute('data-id')));
    if (u === null) { return; }

    if (boton.classList.contains('btn-editar-usuario')) {
        idUsuarioEditando = u.id;
        ponerUsuarioEnFormulario('formUsuarioEditar', u);
        abrirVentana('formUsuarioEditar');
    } else {
        idUsuarioEliminando = u.id;
        document.querySelector('#alertaEliminarUsuario .alerta-msg').textContent =
            '¿Seguro que deseas eliminar a ' + u.nombre + ' ' + u.apellido + '?';
        abrirVentana('alertaEliminarUsuario');
    }
});

document.addEventListener('pantalla', function (ev) {
    if (ev.detail === 'usuarios') { cargarUsuarios(); }
});
