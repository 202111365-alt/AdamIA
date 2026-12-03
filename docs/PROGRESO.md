# Progreso funcional de AdamIA

## 3 de diciembre de 2026

- Diseño aprobado publicado en `origin/frontend/adamia-interacciones`. GitHub confirmó el hash `d1c1b145aca1dd87ec2d3b60be8b32bbd5636a24`.
- El desarrollo funcional continúa en `feature/adamia-funcional`, sobre el mismo diseño.
- La base del acceso institucional y el almacenamiento académico está en `supabase/migrations/20261203000100_adam_academico.sql`. Auth protege las rutas y las políticas de PostgreSQL aíslan cuentas verificadas de `@urp.edu.pe`. Los cambios de tareas y sus eventos de calendario se aplican juntos.
- No se cargan cursos, actividades, notas ni conversaciones de demostración. Las preferencias de apariencia se guardan por cuenta.
- Calificaciones ponderadas y simulador con meta editable. PostgreSQL impide superar el 100 % de peso por curso. El estudio se registra en minutos.
- Recordatorios programables y alertas de entregas próximas o vencidas dentro de AdamIA. Los avisos se actualizan mientras la aplicación está abierta. No se envían correos ni notificaciones externas.
- Acceso QR entre dispositivos. El QR contiene un identificador público. La aprobación requiere una sesión URP y el código que aparece en el otro navegador. El canje es de un solo uso, requiere una prueba de 256 bits y caduca en tres minutos. La Edge Function `adam-qr` debe desplegarse en el proyecto.

## Entorno y comprobaciones

El identificador del proyecto destino es `ifsckqkuejbgtrjscugh`. Este entorno no tiene una clave publicable ni una sesión administrativa de Supabase. Las comprobaciones locales no realizan cambios en el proyecto remoto.

```sh
npm ci
npm test
npm run build
npm run dev
```
