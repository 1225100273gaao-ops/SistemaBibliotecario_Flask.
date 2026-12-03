/* =====================================================================
   SISTEMA BIBLIOTECARIO UTNG - BASE DE DATOS (SQL Server)
   Archivo: Biblioteca_UTNG_.sql
   Ejecutar completo en SQL Server Management Studio (F5).

   OJO: si la base Biblioteca_UTNG_ ya existe, este script la BORRA y
   la vuelve a crear con los datos de ejemplo.

   Tablas:
     Roles             reglas de préstamo por tipo de usuario
     Usuarios          administradores, docentes y alumnos
     Libros            catálogo (cada fila es un ejemplar físico)
     Prestamos         encabezado del préstamo
     DetallePrestamo   libros incluidos en cada préstamo
     Devoluciones      registro de cada devolución

   Vistas:
     Administradores   la usa /api/login de app.py
     vw_Prestamos      pantalla Préstamos y reporte de préstamos
     vw_Devoluciones   reporte de devoluciones
     vw_Adeudos        botón Adeudos y reporte de adeudos
     vw_ResumenInicio  tarjetas de la pantalla Inicio

   Procedimientos:
     sp_CrearPrestamo, sp_RegistrarDevolucion, sp_MarcarMultaPagada
   ===================================================================== */

USE master;
GO

IF DB_ID('Biblioteca_UTNG_') IS NOT NULL
BEGIN
    ALTER DATABASE Biblioteca_UTNG_ SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE Biblioteca_UTNG_;
END
GO

CREATE DATABASE Biblioteca_UTNG_;
GO

USE Biblioteca_UTNG_;
GO


/* =====================================================================
   1. TABLAS
   ===================================================================== */

-- Tipos de usuario y sus reglas de préstamo
CREATE TABLE Roles (
    Id            INT IDENTITY(1,1) PRIMARY KEY,
    Nombre        NVARCHAR(30)  NOT NULL UNIQUE,
    PuedePedir    BIT           NOT NULL DEFAULT 1,   -- ¿puede llevarse libros?
    DiasPrestamo  INT           NOT NULL DEFAULT 7,   -- días antes de vencer
    MaxLibros     INT           NOT NULL DEFAULT 3,   -- libros por préstamo
    MultaPorDia   DECIMAL(8,2)  NOT NULL DEFAULT 0,   -- $ por día de retraso
    CONSTRAINT CK_Roles_Dias  CHECK (DiasPrestamo >= 0),
    CONSTRAINT CK_Roles_Max   CHECK (MaxLibros >= 0),
    CONSTRAINT CK_Roles_Multa CHECK (MultaPorDia >= 0)
);
GO

-- Personas del sistema (Usuarios de la pantalla Usuarios y quienes piden préstamos)
CREATE TABLE Usuarios (
    Id          INT IDENTITY(1,1) PRIMARY KEY,
    IdRol       INT            NOT NULL,
    Nombre      NVARCHAR(60)   NOT NULL,
    Apellido    NVARCHAR(80)   NOT NULL,
    Telefono    NVARCHAR(15)   NULL,
    Correo      NVARCHAR(120)  NULL,      -- opcional en "Nuevo préstamo"
    Contrasena  NVARCHAR(100)  NULL,      -- obligatoria solo para administradores
    FechaAlta   DATETIME       NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_Usuarios_Roles FOREIGN KEY (IdRol) REFERENCES Roles(Id)
);
GO

-- El correo no se puede repetir (pero puede quedar vacío)
CREATE UNIQUE INDEX UX_Usuarios_Correo ON Usuarios(Correo) WHERE Correo IS NOT NULL;
GO

-- El teléfono identifica a la persona en "Nuevo préstamo": tampoco se puede repetir
CREATE UNIQUE INDEX UX_Usuarios_Telefono ON Usuarios(Telefono) WHERE Telefono IS NOT NULL;
GO

