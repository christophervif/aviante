# Aviante · Servicios del taller

Sistema web para gestionar los servicios del taller: motos, autos, motores eléctricos, bicicletas y
cualquier otro tipo de equipo que se configure. Funciona en el celular y en el computador.

Va **aparte** del sistema de ventas. Solo **lee** el stock del sistema de ventas para elegir los repuestos;
nunca lo modifica. Cuando una orden está lista, el sistema arma un **resumen con los SKU** para que el
vendedor los registre en el sistema de ventas (así se descuenta el inventario y se factura allá).

## Qué hace

- **Órdenes de servicio** con estados: Recibido → En diagnóstico → Esperando aprobación / repuestos →
  En reparación → Listo para entregar → Entregado (o Cancelado).
- **Clientes y sus equipos** (placa, marca, modelo, año, serial/VIN), con el historial de servicios y de
  repuestos instalados en cada equipo. Se puede buscar por placa.
- **Tipos de equipo configurables** (Ajustes): moto, auto, motor eléctrico, bicicleta, otro… y los que
  agregues. Cada tipo tiene su propio **checklist de entrada y salida** (Bien / Revisar / Mal / N/A) y
  puede tener su propia tarifa por hora.
- **Mano de obra por horas**: hay una tarifa general por hora (Ajustes) y cada trabajo se cobra como
  horas × tarifa. Cada línea de la orden guarda la tarifa del momento, así que cambiar la tarifa no altera
  órdenes viejas. Las horas y la tarifa se pueden ajustar en cada orden.
- **Diagnóstico inicial** que se cobra al recibir el equipo (por ejemplo 1 h). El sistema sugiere el
  diagnóstico del tipo de equipo.
- **Catálogo de servicios** por categoría (diagnóstico, mantenimiento preventivo, reparación, adicional),
  con las horas que toma cada uno y los **repuestos e insumos que lleva** (por SKU del sistema de ventas).
  Al agregar, por ejemplo, "Mantenimiento preventivo" a una orden, entran sus horas y sus repuestos con el
  precio actual del stock. Si después se quita el servicio, sus repuestos salen con él.
- **Trabajos adicionales manuales** por horas o con valor fijo, y repuestos manuales.
- **Fotos del proceso** desde la cámara del celular (ingreso, diagnóstico, proceso, entrega), con
  **círculos rojos (solo el borde) numerados y un comentario por cada círculo**. Las marcas se guardan
  aparte de la foto original, así que se pueden corregir cuando quieras. Cada foto puede ser interna o
  visible para el cliente.
- **Repuestos desde el stock**: buscador por nombre o SKU que muestra existencias y precio del sistema de
  ventas. También se pueden agregar repuestos manuales.
- **Totales**: mano de obra + repuestos − descuento, anticipo y saldo.
- **Notas de avance**, marcadas como internas o visibles para el cliente.
- **Enlace para el cliente** (sin login) donde ve el estado, el detalle, las fotos marcadas y los avances; se envía con el
  botón de **WhatsApp** (abre WhatsApp con el mensaje listo, sin costo de API).
- **Ticket imprimible** (impresora térmica de 80 mm o carta).
- **Para ventas**: lista de órdenes listas o entregadas pendientes de pasar al sistema de ventas, con
  botones para copiar los SKU y cantidades y para marcarlas como registradas. La mano de obra sale como
  horas × valor de la hora, para registrarla igual en ventas (con `SKU_MANO_OBRA` si lo tienes). Si alguien cambia los
  repuestos después de registrarlos, la marca se quita sola y queda una nota.
- **Usuarios** con roles: administrador, mecánico y vendedor.

## Tecnología

Node.js 20 o más reciente, Express, EJS y PostgreSQL. No necesita compilación: Railway lo despliega con
`npm start`. Las tablas se crean solas al arrancar (migraciones en `src/migrations`).

