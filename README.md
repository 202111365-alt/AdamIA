# ADAM IA

Asistente académico para cuentas verificadas de `@urp.edu.pe`, construido con React, TypeScript, Vite y Supabase.

```bash
npm ci
npm run dev
```

Configura el proyecto con `.env.example` y sigue las [instrucciones de Supabase y despliegue](docs/PROGRESO.md). Ejecuta `npm test` para comprobar la lógica y las migraciones de PostgreSQL.

La [documentación de la interfaz](docs/interfaz.md) describe la navegación, las preferencias de apariencia, el mapa de cursos y las comprobaciones de esta rama.

El portal docente usa Supabase para asignar cursos y actualizar las notas que consulta cada estudiante. Ambos portales admiten acceso con contraseña o con un código por correo. [Activar el portal docente y las asignaciones](docs/PORTAL-DOCENTE.md).