-- Catálogo. Las columnas son las mismas que usa app.py.
-- Cada fila es un ejemplar; varios ejemplares pueden compartir el ISBN.
CREATE TABLE Libros (
    Id             INT IDENTITY(1,1) PRIMARY KEY,
    Adquisicion    NVARCHAR(20)   NOT NULL,
    Titulo         NVARCHAR(200)  NOT NULL,
    Autor          NVARCHAR(150)  NOT NULL,
    Editorial      NVARCHAR(100)  NOT NULL,
    ISBN           NVARCHAR(20)   NOT NULL,
    Clasificacion  NVARCHAR(50)   NOT NULL,
    Anio           SMALLINT       NOT NULL,
    Ubicacion      NVARCHAR(50)   NOT NULL,
    Disponible     BIT            NOT NULL DEFAULT 1,
    CONSTRAINT UQ_Libros_Adquisicion UNIQUE (Adquisicion),   -- app.py avisa si se repite
    CONSTRAINT CK_Libros_Anio CHECK (Anio BETWEEN 1450 AND 2100)
);
GO

CREATE INDEX IX_Libros_ISBN ON Libros(ISBN);
GO

-- Encabezado del préstamo
CREATE TABLE Prestamos (
    Id               INT IDENTITY(1,1) PRIMARY KEY,
    IdUsuario        INT      NOT NULL,   -- quien se lleva los libros
    IdAdministrador  INT      NULL,       -- quien registró el préstamo
    FechaPrestamo    DATE     NOT NULL DEFAULT CAST(GETDATE() AS DATE),
    FechaVence       DATE     NOT NULL,
    MultaPagada      BIT      NOT NULL DEFAULT 0,   -- botón "Marcar pagada"
    CONSTRAINT FK_Prestamos_Usuario FOREIGN KEY (IdUsuario)       REFERENCES Usuarios(Id),
    CONSTRAINT FK_Prestamos_Admin   FOREIGN KEY (IdAdministrador) REFERENCES Usuarios(Id),
    CONSTRAINT CK_Prestamos_Fechas  CHECK (FechaVence >= FechaPrestamo)
);
GO

-- Libros que van en cada préstamo.
-- Esta FK es la que impide borrar un libro que aparece en un préstamo
-- (app.py muestra "No se puede eliminar: este libro aparece en un préstamo.").
CREATE TABLE DetallePrestamo (
    IdPrestamo  INT NOT NULL,
    IdLibro     INT NOT NULL,
    Cantidad    INT NOT NULL DEFAULT 1,
    CONSTRAINT PK_DetallePrestamo PRIMARY KEY (IdPrestamo, IdLibro),
    CONSTRAINT FK_Detalle_Prestamo FOREIGN KEY (IdPrestamo) REFERENCES Prestamos(Id) ON DELETE CASCADE,
    CONSTRAINT FK_Detalle_Libro    FOREIGN KEY (IdLibro)    REFERENCES Libros(Id),
    CONSTRAINT CK_Detalle_Cantidad CHECK (Cantidad = 1)   -- cada fila de Libros es un solo ejemplar
);
GO

-- Una devolución por préstamo
CREATE TABLE Devoluciones (
    Id               INT IDENTITY(1,1) PRIMARY KEY,
    IdPrestamo       INT            NOT NULL UNIQUE,
    IdAdministrador  INT            NULL,
    FechaDevolucion  DATE           NOT NULL DEFAULT CAST(GETDATE() AS DATE),
    DiasRetraso      INT            NOT NULL DEFAULT 0,
    Multa            DECIMAL(8,2)   NOT NULL DEFAULT 0,
    EstadoLibro      NVARCHAR(20)   NOT NULL DEFAULT N'Buen estado',
    Observaciones    NVARCHAR(250)  NULL,
    CONSTRAINT FK_Devoluciones_Prestamo FOREIGN KEY (IdPrestamo)      REFERENCES Prestamos(Id),
    CONSTRAINT FK_Devoluciones_Admin    FOREIGN KEY (IdAdministrador) REFERENCES Usuarios(Id),
    CONSTRAINT CK_Devoluciones_Estado   CHECK (EstadoLibro IN (N'Buen estado', N'Dañado', N'Perdido')),
    CONSTRAINT CK_Devoluciones_Retraso  CHECK (DiasRetraso >= 0),
    CONSTRAINT CK_Devoluciones_Multa    CHECK (Multa >= 0)
);
GO


/* =====================================================================
   2. TRIGGERS (mantienen al día Libros.Disponible)
   ===================================================================== */

