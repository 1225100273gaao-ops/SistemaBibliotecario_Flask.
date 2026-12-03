// Funciones que comparten usuarios.js, prestamos.js y reportes.js

// Evita que un texto escrito por el usuario se interprete como HTML.
function esc(texto) {
    return String(texto === null || texto === undefined ? '' : texto)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 35 -> "$35.00"
function dinero(valor) {
    return '$' + Number(valor || 0).toFixed(2);
}

// "Vencido" -> <span class="vencido">Vencido</span>
function etiquetaEstado(estado) {
    return '<span class="' + estado.toLowerCase() + '">' + esc(estado) + '</span>';
}

// Pide datos al servidor (GET) y llama a alTerminar con el JSON.
function pedir(url, alTerminar) {
    fetch(url)
        .then(function (respuesta) { return respuesta.json(); })
        .then(alTerminar)
        .catch(function () { alert('No se pudo conectar con el servidor.'); });
}

// Envía datos al servidor (POST, PUT, DELETE). Si sale mal muestra el mensaje.
function enviar(metodo, url, datos, alTerminar) {
    fetch(url, {
        method: metodo,
        headers: { 'Content-Type': 'application/json' },
        body: datos ? JSON.stringify(datos) : null
    })
        .then(function (respuesta) { return respuesta.json(); })
        .then(function (resultado) {
            if (!resultado.ok) {
                alert(resultado.mensaje);
                return;
            }
            alTerminar(resultado);
        })
        .catch(function () { alert('No se pudo conectar con el servidor.'); });
}


// Descarga un archivo (Excel o Word) que genera el servidor.
// Si el servidor responde con un error en JSON, se muestra el mensaje.
function descargar(url) {
    fetch(url)
        .then(function (respuesta) {
            var tipo = respuesta.headers.get('Content-Type') || '';
            if (tipo.indexOf('application/json') !== -1) {
                return respuesta.json().then(function (r) { alert(r.mensaje || 'No se pudo generar el archivo.'); });
            }
            var nombre = 'archivo';
            var disposicion = respuesta.headers.get('Content-Disposition') || '';
            var m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposicion);
            if (m) { nombre = decodeURIComponent(m[1]); }
            return respuesta.blob().then(function (blob) {
                var enlace = document.createElement('a');
                enlace.href = URL.createObjectURL(blob);
                enlace.download = nombre;
                document.body.appendChild(enlace);
                enlace.click();
                document.body.removeChild(enlace);
                setTimeout(function () { URL.revokeObjectURL(enlace.href); }, 1000);
            });
        })
        .catch(function () { alert('No se pudo descargar el archivo.'); });
}


// ===================== SESIÓN =====================

// Muestra el nombre del administrador en el encabezado
function mostrarNombreAdmin() {
    var nombre = sessionStorage.getItem('adminNombre') || '';
    document.querySelectorAll('.admin-nombre').forEach(function (el) { el.textContent = nombre; });
}

document.addEventListener('pantalla', mostrarNombreAdmin);

// Cerrar sesión
document.querySelectorAll('.btn-cerrar-sesion').forEach(function (boton) {
    boton.addEventListener('click', function () {
        fetch('/api/logout', { method: 'POST' }).then(function () {
            sessionStorage.removeItem('adminId');
            sessionStorage.removeItem('adminNombre');
            location.hash = 'login';
        });
    });
});

// Al abrir la página se pregunta al servidor si la sesión sigue activa
fetch('/api/sesion')
    .then(function (respuesta) { return respuesta.json(); })
    .then(function (r) {
        var activa = document.querySelector('.screen.active');
        var idActiva = activa ? activa.id : 'login';
        if (r.ok) {
            sessionStorage.setItem('adminId', r.id);
            sessionStorage.setItem('adminNombre', r.nombre);
            mostrarNombreAdmin();
            if (idActiva === 'login') { location.hash = 'inicio'; }
        } else {
            sessionStorage.removeItem('adminId');
            sessionStorage.removeItem('adminNombre');
            if (PANTALLAS_PUBLICAS.indexOf(idActiva) === -1) { location.hash = 'login'; }
        }
    });
