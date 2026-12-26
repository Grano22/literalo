import type { LoadingManager, WebGLRenderer } from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

// The decoders usually start from scripts that are put together in the page,
// which the security policy forbids. scripts/library.mjs writes them as files.
const folder = "/library/decoders/";
const binary = async (name: string) => {
  const response = await fetch(folder + name);
  if (!response.ok) throw Error(name);
  return response.arrayBuffer();
};
export const meshopt = MeshoptDecoder;

export function draco() {
  const loader = new DRACOLoader();
  const own = loader as unknown as {
    _initDecoder(): Promise<void>;
    decoderPending: Promise<void> | null;
    decoderConfig: { wasmBinary?: ArrayBuffer };
    workerSourceURL: string;
  };
  own._initDecoder = () =>
    (own.decoderPending ??= binary("draco.wasm").then((bytes) => {
      own.decoderConfig.wasmBinary = bytes;
      own.workerSourceURL = folder + "draco.js";
    }));
  // Loaders forget their address by themselves, but this one is a file.
  return { loader, stop: () => void loader.dispose() };
}
/** The manager keeps it from loading anything but files of the model. */
export function basis(renderer: WebGLRenderer, manager: LoadingManager) {
  const loader = new KTX2Loader(manager);
  const own = loader as unknown as {
    init(): Promise<void>;
    transcoderPending: Promise<void> | null;
    transcoderBinary: ArrayBuffer;
    workerConfig: object;
    workerPool: { setWorkerCreator(create: () => Worker): void };
  };
  own.init = () =>
    (own.transcoderPending ??= binary("basis.wasm").then((bytes) => {
      own.workerPool.setWorkerCreator(() => {
        const worker = new Worker(folder + "basis.js");
        const transcoderBinary = bytes.slice(0);
        worker.postMessage(
          { type: "init", config: own.workerConfig, transcoderBinary },
          [transcoderBinary],
        );
        return worker;
      });
    }));
  loader.detectSupport(renderer);
  return { loader, stop: () => void loader.dispose() };
}
