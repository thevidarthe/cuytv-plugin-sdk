# cuytv-plugin-sdk

Contrato, validación y ejecución de extensiones para Cuy TV.
    
## Contrato API 35

Cada paquete contiene `cuy-plugin.json` y un módulo ESM indicado por `entry`. El manifiesto declara las puertas que exporta el objeto `doors`. Carga solamente extensiones locales de confianza. El ejecutor importa código Node.js con los mismos permisos del proceso.

- `home.getRows` devuelve filas con `id`, `title` e `items`.
- `catalog.search` recibe `query` y devuelve registros `ItemCuy`.
- `playback.resolve` recibe `url` y una lista `allowedHosts` definida por el operador.

Los registros de catálogo contienen `id`, `ref`, `kind`, `title`, `genres` y `videoUrl`. Pueden incluir año, descripción, crédito y licencia.

```sh
node --test
node run.mjs ../cuytv-plugin-archive catalog.search '{"query":"musica"}' ./catalog.local.json
```

Las pruebas de integración se ejecutan cuando los proveedores están clonados en
directorios vecinos. La prueba del manifiesto y la firma funciona con el SDK solo.

## Firma local

El SDK firma el manifiesto y el módulo de entrada con una clave EC y SHA-256.
La verificación usa la clave pública del editor, obtenida por un canal de confianza.
Los paquetes se ejecutan con los permisos de Node.js, por lo que solo se deben
ejecutar paquetes propios o revisados.

```sh
node signature.mjs sign ../cuytv-plugin-archive /ruta-privada/editor.pem
node signature.mjs verify ../cuytv-plugin-archive /ruta/publica/editor-public.pem
```
