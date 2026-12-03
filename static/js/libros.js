
var libros = [];


function cargarLibros() {
    fetch('/api/libros')
        .then(function (respuesta) { return respuesta.json(); })
        .then(function (datos) {
            libros = datos;
            actualizarTodo();
        });
}


function enviarLibro(metodo, url, libro, alTerminar) {
    fetch(url, {
        method: metodo,
        headers: { 'Content-Type': 'application/json' },
        body: libro ? JSON.stringify(libro) : null
    })
        .then(function (respuesta) { return respuesta.json(); })
        .then(function (resultado) {
            if (!resultado.ok) {
                alert(resultado.mensaje);
                return;
            }
            alTerminar();
            cargarLibros();
        });
}

var idLibroEditando = null;   // id del libro que se está editando
var idLibroEliminando = null; // id del libro que se va a eliminar

function buscarLibroPorId(id) {
    for (var i = 0; i < libros.length; i++) {
        if (libros[i].id === id) { return libros[i]; }
    }
    return null;
}

function buscarLibroPorIsbn(isbn) {
    for (var i = 0; i < libros.length; i++) {
        if (libros[i].isbn === isbn) { return libros[i]; }
    }
    return null;
}


function abrirVentana(id) { document.getElementById(id).classList.add('open'); }
function cerrarVentana(id) { document.getElementById(id).classList.remove('open'); }


// ===================== 2. INICIO DE SESIÓN =====================

document.querySelector('#login form').addEventListener('submit', function () {
    var correo = document.getElementById('loginCorreo').value.trim();
    var password = document.getElementById('loginPassword').value;
    var error = document.getElementById('loginError');

    if (correo === '' || password === '') {
        error.textContent = 'Escribe tu correo y tu contraseña.';
        return;
    }

    // Flask revisa el correo y la contraseña en la tabla Administradores.
    fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: correo, password: password })
    })
        .then(function (respuesta) { return respuesta.json(); })
        .then(function (resultado) {
            if (!resultado.ok) {
                error.textContent = 'Correo o contraseña incorrectos.';
                return;
            }
            error.textContent = '';
            document.getElementById('loginPassword').value = '';
            // Se guarda quién inició sesión (para préstamos, devoluciones y reportes).
            sessionStorage.setItem('adminId', resultado.id);
            sessionStorage.setItem('adminNombre', resultado.nombre);
            location.hash = 'inicio'; // app.js cambia de pantalla al ver el #
        });
});


// ===================== 3. TABLAS Y FILTROS =====================

// Consulta, Gestión y Consulta pública tienen los mismos filtros en el mismo
// orden, así que una sola función sirve para las tres pantallas.
function leerFiltros(pantalla) {
    var selects = pantalla.querySelectorAll('.row select');
    return {
        texto: pantalla.querySelector('.toolbar .search-field').value.trim().toLowerCase(),
        autor: pantalla.querySelector('.row .text-field').value.trim().toLowerCase(),
        editorial: selects[0].value,
        anio: selects[1].value,
        disponible: selects[2] ? selects[2].value : '' // Gestión no tiene este filtro
    };
}

function cumpleFiltros(libro, f) {
    var textoLibro = (libro.titulo + ' ' + libro.autor + ' ' + libro.editorial).toLowerCase();
    if (f.texto !== '' && textoLibro.indexOf(f.texto) === -1) { return false; }
    if (f.autor !== '' && libro.autor.toLowerCase().indexOf(f.autor) === -1) { return false; }
    if (f.editorial !== '' && libro.editorial !== f.editorial) { return false; }
    if (f.anio !== '' && libro.anio !== f.anio) { return false; }
    if (f.disponible !== '' && libro.disponible !== f.disponible) { return false; }
    return true;
}

function etiquetaDisponible(libro) {
    var clase = libro.disponible === 'Sí' ? 'si' : 'no';
    return '<span class="' + clase + '">' + libro.disponible + '</span>';
}

