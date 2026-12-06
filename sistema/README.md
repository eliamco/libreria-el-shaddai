# Sistema de inventario - Librería Cristiana El Shaddai

Base de datos nueva (Cloudflare D1) e importador del Excel.
**No modifica el Google Sheets ni la página web actual.**

## Qué hay aquí

| Carpeta o archivo | Para qué |
|---|---|
| `migraciones/` | Estructura y reglas de la base. Los cambios nuevos van en archivos numerados nuevos |
| `api/` | El servidor del panel: acceso, permisos, productos, ventas y entradas |
| `publico/` | Las pantallas del panel |
| `iniciar.bat` | Enciende el panel de prueba |
| `importador/` | Lee el Excel y prepara los datos |
| `comun/` | `equivalencias.json`: formas distintas de escribir lo mismo (RVR60 = RVR1960) |
| `pruebas/` | Comprueban las reglas (ventas, anulaciones, ofertas) |
| `datos/` | Aquí va `inventario.xlsx` (no se sube a GitHub) |
| `salida/` | `reporte.html` (ábrelo en el navegador) y `datos.sql` (no se suben a GitHub) |

## Probar el panel en tu computadora

1. Instala Node.js 22 o más nuevo (https://nodejs.org), una sola vez.
2. Doble clic en `iniciar.bat`. La primera vez tarda unos minutos.
3. Se abre http://localhost:8787. Los usuarios y la contraseña de prueba aparecen en la pantalla de ingreso (y en `pruebas/usuarios_prueba.sql`). El PIN de las empleadas de prueba es **1234**.
4. Para apagarlo, cierra la ventana negra.

Es una copia local: nada de lo que cambies se sube a internet, ni afecta tu Excel o tu página.
Para empezar de cero, borra la carpeta `.wrangler`.

Comprobaciones: `npm run probar` (reglas de la base). Con el panel encendido y una base que se pueda borrar: `node pruebas/ventas.prueba.mjs` y `node pruebas/gestion.prueba.mjs`.

## Lo que ya funciona

- Ingreso con usuario y contraseña, sin correo.
- Resumen del día y catálogo con la misma apariencia de la página.
- Fichas: crear, editar, ofertas, avisos por revisar e historial de cambios.
- Ventas con varios productos: cámara (no toma ni guarda fotos) o búsqueda, forma de pago y anulación con motivo.
- Entradas de mercadería.
- Fotos: hasta 3 por producto, y carga en lote con archivos llamados `ID`, `ID-1`, `ID-2`.
- Usuarios y PIN: jefatura maneja a las empleadas; las cuentas que entran al panel (usuario y contraseña), solo el admin.

- Existencias (jefatura): corregir cantidades, trasladar entre sucursales y ver los movimientos.
- Agotados: lista por sucursal para pedir a bodega (copiar, reporte PDF o Excel).
- Pendientes: todo lo que falta revisar, agrupado.
- Reportes: ingresos y ventas por fechas, sucursal, forma de pago, quién vendió y más vendidos; valor del inventario.
- Catálogo en tarjetas o en lista, y descarga para Excel.

Falta: publicar y conectar la página web.

Pendiente para publicar: la página web (GitHub Pages) tendrá que poder leer `/fotos/` sin iniciar sesión.

La cámara funciona en esta computadora (con webcam). En el teléfono funcionará cuando el panel esté publicado, porque los navegadores exigen una conexión segura (https).

Dentro de `publico/` van incluidos: las letras Inter y Cormorant Garamond (licencia OFL) y el lector de códigos `vendor/` (barcode-detector 3.2.5, MIT; usa ZXing-C++, Apache-2.0), y `vendor/pdf.js` (jsPDF y jspdf-autotable, MIT).

## Contraseñas al publicar

- Crear en Cloudflare el secreto `SECRETO_CLAVES` (32 caracteres o más, al azar). Si se cambia o se pierde, todas las contraseñas dejan de servir.
- Para crear el primer admin, o si se olvida su contraseña: crear el secreto `CLAVE_RECUPERACION` (16 o más), entrar como `admin` con él, poner la contraseña en "Mi cuenta" y **borrar el secreto**.
- Quien controle la cuenta de Cloudflare controla el panel: activar la verificación en dos pasos.

## Reglas de la importación

- Los ID del 1 al 134 se conservan, así los enlaces `libro.html?id=N` siguen sirviendo.
- Lo vacío se queda vacío.
- Los libros de ENTRADAS NUEVAS que no estaban en el catálogo se crean **ocultos en la web**, a partir del ID 135.
- Si una entrada ya estaba en el catálogo, sus unidades **no se suman**; queda un aviso para contar los libros.
- Si los precios no coinciden, no se elige en silencio: queda un aviso.
- Se unifica lo mismo escrito de distintas formas y "N/A" queda vacío (el reporte lo lista).

## Importante

- Nunca subas a GitHub el Excel ni la carpeta `salida/`; `.gitignore` ya lo evita.
- Si haces commit de esta carpeta, GitHub Pages también publicará el código. No pongas aquí contraseñas ni claves.
- Todavía no hay nada publicado en Cloudflare.
- `pruebas/usuarios_prueba.sql` es solo para tu computadora; nunca se carga en la base publicada.
