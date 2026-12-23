# Despliegue protegido de Mi Aula de Seguridad (Cloudflare Pages)

Este repositorio conserva la aplicación actual. La protección real se activa al desplegarla en Cloudflare Pages y dejar de servir la versión pública de GitHub Pages.

## Configuración del proyecto

- Conectar el repositorio GitHub `temariosseg/Segpriv` a Cloudflare Pages.
- Framework preset: None.
- Build command: dejar vacío.
- Build output directory: `.` (raíz del repositorio).
- Production branch: `main`.

Cloudflare debe detectar y desplegar `functions/_middleware.js`. El middleware protege la página principal, el documento de la aplicación y los recursos estáticos.

## Secretos obligatorios

En Cloudflare: Workers & Pages → proyecto → Settings → Variables and Secrets → Add.

Crear ambos como **Secret** (no como variable de texto):

1. `APP_PASSWORD`: contraseña compartida de acceso. Usar una contraseña larga, única y difícil de adivinar (recomendado: 20 caracteres o más).
2. `SESSION_SECRET`: cadena aleatoria distinta, de al menos 32 caracteres.

Guardar los secretos en el entorno Production y volver a desplegar. No escribirlos en este repositorio ni compartirlos por chat.

## Funcionamiento

- La contraseña se valida en el servidor; nunca se incluye en el HTML ni en JavaScript.
- Tras validarla, se emite una cookie de sesión firmada, HttpOnly, Secure y SameSite=Strict.
- La sesión dura 12 horas; al caducar, se vuelve a pedir la contraseña.
- Las peticiones directas a `segpriv-app.html` también quedan protegidas.
- Si faltan secretos, el sistema falla cerrado y no sirve la aplicación.
- El logotipo queda público para poder mostrarlo en la pantalla de acceso.

## Antes de ponerlo en servicio

1. Comprobar la URL temporal `*.pages.dev` en Safari y en el icono instalado.
2. Verificar que la página principal y `segpriv-app.html` no se abren sin contraseña.
3. Verificar que la sesión funciona y caduca.
4. Solo después, desactivar GitHub Pages para que el enlace antiguo no siga exponiendo la aplicación.
5. Como el repositorio actual es público, cambiarlo a privado si también se quiere impedir que terceros consulten o descarguen el código y los temarios desde GitHub.

La URL `github.io` no puede quedar protegida por el middleware de Cloudflare mientras siga alojada en GitHub Pages. La nueva URL de producción será la que asigne Cloudflare Pages, salvo que se configure un dominio propio.