-- Al agregar libros a un préstamo: revisa reglas y marca los libros como no disponibles
CREATE TRIGGER trg_DetallePrestamo_Insert
ON DetallePrestamo
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    -- El libro debe estar disponible
    IF EXISTS (SELECT 1 FROM inserted i JOIN Libros l ON l.Id = i.IdLibro WHERE l.Disponible = 0)
    BEGIN
        RAISERROR (N'Uno de los libros no está disponible.', 16, 1);
        ROLLBACK TRANSACTION;
        RETURN;
    END

    -- No pasar el máximo de libros que permite el rol
    IF EXISTS (
        SELECT 1
        FROM Prestamos p
        JOIN Usuarios u ON u.Id = p.IdUsuario
        JOIN Roles r    ON r.Id = u.IdRol
        WHERE p.Id IN (SELECT IdPrestamo FROM inserted)
          AND (SELECT COUNT(*) FROM DetallePrestamo d WHERE d.IdPrestamo = p.Id) > r.MaxLibros
    )
    BEGIN
        RAISERROR (N'El préstamo supera el número de libros permitido para este rol.', 16, 1);
        ROLLBACK TRANSACTION;
        RETURN;
    END

    UPDATE Libros SET Disponible = 0
    WHERE Id IN (SELECT IdLibro FROM inserted);
END
GO

-- Si se quita un libro de un préstamo que aún no se devuelve, vuelve a estar disponible
CREATE TRIGGER trg_DetallePrestamo_Delete
ON DetallePrestamo
AFTER DELETE
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE Libros SET Disponible = 1
    WHERE Id IN (
        SELECT d.IdLibro FROM deleted d
        WHERE NOT EXISTS (SELECT 1 FROM Devoluciones dv WHERE dv.IdPrestamo = d.IdPrestamo)
    );
END
GO

-- Al registrar la devolución: los libros vuelven a estar disponibles (excepto si se perdieron)
CREATE TRIGGER trg_Devoluciones_Insert
ON Devoluciones
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE l SET Disponible = 1
    FROM Libros l
    JOIN DetallePrestamo d ON d.IdLibro = l.Id
    JOIN inserted i        ON i.IdPrestamo = d.IdPrestamo
    WHERE i.EstadoLibro <> N'Perdido';
END
GO


/* =====================================================================
   3. VISTAS
   ===================================================================== */

-- La usa app.py en el login:
--   SELECT Nombre FROM Administradores WHERE Correo = ? AND Contrasena = ?
-- Los administradores se dan de alta en la pantalla Usuarios con rol "Administrador".
CREATE VIEW Administradores
AS
SELECT u.Id,
       u.Nombre + N' ' + u.Apellido AS Nombre,
       u.Correo,
       u.Contrasena
FROM Usuarios u
JOIN Roles r ON r.Id = u.IdRol
WHERE r.Nombre = N'Administrador';
GO

-- Préstamos con estado y multa calculados al día de hoy.
-- Columnas = tabla de la pantalla Préstamos (Id, Libros, Usuario, Rol, Préstamo, Vence, Estado, Multa)
CREATE VIEW vw_Prestamos
AS
SELECT p.Id,
       primero.Titulo
         + CASE WHEN cuenta.Total > 1
                THEN N' (+' + CAST(cuenta.Total - 1 AS NVARCHAR(5)) + N')' ELSE N'' END AS Libros,
       cuenta.Total                    AS TotalLibros,
       p.IdUsuario,
       u.Nombre + N' ' + u.Apellido    AS Usuario,
       r.Nombre                        AS Rol,
       p.FechaPrestamo,
       p.FechaVence,
       dv.FechaDevolucion,
       CASE WHEN dv.Id IS NOT NULL                       THEN N'Devuelto'
            WHEN CAST(GETDATE() AS DATE) > p.FechaVence  THEN N'Vencido'
            ELSE N'Activo' END                                         AS Estado,
       CASE WHEN dv.Id IS NOT NULL THEN dv.DiasRetraso
            WHEN CAST(GETDATE() AS DATE) > p.FechaVence
                 THEN DATEDIFF(DAY, p.FechaVence, CAST(GETDATE() AS DATE))
            ELSE 0 END                                                 AS DiasRetraso,
       CAST(CASE WHEN dv.Id IS NOT NULL THEN dv.Multa
                 WHEN CAST(GETDATE() AS DATE) > p.FechaVence
                      THEN DATEDIFF(DAY, p.FechaVence, CAST(GETDATE() AS DATE)) * r.MultaPorDia
                 ELSE 0 END AS DECIMAL(8,2))                           AS Multa,
       p.MultaPagada