// Fila para Consulta y Consulta pública.
function filaConsulta(libro) {
    return '<tr>' +
        '<td>' + libro.titulo + '</td><td>' + libro.autor + '</td><td>' + libro.editorial + '</td>' +
        '<td>' + libro.clasificacion + '</td><td>' + libro.anio + '</td><td>' + libro.ubicacion + '</td>' +
        '<td>' + etiquetaDisponible(libro) + '</td>' +
        '<td><button class="btn-mini azul btn-detalle" data-id="' + libro.id + '">ℹ</button></td>' +
        '</tr>';
}

// Fila para Gestión (con editar y eliminar).
function filaGestion(libro) {
    return '<tr>' +
        '<td>' + libro.id + '</td><td>' + libro.adquisicion + '</td><td>' + libro.titulo + '</td>' +
        '<td>' + libro.autor + '</td><td>' + libro.editorial + '</td><td>' + libro.isbn + '</td>' +
        '<td>' + libro.clasificacion + '</td><td>' + libro.anio + '</td><td>' + libro.ubicacion + '</td>' +
        '<td>' + etiquetaDisponible(libro) + '</td>' +
        '<td><div class="acciones">' +
        '<button class="btn-mini azul btn-editar" data-id="' + libro.id + '">✏</button>' +
        '<button class="btn-mini rojo btn-eliminar" data-id="' + libro.id + '">🗑</button>' +
        '</div></td></tr>';
}

function mostrarTabla(idPantalla) {
    var pantalla = document.getElementById(idPantalla);
    var filtros = leerFiltros(pantalla);
    var columnas = idPantalla === 'gestion' ? 11 : 8;
    var html = '';

    for (var i = 0; i < libros.length; i++) {
        if (cumpleFiltros(libros[i], filtros)) {
            html += idPantalla === 'gestion' ? filaGestion(libros[i]) : filaConsulta(libros[i]);
        }
    }
    if (html === '') {
        html = '<tr><td colspan="' + columnas + '" class="sin-resultados">No se encontraron libros.</td></tr>';
    }
    pantalla.querySelector('tbody').innerHTML = html;
}

// Llena las listas de Editorial y Año con los valores que hay en los libros.
function llenarListas(idPantalla) {
    var selects = document.getElementById(idPantalla).querySelectorAll('.row select');
    var editoriales = [];
    var anios = [];
    for (var i = 0; i < libros.length; i++) {
        if (editoriales.indexOf(libros[i].editorial) === -1) { editoriales.push(libros[i].editorial); }
        if (anios.indexOf(libros[i].anio) === -1) { anios.push(libros[i].anio); }
    }
    editoriales.sort();
    anios.sort().reverse();
    llenarSelect(selects[0], 'Todas', editoriales);
    llenarSelect(selects[1], 'Todos', anios);
}

function llenarSelect(select, textoTodos, valores) {
    var anterior = select.value;
    var html = '<option value="">' + textoTodos + '</option>';
    for (var i = 0; i < valores.length; i++) {
        html += '<option>' + valores[i] + '</option>';
    }
    select.innerHTML = html;
    select.value = valores.indexOf(anterior) !== -1 ? anterior : '';
}

function limpiarFiltros(idPantalla) {
    var pantalla = document.getElementById(idPantalla);
    pantalla.querySelector('.toolbar .search-field').value = '';
    pantalla.querySelector('.row .text-field').value = '';
    pantalla.querySelectorAll('.row select').forEach(function (s) { s.value = ''; });
    mostrarTabla(idPantalla);
}

// Vuelve a dibujar todo lo que depende de los libros.
function actualizarTodo() {
    ['consulta', 'gestion', 'publica'].forEach(function (id) {
        llenarListas(id);
        mostrarTabla(id);
    });
    var disponibles = 0;
    for (var i = 0; i < libros.length; i++) {
        if (libros[i].disponible === 'Sí') { disponibles++; }
    }
    document.getElementById('statDisponibles').textContent = disponibles;
}

// Tarjetas de Inicio: disponibles, préstamos activos y devoluciones vencidas.
function cargarResumen() {
    fetch('/api/resumen')
        .then(function (respuesta) { return respuesta.json(); })
        .then(function (r) {
            document.getElementById('statDisponibles').textContent = r.disponibles;
            document.getElementById('statActivos').textContent = r.activos;
            document.getElementById('statVencidas').textContent = r.vencidas;
        });
}

