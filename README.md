# ADAM IA

Asistente académico para cuentas verificadas de `@urp.edu.pe`, construido con React, TypeScript, Vite y Supabase.

```bash
npm ci
npm run dev
```

Configura el proyecto con `.env.example` y sigue las [instrucciones de Supabase y despliegue](docs/PROGRESO.md). Ejecuta `npm test` para comprobar la lógica y las migraciones de PostgreSQL.

La [documentación de la interfaz](docs/interfaz.md) describe la navegación, las preferencias de apariencia, el mapa de cursos y las comprobaciones de esta rama.

La [arquitectura multiagente](docs/ARQUITECTURA-MULTIAGENTE.md) documenta el planificador del estudiante, la demostración, las decisiones de diseño y las pruebas.

El [portal docente](docs/PORTAL-DOCENTE.md) incorpora datos, análisis de riesgo, alertas y seguimiento. Incluye una demostración en `/docente/demo/acceso` y una migración independiente para activar el módulo con RLS en Supabase.
