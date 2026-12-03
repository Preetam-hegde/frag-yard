// Keep expected missing-asset responses off the page console on the local development server.
export function optionalJson<T>(url: string): Promise<T | undefined> {
  return new Promise(resolve => {
    const worker = new Worker(new URL("./optional-asset.ts", import.meta.url));
    worker.onmessage = event => { worker.terminate(); resolve(event.data ?? undefined); };
    worker.onerror = () => { worker.terminate(); resolve(undefined); };
    worker.postMessage(url);
  });
}
