# Interfaz de AdamIA

Rama de trabajo: `frontend/adamia-interacciones`. La interfaz se ejecuta con React 19, TypeScript y Vite.

## Componentes

| Componente | Comportamiento |
| --- | --- |
| `Layout` y `Workspace` | La barra lateral de escritorio empieza compacta. Se expande con el puntero o el foco de teclado, se cierra con Escape y puede fijarse. La expansión temporal superpone la barra sin desplazar el contenido. En móvil se usa un diálogo de navegación. |
| `Modal` y búsqueda global | Los diálogos nativos mantienen el foco dentro del panel y lo devuelven al control que los abrió. La búsqueda admite Ctrl/Cmd+K, flechas y Enter. Motion aplica una entrada breve a rutas y diálogos respetando la preferencia de movimiento reducido. |
| `DepthSurface` | Aplica perspectiva a la ilustración del inicio y una iluminación tenue a la superficie bajo el puntero. Actualiza variables CSS como máximo una vez por cuadro. La interacción se desactiva con pantallas táctiles y con movimiento reducido. |
| `CourseMap` | El mapa 2D muestra el avance real de cada curso. Los cursos con mayor avance se sitúan más cerca del centro. La lista accesible permite seleccionar y abrir todos los cursos mediante teclado. |
| `CourseScene` | React Three Fiber carga al elegir **Activar 3D**. La cámara gira en pasos discretos y la escena renderiza solo cuando cambia algo, a densidad de píxeles 1. Si falla WebGL, la interfaz vuelve a 2D. |
| `AppearanceProvider` y `AccentSetting` | Guardan el acento y el estado de la barra por perfil en el navegador. El selector acepta cualquier color y calcula variantes legibles para las superficies claras y oscuras. |

## Origen y dependencias

- **21st CLI 1.18.1 (MIT).** Se usó como catálogo principal y se revisó la implementación de la barra de referencia. La navegación adaptada vive en el código de AdamIA. [21st CLI](https://github.com/21st-dev/skill) · [Rail Panel Sidebar](https://21st.dev/@dhxwhy/components/rail-panel-sidebar).
- **React Bits y Aceternity UI.** Se usaron como referencias para la iluminación y la perspectiva. Se contrastó la licencia MIT con Commons Clause de React Bits y las condiciones publicadas para los componentes gratuitos de Aceternity. `DepthSurface` implementa ambos efectos en React y CSS, sin dependencias adicionales de esos catálogos. [Spotlight Card y licencia](https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md) · [3D Card Effect](https://ui.aceternity.com/components/3d-card-effect) · [Condiciones de Aceternity](https://ui.aceternity.com/blog/ui-libraries-for-claude-code).
- **Motion 14.14.0 (MIT).** Compatible con React 19 y Vite. Se usa para las entradas de páginas y ventanas. [Instalación oficial](https://motion.dev/docs/react-installation).
- **React Three Fiber 9.8.2, Three.js 0.187.0 y @types/three 0.187.0 (MIT).** Las versiones se fijaron y se verificaron contra los requisitos de React 19. Los paquetes se instalaron con los scripts de instalación deshabilitados. La escena no depende de un archivo 3D remoto. [Compatibilidad de Fiber](https://r3f.docs.pmnd.rs/getting-started/installation) · [Licencia de Fiber](https://github.com/pmndrs/react-three-fiber/blob/master/LICENSE) · [Licencia de Three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE).

## Datos y ejecución

Esta revisión del repositorio usa datos de demostración y `localStorage`. No contiene un cliente de Supabase ni flujo de autenticación, por lo que esas integraciones no se pueden validar aquí. El almacenamiento académico y los flujos existentes de cursos, tareas, eventos y recursos conservan su implementación.

```sh
npm ci
npm run dev
npm run build
npm run preview
```

Vite separa los archivos de la escena 3D del inicio. La advertencia de tamaño corresponde al motor de la escena, que ocupa aproximadamente 243 kB comprimidos y solo se solicita al activar 3D.

## Comprobaciones

- Compilación de producción con comprobación TypeScript mediante `npm run build`.
- Playwright con revisión visual del panel y del mapa, y comprobación de rutas en escritorio, tablet y móvil.
- Pruebas de teclado y foco, fijación de la barra, movimiento reducido, color personalizado, render 3D y carga a demanda.
- Regresión de búsqueda, cursos, tareas, calendario, recursos y ajustes en un contexto de navegador aislado.
