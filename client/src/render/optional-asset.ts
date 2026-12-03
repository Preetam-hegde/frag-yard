// An optional theme is allowed to be absent on the zero-build development server.
const worker = self as unknown as {
  onmessage: (event: MessageEvent<string>) => void;
  postMessage(value: unknown): void;
};

worker.onmessage = async ({ data }) => {
  try {
    const response = await fetch(data);
    worker.postMessage(response.ok ? await response.json() : null);
  } catch { worker.postMessage(null); }
};
