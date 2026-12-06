# ADAM IA

Asistente académico para cuentas verificadas de `@urp.edu.pe`, construido con React, TypeScript, Vite y Supabase.

```bash
npm ci
npm run dev
```

Configura el proyecto con `.env.example` y sigue las [instrucciones de Supabase y despliegue](docs/PROGRESO.md). Ejecuta `npm test` para comprobar la lógica y las migraciones de PostgreSQL.

Con Node.js 24, ejecuta `npx playwright install chromium` y `npm run test:browser` para verificar ambos portales en un navegador con datos de prueba.

La [arquitectura multiagente](docs/ARQUITECTURA-MULTIAGENTE.md) reúne el flujo de diagnóstico y planificación, el recorrido de demostración, las mediciones y el estado de Vercel. Para usar el proveedor de IA local sigue la [configuración de Deno y del modelo](docs/ASISTENTE-IA.md#desarrollo-local-con-supabase-alojado).

La [documentación de la interfaz](docs/interfaz.md) describe la navegación, las preferencias de apariencia, el mapa de cursos y las comprobaciones de esta rama.

El portal docente usa Supabase para asignar cursos y actualizar las notas que consulta cada estudiante. Ambos portales admiten acceso con contraseña o con un código por correo. [Activar el portal docente y las asignaciones](docs/PORTAL-DOCENTE.md).

En **Cuenta y contraseña**, el estudiante puede crear o cambiar su contraseña. El docente abre la misma opción desde su avatar. Desde ambos accesos, **¿Olvidaste tu contraseña?** permite restablecerla con un código de correo para una cuenta existente. Supabase Auth guarda las credenciales. Para que llegue el código, conserva `{{ .Token }}` en la plantilla **Magic Link** y verifica el envío de correo para las cuentas institucionales.