document.addEventListener('pantalla', function (ev) {
    if (ev.detail === 'inicio') { cargarResumen(); }
    // Al volver a Consulta o Gestión se recargan los libros (pudo cambiar su disponibilidad).
    if (ev.detail === 'consulta' || ev.detail === 'gestion' || ev.detail === 'publica') { cargarLibros(); }
});

// Conecta los botones y campos de filtro de cada pantalla.
['consulta', 'gestion', 'publica'].forEach(function (id) {
    var pantalla = document.getElementById(id);
    var buscador = pantalla.querySelector('.toolbar .search-field');

    pantalla.querySelector('.toolbar .btn-primary').addEventListener('click', function () { mostrarTabla(id); });
    buscador.addEventListener('keyup', function (ev) { if (ev.key === 'Enter') { mostrarTabla(id); } });
    pantalla.querySelector('.row .text-field').addEventListener('input', function () { mostrarTabla(id); });
    pantalla.querySelectorAll('.row select').forEach(function (s) {
        s.addEventListener('change', function () { mostrarTabla(id); });
    });
    pantalla.querySelector('.row .btn-outline').addEventListener('click', function () { limpiarFiltros(id); });
});


// ===================== 4. DETALLE DEL LIBRO =====================

function mostrarDetalle(libro) {
    var ventana = document.getElementById('detalleLibro');
    var valores = ventana.querySelectorAll('.dialog-value');
    var datos = [libro.titulo, libro.autor, libro.editorial, libro.isbn,
                 libro.clasificacion, libro.anio, libro.ubicacion, libro.disponible];

    ventana.querySelector('.dialog-header').textContent = 'Detalle del libro: ' + libro.titulo;
    for (var i = 0; i < datos.length; i++) {
        valores[i].textContent = datos[i];
    }
    valores[7].className = 'dialog-value ' + (libro.disponible === 'Sí' ? 'si' : 'no');
    abrirVentana('detalleLibro');
}


// ===================== 5. GESTIÓN: AGREGAR, EDITAR, ELIMINAR =====================

// Los campos de los formularios están en este orden en el HTML.
var CAMPOS = ['adquisicion', 'titulo', 'autor', 'editorial', 'isbn', 'clasificacion', 'anio', 'ubicacion'];

function ponerDatosEnFormulario(idVentana, libro) {
    var ventana = document.getElementById(idVentana);
    var inputs = ventana.querySelectorAll('.grid-form input');
    for (var i = 0; i < CAMPOS.length; i++) {
        inputs[i].value = libro[CAMPOS[i]] || '';
        inputs[i].classList.remove('campo-error');
    }
    ventana.querySelector('.grid-form select').value = libro.disponible || 'Sí';
}

// Lee el formulario. Regresa null si falta algún dato o el año no es válido.
function leerFormulario(idVentana) {
    var ventana = document.getElementById(idVentana);
    var inputs = ventana.querySelectorAll('.grid-form input');
    var libro = {};
    var correcto = true;

    for (var i = 0; i < CAMPOS.length; i++) {
        var valor = inputs[i].value.trim();
        libro[CAMPOS[i]] = valor;
        if (valor === '') {
            inputs[i].classList.add('campo-error');
            correcto = false;
        } else {
            inputs[i].classList.remove('campo-error');
        }
    }

    // El año debe ser un número de 4 dígitos.
    var inputAnio = inputs[CAMPOS.indexOf('anio')];
    if (libro.anio !== '' && !/^\d{4}$/.test(libro.anio)) {
        inputAnio.classList.add('campo-error');
        correcto = false;
    }

    libro.disponible = ventana.querySelector('.grid-form select').value;

    if (!correcto) {
        alert('Revisa los campos marcados en rojo.');
        return null;
    }
    return libro;
}