FROM Prestamos p
JOIN Usuarios u ON u.Id = p.IdUsuario
JOIN Roles r    ON r.Id = u.IdRol
LEFT JOIN Devoluciones dv ON dv.IdPrestamo = p.Id
OUTER APPLY (SELECT COUNT(*) AS Total FROM DetallePrestamo d WHERE d.IdPrestamo = p.Id) cuenta
OUTER APPLY (SELECT TOP 1 l.Titulo
             FROM DetallePrestamo d JOIN Libros l ON l.Id = d.IdLibro
             WHERE d.IdPrestamo = p.Id
             ORDER BY l.Id) primero;
GO

-- Reporte de devoluciones
CREATE VIEW vw_Devoluciones
AS
SELECT vp.Id,
       vp.Libros,
       vp.Usuario,
       vp.Rol,
       vp.FechaPrestamo,
       vp.FechaVence        AS FechaVencia,
       dv.FechaDevolucion,
       dv.DiasRetraso,
       dv.Multa,
       dv.EstadoLibro,
       dv.Observaciones
FROM Devoluciones dv
JOIN vw_Prestamos vp ON vp.Id = dv.IdPrestamo;
GO

-- Adeudos: préstamos vencidos sin devolver, o devueltos con multa sin pagar
CREATE VIEW vw_Adeudos
AS
SELECT Id, Libros, IdUsuario, Usuario, Rol, FechaVence AS FechaVencia,
       DiasRetraso, Estado, Multa
FROM vw_Prestamos
WHERE MultaPagada = 0
  AND (Estado = N'Vencido' OR (Estado = N'Devuelto' AND Multa > 0));
GO

-- Tarjetas de la pantalla Inicio
CREATE VIEW vw_ResumenInicio
AS
SELECT (SELECT COUNT(*) FROM Libros WHERE Disponible = 1)            AS MaterialesDisponibles,
       (SELECT COUNT(*) FROM vw_Prestamos WHERE Estado <> N'Devuelto') AS PrestamosActivos,
       (SELECT COUNT(*) FROM vw_Prestamos WHERE Estado = N'Vencido')   AS DevolucionesVencidas;
GO


/* =====================================================================
   4. PROCEDIMIENTOS ALMACENADOS
   ===================================================================== */

-- Crea el encabezado del préstamo con la fecha de vencimiento según el rol.
-- Después se insertan los libros en DetallePrestamo.
-- Ejemplo:
--   DECLARE @id INT;
--   EXEC sp_CrearPrestamo @IdUsuario = 2, @IdAdministrador = 1, @IdPrestamo = @id OUTPUT;
--   INSERT INTO DetallePrestamo (IdPrestamo, IdLibro) VALUES (@id, 1);
CREATE PROCEDURE sp_CrearPrestamo
    @IdUsuario        INT,
    @IdAdministrador  INT = NULL,
    @IdPrestamo       INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Dias INT, @Puede BIT;
    SELECT @Dias = r.DiasPrestamo, @Puede = r.PuedePedir
    FROM Usuarios u JOIN Roles r ON r.Id = u.IdRol
    WHERE u.Id = @IdUsuario;

    IF @Dias IS NULL
    BEGIN
        RAISERROR (N'El usuario no existe.', 16, 1);
        RETURN;
    END
    IF @Puede = 0
    BEGIN
        RAISERROR (N'Este rol no puede pedir préstamos.', 16, 1);
        RETURN;
    END
    IF EXISTS (SELECT 1 FROM vw_Adeudos WHERE IdUsuario = @IdUsuario)
    BEGIN
        RAISERROR (N'El usuario tiene adeudos pendientes.', 16, 1);
        RETURN;
    END

    INSERT INTO Prestamos (IdUsuario, IdAdministrador, FechaPrestamo, FechaVence)
    VALUES (@IdUsuario, @IdAdministrador, CAST(GETDATE() AS DATE),
            DATEADD(DAY, @Dias, CAST(GETDATE() AS DATE)));

    SET @IdPrestamo = SCOPE_IDENTITY();
END
GO

