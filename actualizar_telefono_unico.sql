/* =====================================================================
   Actualización para una base Biblioteca_UTNG_ que YA EXISTE.
   Hace que el teléfono no se pueda repetir (es el identificador de la
   persona en "Nuevo préstamo"). No borra datos.
   ===================================================================== */
USE Biblioteca_UTNG_;
GO

-- 1. Revisa si hay teléfonos repetidos. Si sale algún renglón, corrige esos
--    usuarios en la pantalla Usuarios antes de seguir.
SELECT Telefono, COUNT(*) AS Veces
FROM Usuarios
WHERE Telefono IS NOT NULL
GROUP BY Telefono
HAVING COUNT(*) > 1;
GO

-- 2. Crea la regla (si ya existe, no hace nada)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Usuarios_Telefono')
    CREATE UNIQUE INDEX UX_Usuarios_Telefono ON Usuarios(Telefono) WHERE Telefono IS NOT NULL;
GO
