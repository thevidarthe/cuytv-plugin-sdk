import { readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

export async function loadPlugin(directory) {
    const root = resolve(directory);
    const manifest = JSON.parse(await readFile(join(root, "cuy-plugin.json"), "utf8"));
    if (manifest.apiVersion !== 35 || !/^cuytv-[a-z0-9-]+$/.test(manifest.id) ||
        !/^[a-z0-9-]+\.mjs$/.test(manifest.entry)) {
        throw new Error("Manifiesto Cuy TV inválido");
    }
    const { doors } = await import(pathToFileURL(join(root, manifest.entry)).href);
    if (!doors || !Array.isArray(manifest.doors) ||
        new Set(manifest.doors).size !== manifest.doors.length ||
        manifest.doors.some((name) => !Object.hasOwn(doors, name) || typeof doors[name] !== "function") ||
        Object.keys(doors).length !== manifest.doors.length) {
        throw new Error("Las puertas registradas no coinciden con el manifiesto");
    }
    return {
        manifest,
        call(name, params = {}, catalog = { items: [] }) {
            if (!manifest.doors.includes(name)) throw new Error("Puerta desconocida: " + name);
            return doors[name](params, catalog);
        }
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const [directory, door, json = "{}", catalogPath] = process.argv.slice(2);
    if (!directory || !door) {
        console.error("Uso: node run.mjs <directorio> <puerta> [JSON] [catálogo.json]");
        process.exitCode = 2;
    } else {
        try {
            const plugin = await loadPlugin(directory);
            const catalog = catalogPath ? JSON.parse(await readFile(catalogPath, "utf8")) : undefined;
            console.log(JSON.stringify(await plugin.call(door, JSON.parse(json), catalog), null, 2));
        } catch (error) {
            console.error(error.message);
            process.exitCode = 1;
        }
    }
}
