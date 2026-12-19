import * as ort from './vendor/ort.wasm.min.mjs';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;

let session;
let modelKind;

function distances(x, y, z, electron) {
  const [ex, ey, ez] = electron;
  return [
    Math.hypot(x + 0.7, y, z),
    Math.hypot(x - 0.7, y, z),
    Math.hypot(ex + 0.7, ey, ez),
    Math.hypot(ex - 0.7, ey, ez),
    Math.hypot(x - ex, y - ey, z - ez),
  ].map(distance => Math.max(1e-8, distance));
}

function createH2Input(electron, volume) {
  const gridSize = volume ? 25 : 48;
  const count = volume ? gridSize ** 3 : gridSize ** 2;
  const input = new Float32Array(count * 5);

  for (let z = 0; z < (volume ? gridSize : 1); z++) {
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const px = -3 + 6 * x / (gridSize - 1);
        const py = volume ? -3 + 6 * y / (gridSize - 1) : 3 - 6 * y / (gridSize - 1);
        const pz = volume ? -3 + 6 * z / (gridSize - 1) : 0;
        input.set(distances(px, py, pz, electron), ((z * gridSize + y) * gridSize + x) * 5);
      }
    }
  }
  return { input, gridSize };
}

function createFlowInput(seed) {
  const input = new Float32Array(128);
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  };
  for (let i = 0; i < input.length; i++) input[i] = (random() * 2 - 1) * Math.PI;
  return input;
}

function basePlaquettes(input) {
  const base = [];
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      const index = x * 8 + y;
      base.push(Math.cos(
        input[index] + input[64 + ((x + 1) % 8) * 8 + y] -
        input[x * 8 + (y + 1) % 8] - input[64 + index]
      ));
    }
  }
  return base;
}

async function loadModel(kind) {
  modelKind = kind;
  const filename = kind === 'flow' ? 'u1-layers' : kind;
  const url = new URL(`./models/${filename}.onnx`, import.meta.url).href;
  session = await ort.InferenceSession.create(url, { executionProviders: ['wasm'] });
  postMessage({ type: 'ready' });
}

async function runModel(data) {
  const start = performance.now();
  const electron = data.electron || [0, data.position || 0, 0];
  if (modelKind === 'h2' && (!Array.isArray(electron) || electron.length !== 3 ||
      !electron.every(Number.isFinite))) {
    throw Error('Invalid electron coordinates');
  }

  const { input, gridSize } = modelKind === 'h2'
    ? createH2Input(electron, data.volume)
    : { input: createFlowInput(data.seed), gridSize: 8 };
  const base = modelKind === 'flow' ? basePlaquettes(input) : null;
  const shape = modelKind === 'h2' ? [input.length / 5, 5] : [1, 2, 8, 8];
  const tensor = new ort.Tensor('float32', input, shape);
  let output;

  try {
    output = await session.run({ input: tensor });
    const outputName = modelKind === 'h2' ? 'density' : 'field';
    const values = Array.from(output[outputName].data);
    if (!values.every(Number.isFinite)) throw Error('The model returned a non-finite value.');

    postMessage({
      type: 'result', values, base,
      stages: output.stages ? Array.from(output.stages.data) : null,
      n: gridSize, ms: performance.now() - start, seed: data.seed,
      electron, position: data.position,
    });
  } finally {
    tensor.dispose();
    if (output) Object.values(output).forEach(value => value.dispose());
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') await loadModel(data.kind);
    else await runModel(data);
  } catch (error) {
    postMessage({ type: 'error', message: error.message || String(error) });
  }
};
