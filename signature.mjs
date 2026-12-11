import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

async function payload(directory) {
    const manifest = await readFile(join(directory, "cuy-plugin.json"));
    const { entry } = JSON.parse(manifest);
    if (typeof entry !== "string" || !/^[a-z0-9-]+\.mjs$/.test(entry)) {
        throw new Error("Entrada de plugin inválida");
    }
    const source = await readFile(join(directory, entry));
    return Buffer.concat([manifest, source].map((bytes) => {
        const length = Buffer.alloc(4);
        length.writeUInt32BE(bytes.length);
        return Buffer.concat([length, bytes]);
    }));
}

export async function signPlugin(directory, privateKey) {
    const key = createPrivateKey(privateKey);
    if (key.asymmetricKeyType !== "ec") throw new Error("La firma requiere una clave EC");
    const signature = sign("sha256", await payload(directory), key);
    await writeFile(join(directory, "signature.b64"), signature.toString("base64") + "\n");
}

export async function verifyPlugin(directory, publicKey) {
    const key = createPublicKey(publicKey);
    if (key.asymmetricKeyType !== "ec") throw new Error("La firma requiere una clave EC");
    const signature = await readFile(join(directory, "signature.b64"), "ascii");
    return verify("sha256", await payload(directory), key, Buffer.from(signature.trim(), "base64"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const [command, directory, keyPath] = process.argv.slice(2);
    if (!["sign", "verify"].includes(command) || !directory || !keyPath) {
        console.error("Uso: node signature.mjs <sign|verify> <directorio> <clave.pem>");
        process.exitCode = 2;
    } else {
        try {
            const key = await readFile(keyPath);
            if (command === "sign") {
                await signPlugin(directory, key);
                console.log("Plugin firmado");
            } else {
                const valid = await verifyPlugin(directory, key);
                console.log(valid ? "Firma válida" : "Firma inválida");
                process.exitCode = valid ? 0 : 1;
            }
        } catch (error) {
            console.error(error.message);
            process.exitCode = 1;
        }
    }
}
