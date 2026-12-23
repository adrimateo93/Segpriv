const COOKIE_NAME = "__Host-miaula_session";
const SESSION_SECONDS = 12 * 60 * 60;

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\\+/g, "-").replace(/\\//g, "_");
}

function fromBase64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

async function createSession(secret) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const nonce = base64url(crypto.getRandomValues(new Uint8Array(24)));
  const payload = base64url(new TextEncoder().encode(expires + "." + nonce));
  const signature = new Uint8Array(await crypto.subtle.sign(
    "HMAC", await hmacKey(secret), new TextEncoder().encode(payload)));
  return { token: payload + "." + base64url(signature) };
}

async function validSession(token, secret) {
  if (!token || token.length > 1024) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  try {
    const expected = new Uint8Array(await crypto.subtle.sign(
      "HMAC", await hmacKey(secret), new TextEncoder().encode(parts[0])));
    if (!equalBytes(expected, fromBase64url(parts[1]))) return false;
    const payload = new TextDecoder().decode(fromBase64url(parts[0]));
    const expires = Number(payload.split(".")[0]);
    return Number.isSafeInteger(expires) && expires > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function response(body, status = 200, headers = {}) {
  return new Response(body, { status, headers: {
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    "Pragma": "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...headers
  }});
}

function loginPage(showError) {
  const safeMessage = showError ? '<p class="error">La contraseña no es correcta. Inténtalo de nuevo.</p>' : "";
  return `<!doctype html>
<html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#102f4c"><title>Acceso · Mi Aula de Seguridad</title>
<style>
*{box-sizing:border-box}html,body{margin:0;min-height:100%;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
body{min-height:100vh;display:grid;place-items:center;padding:24px;background:linear-gradient(145deg,#e8edf2,#d6e0e8);color:#233746}
main{width:min(100%,390px);padding:30px 24px;background:#f8fafc;border:1px solid #c5d1da;border-radius:22px;box-shadow:0 18px 55px #142b3b22;text-align:center}
img{width:88px;height:88px;object-fit:contain;background:#fff;border-radius:16px;padding:4px}
h1{font-size:25px;line-height:1.2;margin:18px 0 5px;color:#18364c}
.sub{margin:0 0 25px;color:#617383;font-size:14px}
label{display:block;text-align:left;font-size:14px;font-weight:700;margin:0 0 8px}
input{width:100%;height:52px;padding:0 14px;border:1.5px solid #aebdca;border-radius:12px;background:#fff;color:#172b3b;font-size:17px}
input:focus{outline:3px solid #9db8cb;outline-offset:2px}
button{width:100%;height:52px;margin-top:16px;border:0;border-radius:12px;background:#294e68;color:#fff;font-size:16px;font-weight:750}
.error{margin:0 0 14px;color:#a52c2c;font-size:14px}
.note{margin:20px 0 0;color:#6b7b88;font-size:12px}
</style></head><body><main>
<img src="/segpriv-logo.png" alt="Mi Aula de Seguridad">
<h1>Mi Aula de Seguridad</h1><p class="sub">Formación para Seguridad Privada</p>
<form id="login">${safeMessage}
<label for="password">Contraseña de acceso</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
<button type="submit">Entrar</button>
<p class="note">Acceso privado · Introduce la contraseña que te ha facilitado el administrador.</p>
</form></main>
<script>
document.getElementById("login").addEventListener("submit",async function(event){
 event.preventDefault();const button=this.querySelector("button");
 button.disabled=true;button.textContent="Comprobando…";
 try{
  const result=await fetch("/__auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:document.getElementById("password").value}),credentials:"same-origin"});
  if(result.ok){location.replace("/");return;}
  location.replace("/?access=denied");
 }catch(error){button.disabled=false;button.textContent="Entrar";alert("No se ha podido comprobar el acceso. Revisa tu conexión.");}
});
</script></body></html>`;
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const password = env.APP_PASSWORD;
  const sessionSecret = env.SESSION_SECRET;

  // Fallo cerrado: nunca publicar la aplicación si falta la configuración.
  if (!password || password.length < 16 || !sessionSecret || sessionSecret.length < 32) {
    return response("Acceso no configurado. El administrador debe completar APP_PASSWORD y SESSION_SECRET.", 503,
      { "Content-Type": "text/plain; charset=utf-8" });
  }

  if (url.pathname === "/__auth/login" && request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return response("Solicitud no permitida.", 403);
    let submitted = "";
    try {
      const body = await request.json();
      submitted = typeof body.password === "string" ? body.password : "";
    } catch {
      return response("Solicitud no válida.", 400);
    }
    const [expectedHash, submittedHash] = await Promise.all([
      crypto.subtle.digest("SHA-256", new TextEncoder().encode(password)),
      crypto.subtle.digest("SHA-256", new TextEncoder().encode(submitted))
    ]);
    if (!equalBytes(new Uint8Array(expectedHash), new Uint8Array(submittedHash))) {
      return response("Contraseña incorrecta.", 401);
    }
    const session = await createSession(sessionSecret);
    return response("Acceso concedido.", 200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Set-Cookie": COOKIE_NAME + "=" + session.token + "; Path=/; Max-Age=" + SESSION_SECONDS + "; HttpOnly; Secure; SameSite=Strict"
    });
  }

  if (url.pathname === "/__auth/logout" && request.method === "POST") {
    return response("Sesión cerrada.", 200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Set-Cookie": COOKIE_NAME + "=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict"
    });
  }

  // El logotipo es el único recurso público; no contiene material de estudio.
  if (url.pathname === "/segpriv-logo.png" && request.method === "GET") return context.next();

  const cookieHeader = request.headers.get("Cookie") || "";
  const cookie = cookieHeader.split(";").map(part => part.trim())
    .find(part => part.startsWith(COOKIE_NAME + "="));
  const token = cookie ? cookie.slice(COOKIE_NAME.length + 1) : "";
  if (await validSession(token, sessionSecret)) return context.next();

  if (request.method !== "GET" && request.method !== "HEAD") {
    return response("No autorizado.", 401, { "Content-Type": "text/plain; charset=utf-8" });
  }

  const denied = url.searchParams.get("access") === "denied";
  return response(loginPage(denied), 200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
  });
}