-- Registra la devolución calculando retraso y multa automáticamente
-- Ejemplo: EXEC sp_RegistrarDevolucion 1, N'Buen estado', N'Sin observaciones', 1;
CREATE PROCEDURE sp_RegistrarDevolucion
    @IdPrestamo       INT,
    @EstadoLibro      NVARCHAR(20)  = N'Buen estado',
    @Observaciones    NVARCHAR(250) = NULL,
    @IdAdministrador  INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (SELECT 1 FROM Devoluciones WHERE IdPrestamo = @IdPrestamo)
    BEGIN
        RAISERROR (N'Este préstamo ya fue devuelto.', 16, 1);
        RETURN;
    END

    DECLARE @Vence DATE, @MultaDia DECIMAL(8,2), @Hoy DATE = CAST(GETDATE() AS DATE), @Retraso INT;

    SELECT @Vence = p.FechaVence, @MultaDia = r.MultaPorDia
    FROM Prestamos p
    JOIN Usuarios u ON u.Id = p.IdUsuario
    JOIN Roles r    ON r.Id = u.IdRol
    WHERE p.Id = @IdPrestamo;

    IF @Vence IS NULL
    BEGIN
        RAISERROR (N'El préstamo no existe.', 16, 1);
        RETURN;
    END

    SET @Retraso = CASE WHEN @Hoy > @Vence THEN DATEDIFF(DAY, @Vence, @Hoy) ELSE 0 END;

    INSERT INTO Devoluciones (IdPrestamo, IdAdministrador, FechaDevolucion,
                              DiasRetraso, Multa, EstadoLibro, Observaciones)
    VALUES (@IdPrestamo, @IdAdministrador, @Hoy,
            @Retraso, @Retraso * @MultaDia, @EstadoLibro, @Observaciones);
END
GO

-- Botón "Marcar pagada" de la ventana Adeudos
CREATE PROCEDURE sp_MarcarMultaPagada
    @IdPrestamo INT
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE Prestamos SET MultaPagada = 1 WHERE Id = @IdPrestamo;
END
GO


/* =====================================================================
   5. DATOS DE EJEMPLO (los mismos que muestra el diseño)
   ===================================================================== */

-- Reglas de préstamo (ajústalas a las de la biblioteca)
INSERT INTO Roles (Nombre, PuedePedir, DiasPrestamo, MaxLibros, MultaPorDia) VALUES
(N'Administrador',     0,  0, 0, 0.00),
(N'Docente',           1,  7, 5, 2.00),
(N'Alumno',            1,  7, 3, 5.00),
(N'Alumno en Estadía', 1, 30, 5, 5.00);
GO

-- Usuarios (Id 1..9). Contraseñas en texto plano porque así las compara app.py.
INSERT INTO Usuarios (IdRol, Nombre, Apellido, Telefono, Correo, Contrasena) VALUES
(1, N'Laura',   N'Gómez Prieto', N'4621234567', N'laura.gomez@utng.edu.mx',          N'1234'),
(3, N'Ana',     N'López Ruiz',   N'4627654321', N'ana.lopez@alumno.utng.edu.mx',     NULL),
(2, N'Carlos',  N'Méndez Soto',  N'4621112233', N'carlos.mendez@utng.edu.mx',        NULL),
(4, N'María',   N'Torres Gil',   N'4624445566', N'maria.torres@alumno.utng.edu.mx',  NULL),
(3, N'Luis',    N'Ramírez Cano', N'4627778899', N'luis.ramirez@alumno.utng.edu.mx',  NULL),
(2, N'Jorge',   N'Salazar Vega', N'4629990011', N'jorge.salazar@utng.edu.mx',        NULL),
(3, N'Daniela', N'Cruz Ortiz',   N'4622223344', N'daniela.cruz@alumno.utng.edu.mx',  NULL),
(1, N'Administrador', N'UTNG',   NULL,          N'admin@utng.edu.mx',                N'1234'),  -- usuario del README
(3, N'Sofía',   N'Hernández Paz', NULL,         N'sofia.hernandez@alumno.utng.edu.mx', NULL);  -- aparece en Préstamos
GO

