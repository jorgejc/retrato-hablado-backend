# Retratos Hablados con IA. Backend

Servidor en Node.js y Express que sostiene el prototipo de generación automática de retratos hablados desarrollado como producto del Trabajo Final de Maestría en Ingeniería de Software. Recibe las solicitudes del frontend, procesa la descripción del testigo con un modelo de lenguaje, arma el prompt final y pide la imagen a un servicio de generación. Su razón de ser es mantener las credenciales de las APIs fuera del navegador.

Repositorio del frontend: agregar aquí el enlace al repositorio del cliente React.

## Cómo funciona

El sistema trabaja en dos etapas desacopladas.

La primera es el módulo de procesamiento de lenguaje natural. Cuando el operador usa el modo testigo, el servidor envía la descripción escrita a Claude, el modelo de lenguaje de Anthropic, que extrae los rasgos faciales mencionados y devuelve un prompt estructurado en inglés. Cuando el operador usa el modo de parámetros estructurados, el frontend ya envía el prompt armado a partir del formulario y esta etapa se omite.

La segunda es el módulo generativo. Al prompt se le agrega una cola de estilo forense (boceto a lápiz, vista frontal, fondo gris neutro) y se envía a Pollinations.ai, un servicio de generación de imágenes que no exige llave ni cobra por solicitud. La imagen llega en binario, se convierte a base64 y se devuelve al frontend junto con métricas básicas.

Flujo completo:

```
Frontend React
   |  POST /api/generate
   v
Servidor Express
   |-- modo testigo: descripción --> Claude --> prompt estructurado
   |-- modo estructurado: prompt recibido del formulario
   v
Prompt final = prompt base + cola de estilo forense
   v
Pollinations.ai --> imagen --> base64 --> respuesta JSON
```

Como las dos etapas son independientes, cualquiera de ellas puede reemplazarse sin tocar la otra.

## Requisitos

Node.js 18 o superior (el proyecto se probó con Node 20), npm, conexión a internet y, de forma opcional, una llave de la API de Anthropic para activar el modo testigo con procesamiento de lenguaje natural. Sin esa llave el modo testigo sigue funcionando, pero envía la descripción escrita directamente al generador sin procesarla.

## Instalación

```bash
git clone <url-del-repositorio-backend>
cd <carpeta-del-repositorio>
npm install
```

Si al iniciar aparece un error por falta del paquete axios, se instala con:

```bash
npm install axios
```

## Configuración

Crear un archivo llamado `.env` en la raíz del backend, tomando como base `.env.example`:

```
PORT=3001
ANTHROPIC_API_KEY=tu_llave_de_anthropic
ANTHROPIC_MODEL=claude-sonnet-5-5
```

La llave se obtiene en console.anthropic.com. Esa consola es independiente de la suscripción de chat de claude.ai y requiere saldo cargado para funcionar. El archivo `.env` nunca debe subirse al repositorio, por eso debe figurar en `.gitignore`.

## Ejecución

```bash
npm run dev
```

Con nodemon el servidor se reinicia solo al guardar cambios. Para una ejecución simple se usa `npm start`. Al arrancar, la terminal indica el puerto y si el módulo de Claude quedó activo.

Para comprobar que el servidor responde, abrir en el navegador:

```
http://localhost:3001/api/health
```

Debe devolver un JSON con `status: "ok"` y el estado de cada módulo.

## Endpoints

### GET /api/health

Devuelve el estado del servidor y los módulos disponibles.

### POST /api/generate

Genera uno o varios retratos.

Cuerpo de la solicitud en modo estructurado:

```json
{
  "mode": "structured",
  "rawPrompt": "Create a detailed police sketch of a Male person, ...",
  "n": 2
}
```

Cuerpo de la solicitud en modo testigo:

```json
{
  "mode": "witness",
  "witnessDescription": "Hombre de unos 35 años, piel morena, cabello negro rizado...",
  "n": 1
}
```

El campo `n` indica cuántas imágenes generar, entre 1 y 4. Las imágenes se piden una tras otra, con semillas distintas, para no saturar el servicio externo.

Respuesta exitosa:

```json
{
  "success": true,
  "images": ["data:image/jpeg;base64,..."],
  "image": "data:image/jpeg;base64,...",
  "promptUsed": "prompt final enviado al generador",
  "claudeOutput": "prompt producido por Claude, solo en modo testigo",
  "generationTime": 11.4,
  "generatorUsed": "Pollinations.ai",
  "mode": "structured",
  "quantity": 1,
  "timestamp": "2026-12-08T22:40:00.000Z"
}
```

Si el servicio de imágenes no responde, el servidor devuelve estado 503 con un mensaje legible en el campo `error`.

## Prompt que se envía al generador

Para los valores por defecto del formulario, el frontend construye un texto como este:

```
Create a detailed police sketch of a Male person, race: European descent appearance, skin tone: Fair, face shape: Oval, nose shape: Straight, eyes: Medium, Almond, Brown, ...
```

Y el servidor le añade siempre esta cola de estilo:

```
police forensic facial composite, detailed realistic portrait, pencil sketch art style, front-facing, neutral gray background, professional forensic illustration, high detail on facial features
```

El prompt final completo se imprime en la terminal del servidor en cada solicitud y también viaja en el campo `promptUsed` de la respuesta.

## Manejo de errores

Pollinations.ai es un servicio gratuito y a veces responde con errores 502 o 503 por saturación. Por eso el servidor reintenta hasta cinco veces, con espera creciente entre intentos y alternando entre los modelos flux y turbo. Si los cinco intentos fallan, devuelve un error claro al frontend en lugar de un fallo genérico. Es una dependencia externa fuera del control del proyecto y está reconocida como limitación en el documento de la tesis.

Otros errores frecuentes:

Un error de saldo insuficiente de Anthropic significa que la cuenta de la consola no tiene créditos. Un error 400 con el mensaje de descripción demasiado corta indica que el texto del testigo tiene menos de diez caracteres. Un error de CORS aparece si el frontend corre en un puerto distinto de 3000, en cuyo caso se ajusta la lista de orígenes en `server.js`.

## Estructura del proyecto

```
.
├── server.js
├── package.json
├── .env.example
├── .gitignore
└── README.md
```

## Tecnologías

Node.js, Express, Axios, dotenv, cors, SDK de Anthropic y el servicio de inferencia Pollinations.ai.

## Alcance y limitaciones

El sistema es un prototipo académico. No está diseñado para uso en investigaciones reales, no almacena imágenes ni descripciones, y los retratos que produce son sintéticos y dependen del azar propio de los modelos de difusión, por lo que la misma entrada puede producir imágenes distintas.

## Licencia y autoría

Trabajo Final de Maestría en Ingeniería de Software. Autor Jorge. Completar aquí el nombre completo, la institución y el año de entrega.
