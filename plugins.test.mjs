import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, writeFile, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadPlugin } from "./run.mjs";
import { signPlugin, verifyPlugin } from "./signature.mjs";

const pluginPath = (suffix) => fileURLToPath(new URL("../cuytv-plugin-" + suffix + "/", import.meta.url));
const available = (...plugins) =>
    plugins.every((suffix) => existsSync(join(pluginPath(suffix), "cuy-plugin.json")));
const audio = {
    id: "audio-demo", title: "Concierto", genres: ["Música"], kind: "audio",
    videoUrl: "https://archive.org/download/demo/audio.mp3", license: "CC0-1.0", credit: "Autor de prueba"
};
const film = {
    ...audio, id: "cine-demo", title: "Cortometraje", kind: "movie",
    videoUrl: "https://archive.org/download/demo/cine.mp4"
};

test("audio y video filtran formato, licencia y consulta", { skip: !available("archive", "archive-audio") }, async () => {
    const catalog = { items: [audio, film, { ...film, title: "Sin derechos", license: "unknown" }] };
    const archive = await loadPlugin(pluginPath("archive"));
    const sounds = await loadPlugin(pluginPath("archive-audio"));
    assert.deepEqual(archive.call("catalog.search", { query: "corto" }, catalog).map(x => x.id), [film.id]);
    assert.deepEqual(sounds.call("catalog.search", { query: "musica" }, catalog).map(x => x.id), [audio.id]);
    assert.deepEqual(archive.call("catalog.search", { query: "Sin derechos" }, catalog), []);
    assert.throws(() => archive.call("desconocida"), /Puerta desconocida/);
});

test("el plugin de servidor propio recibe un catálogo con HTTPS", { skip: !available("own-server") }, async () => {
    const server = await loadPlugin(pluginPath("own-server"));
    const insecure = { ...film, id: "inseguro", videoUrl: "http://media.example/film.mp4" };
    const rows = server.call("home.getRows", {}, { items: [film, insecure] });
    assert.deepEqual(rows[0].items.map(x => x.id), [film.id]);
});

test("el proveedor importa TV y radio M3U y resuelve enlaces relativos",
    { skip: !available("own-server") }, async () => {
        const plugin = await loadPlugin(pluginPath("own-server"));
        const source = [
            '#EXTM3U',
            '#EXTINF:-1 group-title="TV 🎞️, Noticias",Canal 1',
            '../canal.m3u8',
            '#EXTINF:-1 radio="true",Emisora',
            '#EXTGRP:Local',
            'https://media.example/audio',
            '#EXTINF:-1,Repetida',
            'https://media.example/audio',
            '#EXTINF:-1,Insegura',
            'http://media.example/stream'
        ].join("\n");
        const catalog = plugin.call("playlist.import", { text: source, origin: "https://media.example/lista/live.m3u8" });
        assert.deepEqual(catalog.items.map(item => item.kind), ["channel", "radio"]);
        assert.equal(catalog.items[0].genres[0], "TV 🎞️, Noticias");
        assert.equal(catalog.items[0].videoUrl, "https://media.example/canal.m3u8");
        assert.equal(catalog.items[1].genres[0], "Local");
        assert.equal(plugin.call("catalog.search", { query: "emisora" }, catalog).length, 1);
        assert.throws(() => plugin.call("playlist.import", {
            text: "#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\nseg.ts",
            origin: "https://media.example/live.m3u8"
        }), /lista M3U/);
    });

test("el resolver acepta HLS y DASH autorizados y rechaza otros orígenes", { skip: !available("resolver") }, async () => {
    const resolver = await loadPlugin(pluginPath("resolver"));
    const resolve = (url) => resolver.call("playback.resolve", { url, allowedHosts: ["media.example"] });
    assert.equal(resolve("https://media.example/show.m3u8?quality=hd").mimeType, "application/vnd.apple.mpegurl");
    assert.equal(resolve("https://media.example/show.mpd").mimeType, "application/dash+xml");
    assert.equal(resolve("https://media.example/show.flac").mimeType, "audio/flac");
    assert.throws(() => resolve("https://media.example.other.example/show.m3u8"), /Origen/);
    assert.throws(() => resolve("https://user:password@media.example/show.m3u8"), /Origen/);
    assert.throws(() => resolve("https://media.example:8443/show.m3u8"), /Origen/);
    assert.throws(() => resolve("https://media.example/show.html"), /Formato/);
});

test("la firma autentica el manifiesto y la entrada y detecta una modificación", async () => {
    const directory = await mkdtemp(join(tmpdir(), "cuytv-sdk-"));
    const files = ["cuy-plugin.json", "provider.mjs", "signature.b64"];
    try {
        const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
        const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });
        const publicPem = publicKey.export({ type: "spki", format: "pem" });
        const entry = join(directory, files[1]);
        const manifest = join(directory, files[0]);
        await writeFile(manifest, JSON.stringify({ id: "cuytv-demo", apiVersion: 35, entry: "provider.mjs", doors: [] }));
        await writeFile(entry, "export const doors = {};\n");
        const plugin = await loadPlugin(directory);
        assert.throws(() => plugin.call("desconocida"), /Puerta desconocida/);
        await signPlugin(directory, privatePem);
        assert.equal(await verifyPlugin(directory, publicPem), true);
        await writeFile(entry, "export const doors = {}; // modificado\n");
        assert.equal(await verifyPlugin(directory, publicPem), false);
    } finally {
        await Promise.all(files.map(file => rm(join(directory, file), { force: true })));
        await rmdir(directory);
    }
});
