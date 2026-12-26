import { partSize, partsOf } from "../../../../packages/shared/files";

/**
 * Sends a large file in parts and returns the name that a record needs. Parts
 * that arrived already do no harm, so everything can be repeated.
 */
export async function sendFile(
  bytes: Uint8Array<ArrayBuffer>,
  progress: (part: number) => void,
): Promise<string | undefined> {
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hash = [...sum].map((x) => x.toString(16).padStart(2, "0")).join("");
  const count = partsOf(bytes.length);
  progress(0);
  for (let part = 0; part < count; part++) {
    const start = part * partSize;
    const address = `/files/${hash}/${part}?size=${bytes.length}`;
    let state = "";
    for (let attempt = 0; attempt < 5 && !state; attempt++) {
      const response = await fetch(address, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: bytes.subarray(start, start + partSize),
      }).catch(() => undefined);
      if (response?.ok) ({ state } = await response.json());
      // Only a busy server or a broken connection is worth another try.
      else if (response && ![429, 500, 503].includes(response.status)) return;
      else await new Promise((done) => setTimeout(done, 500 * 2 ** attempt));
    }
    if (state === "ready") return hash;
    if (!state) return;
    progress((part + 1) / count);
  }
  return;
}