Las fotos se comprimen en el teléfono (máximo 1800 px, unos 150–400 KB cada una) y se guardan en la misma
base de datos PostgreSQL. No hace falta configurar almacenamiento aparte, y los respaldos de la base de
datos incluyen las fotos. Unas 3.000 fotos ocupan cerca de 1 GB; revisa el tamaño del volumen de Postgres
en Railway a medida que crezca.

## Primeros pasos después de instalar

1. **Ajustes**: pon el valor de la hora de trabajo en soles y, si quieres, una tarifa distinta para autos u otro
   tipo. Revisa el checklist de cada tipo.
2. **Catálogo**: ajusta las horas de cada servicio y entra a cada mantenimiento preventivo para agregarle
   los repuestos que lleva (aceite, filtros, bujías…), buscándolos en tu stock.
3. **Usuarios**: crea a los mecánicos y vendedores.

---

## Subirlo a GitHub

```bash
cd aviante-servicios
git init
git add .
git commit -m "Aviante: sistema de servicios del taller"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/aviante-servicios.git
git push -u origin main
```

El archivo `.env` está en `.gitignore`, así que tus claves no se suben.

## Desplegarlo en Railway

1. En el **mismo proyecto** donde está tu sistema de ventas: **New → GitHub Repo** y elige `aviante-servicios`.
2. **New → Database → PostgreSQL**: esta es la base de datos propia del sistema de servicios.
   Es distinta de la del sistema de ventas.
3. En el servicio `aviante-servicios` → **Variables**, agrega:

   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (la base de datos nueva del paso 2) |
   | `SESSION_SECRET` | un texto largo y aleatorio |
   | `NODE_ENV` | `production` |
   | `ADMIN_EMAIL` / `ADMIN_PASSWORD` | tu usuario inicial |
   | `TALLER_NOMBRE` | el nombre de tu taller |
   | `STOCK_DATABASE_URL` | la URL de la base de datos del sistema de ventas (ver abajo) |
   | `STOCK_TABLA`, `STOCK_COL_*` | los nombres de la tabla y de las columnas de productos |

4. **Settings → Networking → Generate Domain** para tener la URL pública. Ponla también en `APP_URL`.
5. Entra con tu correo y contraseña, y revisa **Stock** en el menú: ahí ves si la conexión funciona y una
   muestra de productos.

Todas las variables opcionales están explicadas en `.env.example`.

## Conectar el stock del sistema de ventas

### Opción A: leer la base de datos directamente (recomendada)

Si el sistema de ventas usa PostgreSQL o MySQL en Railway, copia la URL de esa base de datos en
`STOCK_DATABASE_URL`. Si los dos servicios están en el mismo proyecto, puedes referenciarla así:
`${{NombreDeLaBaseDeVentas.DATABASE_URL}}`.

Luego dile al sistema cómo se llaman la tabla y las columnas. Por ejemplo, si tu tabla es
`productos(codigo, descripcion, existencias, precio_venta, activo)`:

```
STOCK_TABLA=productos
STOCK_COL_SKU=codigo
STOCK_COL_NOMBRE=descripcion
STOCK_COL_STOCK=existencias
STOCK_COL_PRECIO=precio_venta
STOCK_FILTRO_SQL=activo = true
```

Las consultas siempre van dentro de una transacción de **solo lectura**. Para más seguridad, crea un
usuario que solo pueda leer esa tabla y usa sus credenciales en la URL:

```sql
-- PostgreSQL (en la base de datos de ventas)
CREATE ROLE servicios_lectura LOGIN PASSWORD 'una-clave-larga';
GRANT USAGE ON SCHEMA public TO servicios_lectura;
GRANT SELECT ON productos TO servicios_lectura;
```

```sql
-- MySQL
CREATE USER 'servicios_lectura'@'%' IDENTIFIED BY 'una-clave-larga';
GRANT SELECT ON ventas.productos TO 'servicios_lectura'@'%';
```

