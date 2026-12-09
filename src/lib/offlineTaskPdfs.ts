const OFFLINE_PDF_PATH = '/__offline-task-pdf/';

function offlineUrl(fileId: number) {
  return `${OFFLINE_PDF_PATH}${fileId}`;
}

async function sendWorkerMessage(message: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  if (!('serviceWorker' in navigator)) return null;

  try {
    const registration = await navigator.serviceWorker.ready;
    const worker = navigator.serviceWorker.controller || registration.active;
    if (!worker) return null;

    return await new Promise((resolve) => {
      const channel = new MessageChannel();
      const timeout = window.setTimeout(() => resolve(null), 20000);
      channel.port1.onmessage = (event: MessageEvent<Record<string, unknown>>) => {
        window.clearTimeout(timeout);
        resolve(event.data || null);
        channel.port1.close();
      };
      worker.postMessage(message, [channel.port2]);
    });
  } catch {
    return null;
  }
}

export async function getCachedTaskPdfUrl(fileId: number): Promise<string | null> {
  const result = await sendWorkerMessage({ type: 'GET_TASK_PDF_CACHE', fileId });
  return result?.cached === true ? offlineUrl(fileId) : null;
}

export async function cacheTaskPdfOffline(
  fileId: number,
  signedUrl: string,
  fileName: string,
  mimeType: string
): Promise<string | null> {
  const result = await sendWorkerMessage({
    type: 'CACHE_TASK_PDF',
    fileId,
    signedUrl,
    fileName,
    mimeType,
  });
  return result?.cached === true ? offlineUrl(fileId) : null;
}
