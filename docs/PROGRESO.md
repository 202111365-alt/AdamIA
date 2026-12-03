# Progreso funcional de AdamIA

## 3 de diciembre de 2026

- Diseño aprobado publicado en `origin/frontend/adamia-interacciones`. GitHub confirmó el hash `d1c1b145aca1dd87ec2d3b60be8b32bbd5636a24`.
- El desarrollo funcional continúa en `feature/adamia-funcional`, sobre el mismo diseño.
- La base del acceso institucional y el almacenamiento académico está en `supabase/migrations/20261203000100_adam_academico.sql`. Auth protege las rutas y las políticas de PostgreSQL aíslan cuentas verificadas de `@urp.edu.pe`. Los cambios de tareas y sus eventos de calendario se aplican juntos.
- No se cargan cursos, actividades, notas ni conversaciones de demostración. Las preferencias de apariencia se guardan por cuenta.

## Entorno y comprobaciones

El identificador del proyecto destino es `ifsckqkuejbgtrjscugh`. Este entorno no tiene una clave publicable ni una sesión administrativa de Supabase. Las comprobaciones locales no realizan cambios en el proyecto remoto.

```sh
npm ci
npm test
npm run build
npm run dev
```