-- Catálogo (Id 1..11). Todos entran disponibles; los triggers apagan los que estén prestados.
INSERT INTO Libros (Adquisicion, Titulo, Autor, Editorial, ISBN, Clasificacion, Anio, Ubicacion) VALUES
(N'ADQ-0001', N'Introducción a los algoritmos',    N'Thomas H. Cormen',    N'MIT Press',      N'9780262033848', N'QA76.6 C67',      2009, N'Estante A-1'),
(N'ADQ-0002', N'Estructuras de datos en Java',     N'Mark Allen Weiss',    N'Pearson',        N'9780132576277', N'QA76.73 J38',     2012, N'Estante A-2'),
(N'ADQ-0003', N'Ingeniería del software',          N'Ian Sommerville',     N'Pearson',        N'9780137035151', N'QA76.758 S66',    2011, N'Estante B-1'),
(N'ADQ-0004', N'Base de datos: diseño y gestión',  N'Thomas Connolly',     N'Addison-Wesley', N'9780321210258', N'QA76.9 D3 C66',   2005, N'Estante B-3'),
(N'ADQ-0005', N'Código limpio',                    N'Robert C. Martin',    N'Prentice Hall',  N'9780132350884', N'QA76.76 C67',     2008, N'Estante A-4'),
(N'ADQ-0006', N'Redes de computadoras',            N'Andrew S. Tanenbaum', N'Pearson',        N'9780132126953', N'TK5105.5 T36',    2012, N'Estante C-1'),
(N'ADQ-0007', N'Cálculo de una variable',          N'James Stewart',       N'Cengage',        N'9781305270336', N'QA303 S74',       2018, N'Estante D-2'),
(N'ADQ-0008', N'Física universitaria',             N'Hugh D. Young',       N'Pearson',        N'9780321696861', N'QC21.3 Y68',      2013, N'Estante D-5'),
(N'ADQ-0009', N'Matemáticas discretas',            N'Kenneth H. Rosen',    N'McGraw-Hill',    N'9780072880083', N'QA39.3 R67',      2004, N'Estante D-3'),
(N'ADQ-0010', N'Sistemas operativos modernos',     N'Andrew S. Tanenbaum', N'Pearson',        N'9780136006633', N'QA76.76 O63 T36', 2009, N'Estante C-2'),
(N'ADQ-0011', N'Código limpio',                    N'Robert C. Martin',    N'Prentice Hall',  N'9780132350884', N'QA76.76 C67',     2008, N'Estante A-4');  -- 2º ejemplar
GO

-- Préstamos (Id 1..7), registrados por Laura (Id 1)
INSERT INTO Prestamos (IdUsuario, IdAdministrador, FechaPrestamo, FechaVence, MultaPagada) VALUES
(2, 1, '2026-10-12', '2026-10-19', 0),   -- 1 Ana     · Código limpio
(3, 1, '2026-10-14', '2026-10-21', 0),   -- 2 Carlos  · Redes de computadoras
(4, 1, '2026-10-20', '2026-11-19', 0),   -- 3 María   · Ingeniería del software (+1)
(5, 1, '2026-10-22', '2026-10-29', 0),   -- 4 Luis    · Cálculo de una variable
(9, 1, '2026-10-05', '2026-10-12', 0),   -- 5 Sofía   · Física universitaria
(6, 1, '2026-10-23', '2026-10-30', 0),   -- 6 Jorge   · Sistemas operativos modernos
(7, 1, '2026-10-01', '2026-10-08', 1);   -- 7 Daniela · Matemáticas discretas (multa ya pagada)
GO

INSERT INTO DetallePrestamo (IdPrestamo, IdLibro) VALUES
(1, 5),            -- Código limpio (ADQ-0005)
(2, 6),            -- Redes de computadoras
(3, 3), (3, 4),    -- Ingeniería del software + Base de datos
(4, 7),            -- Cálculo de una variable
(5, 8),            -- Física universitaria
(6, 10),           -- Sistemas operativos modernos
(7, 9);            -- Matemáticas discretas
GO

-- Devoluciones de los préstamos 5 y 7
INSERT INTO Devoluciones (IdPrestamo, IdAdministrador, FechaDevolucion, DiasRetraso, Multa, EstadoLibro, Observaciones) VALUES
(5, 1, '2026-10-11', 0,  0.00, N'Buen estado', N'Buen estado'),
(7, 1, '2026-10-11', 3, 15.00, N'Dañado',      N'Hojas manchadas');
GO


/* =====================================================================
   6. PRUEBAS RÁPIDAS (puedes borrarlas)
   ===================================================================== */
SELECT Nombre FROM Administradores WHERE Correo = 'admin@utng.edu.mx' AND Contrasena = '1234';
SELECT * FROM vw_ResumenInicio;
SELECT * FROM vw_Prestamos ORDER BY Id;
SELECT * FROM vw_Adeudos;
SELECT Id, Adquisicion, Titulo, Disponible FROM Libros ORDER BY Id;
GO