### Opción B: un endpoint de tu sistema de ventas

Si prefieres que el sistema de ventas exponga sus productos por HTTP:

```
STOCK_API_URL=https://tu-sistema-de-ventas.up.railway.app/api/productos
STOCK_API_KEY=tu-key
STOCK_API_HEADER=x-api-key        # o Authorization (se envía como "Bearer <key>")
STOCK_API_PARAM_BUSQUEDA=q        # se llama como ...?q=cadena
```

La respuesta puede ser una lista JSON o un objeto con `data`, `items`, `products` o `productos`.
Las columnas `STOCK_COL_*` indican qué campo leer, y admiten campos anidados como `inventario.disponible`.

Sin ninguna de las dos opciones el sistema arranca en **modo demo** con productos de ejemplo, para que
lo puedas probar.

## Correrlo en tu computador

```bash
cp .env.example .env     # y edita DATABASE_URL y lo demás
npm install
npm run dev
```

Abre http://localhost:3000.

## Estructura

```
src/
  server.js          arranque, sesiones y rutas
  migrations/        tablas (se aplican solas al iniciar)
  stock/             conector de solo lectura al inventario (db / api / demo)
  ordenes.js         carga de órdenes, totales y "agregar servicio del catálogo"
  config.js          tarifa por hora y tipos de equipo
  routes/            ordenes, fotos, catalogo, clientes, inicio (tablero, ventas, API), admin, publico
  public/anotar.js   editor de círculos y comentarios sobre las fotos
  views/             pantallas (EJS)
  public/            estilos y JavaScript del navegador
```

## Informe técnico con Claude

En cada orden, **Informe técnico** abre una pantalla para revisar los textos (servicio solicitado, diagnóstico,
observaciones, descripción y comentarios de cada foto) y genera un PDF con la marca, los trabajos realizados,
las fotos con sus círculos y comentarios, el detalle de montos, el próximo mantenimiento y la garantía.

El botón **✨ Mejorar textos** usa la API de Claude para corregir la redacción y proponer un resumen y
recomendaciones, sin inventar datos. Siempre se revisa antes de generar el PDF. Para activarlo:

1. Crea una cuenta en console.anthropic.com, carga crédito y crea una **API key**.
2. En Railway → aviante → Variables: `ANTHROPIC_API_KEY=sk-ant-...`

## Copia automática en OneDrive

Las fotos (original y con marcas, más un .txt con los comentarios), las fotos de motores y los informes PDF
se copian solos a **OneDrive › Aplicaciones › (nombre de la app) › Ordenes/AAAA/OS-0000 - Cliente**. El portal
solo puede escribir en esa carpeta.

1. Entra a **portal.azure.com** con tu cuenta Microsoft → **Microsoft Entra ID → App registrations → New registration**.
   - Nombre: `Aviante Portal` (así se llamará la carpeta).
   - Tipos de cuenta: **Accounts in any organizational directory and personal Microsoft accounts**.
   - Redirect URI: plataforma **Web**, `https://portal.aviante.pe/config/nube/onedrive/callback`.
2. Copia el **Application (client) ID** → variable `MS_CLIENT_ID`.
3. **Certificates & secrets → New client secret** → copia el *Value* → variable `MS_CLIENT_SECRET`
   (anota cuándo vence para renovarlo).
4. **API permissions → Add → Microsoft Graph → Delegated**: `Files.ReadWrite.AppFolder`, `offline_access`, `User.Read`.
5. En el portal: **Ajustes → Conectar OneDrive** e inicia sesión con tu cuenta. Con **Copiar todo lo existente**
   se suben también las fotos anteriores.

## Ideas para después

- Aprobación de presupuesto por parte del cliente desde su enlace.
- Agenda de citas y recordatorios de mantenimiento.
- Comisiones de mecánicos.
- Descontar el stock automáticamente, si más adelante quieres que este sistema escriba en el de ventas.