// Paso 1 de "Agregar ejemplar": se pide el ISBN.
document.getElementById('btnBuscarIsbn').addEventListener('click', function () {
    var isbn = document.getElementById('isbnBuscar').value.trim();
    if (isbn === '') {
        alert('Escribe un ISBN.');
        return;
    }
    cerrarVentana('dialogoIsbn');

    var existente = buscarLibroPorIsbn(isbn);
    var nuevo = { isbn: isbn, disponible: 'Sí' };
    if (existente !== null) {
        // Ya existe: se copian sus datos para registrar otro ejemplar.
        nuevo = Object.assign({}, existente);
        nuevo.adquisicion = '';
        nuevo.disponible = 'Sí';
    }
    ponerDatosEnFormulario('formLibro', nuevo);
    abrirVentana('formLibro');
});

// Guardar libro nuevo.
document.getElementById('btnGuardarLibro').addEventListener('click', function () {
    var libro = leerFormulario('formLibro');
    if (libro === null) { return; }
    enviarLibro('POST', '/api/libros', libro, function () {
        cerrarVentana('formLibro');
        document.getElementById('isbnBuscar').value = '';
    });
});

// Guardar cambios de un libro editado.
document.getElementById('btnGuardarEdicion').addEventListener('click', function () {
    var datos = leerFormulario('formLibroEditar');
    if (datos === null) { return; }
    enviarLibro('PUT', '/api/libros/' + idLibroEditando, datos, function () {
        cerrarVentana('formLibroEditar');
    });
});

// Confirmar eliminación.
document.getElementById('btnConfirmarEliminar').addEventListener('click', function () {
    enviarLibro('DELETE', '/api/libros/' + idLibroEliminando, null, function () {
        cerrarVentana('alertaEliminar');
    });
});

// Botones que se crean dentro de las tablas (detalle, editar, eliminar).
document.addEventListener('click', function (ev) {
    var boton = ev.target.closest('.btn-detalle, .btn-editar, .btn-eliminar');
    if (!boton) { return; }
    var libro = buscarLibroPorId(Number(boton.getAttribute('data-id')));
    if (libro === null) { return; }

    if (boton.classList.contains('btn-detalle')) {
        mostrarDetalle(libro);
    } else if (boton.classList.contains('btn-editar')) {
        idLibroEditando = libro.id;
        ponerDatosEnFormulario('formLibroEditar', libro);
        abrirVentana('formLibroEditar');
    } else {
        idLibroEliminando = libro.id;
        document.querySelector('#alertaEliminar .alerta-msg').textContent =
            '¿Seguro que deseas eliminar "' + libro.titulo + '" del catálogo?';
        abrirVentana('alertaEliminar');
    }
});


// ===================== 6. EXPORTAR E IMPORTAR CATÁLOGO =====================

document.getElementById('btnExportarCatalogoExcel').addEventListener('click', function () {
    cerrarVentana('alertaExportar');
    descargar('/api/libros/exportar?formato=xlsx');
});

document.getElementById('btnExportarCatalogoWord').addEventListener('click', function () {
    cerrarVentana('alertaExportar');
    descargar('/api/libros/exportar?formato=docx');
});

// Al abrir "Importar" se limpia el archivo elegido antes
document.querySelector('#gestion [data-modal="alertaImportar"]').addEventListener('click', function () {
    document.getElementById('archivoImportar').value = '';
});

document.getElementById('btnImportarCatalogo').addEventListener('click', function () {
    var entrada = document.getElementById('archivoImportar');
    if (entrada.files.length === 0) {
        alert('Selecciona un archivo .xlsx, .docx o .csv.');
        return;
    }
    var datos = new FormData();
    datos.append('archivo', entrada.files[0]);

    fetch('/api/libros/importar', { method: 'POST', body: datos })
        .then(function (respuesta) { return respuesta.json(); })
        .then(function (r) {
            if (!r.ok) {
                alert(r.mensaje);
                return;
            }
            cerrarVentana('alertaImportar');
            var texto = 'Importación terminada.\n\nLibros agregados: ' + r.agregados +
                '\nOmitidos (N° de adquisición ya existente): ' + r.omitidos;
            if (r.errores.length > 0) {
                texto += '\n\nRenglones con problemas:\n' + r.errores.join('\n');
            }
            alert(texto);
            cargarLibros();
        })
        .catch(function () { alert('No se pudo conectar con el servidor.'); });
});


// ===================== ARRANQUE =====================
cargarLibros();
