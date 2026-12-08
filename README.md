# ADAM IA

## Ejecutar AdamIA

Abre la terminal en la carpeta que contiene `package.json`. Si te falta `node` o `npm`, instala [Node.js 24 LTS](https://nodejs.org/en/download/archive/v24) y vuelve a abrir la terminal.

Ejecuta el primer comando solo si faltan las dependencias. Detén cualquier servidor de AdamIA con `Ctrl+C` antes de instalarlas y espera a que la instalación termine sin errores antes de arrancar.

### Windows (PowerShell)

```powershell
npm.cmd ci
npm.cmd run dev
```

### macOS y Linux

```bash
npm ci
npm run dev
```

Para volver a abrir AdamIA, ejecuta solo el segundo comando. Abre la dirección que muestra la terminal, normalmente [http://localhost:5173](http://localhost:5173).

Para habilitar el inicio de sesión, copia `.env.example` como `.env.local`, completa `VITE_SUPABASE_PUBLISHABLE_KEY` con la clave pública de AdamIA y reinicia el programa. [Manual de configuración](docs/PROGRESO.md)
