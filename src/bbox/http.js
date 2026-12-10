// -----------------------------------------------------------------------------
// The one function that talks to the network: an HTTP request with a timeout
// and a size cap. The client takes it as a parameter: the tests replace it
// with an in-memory decoder (test/helpers/fakeBbox.js).
// -----------------------------------------------------------------------------

const MAX_BODY_BYTES = 512 * 1024;

/**
 * @param {string} url
 * @param {{ method?: string, headers?: Record<string, string>, body?: string, timeoutMs?: number }} [options]
 * @returns {Promise<{ status: number, headers: Record<string, string>, body: string }>}
 */
export async function httpRequest(
  url,
  { method = 'GET', headers = {}, body, timeoutMs = 5000 } = {},
) {
  let response;
  let raw;
  try {
    response = await fetch(url, {
      method,
      headers: { accept: 'application/json', ...headers },
      body,
      // Never follow a redirection: the token request carries the App Secret.
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    raw = await response.arrayBuffer();
  } catch (err) {
    // fetch hides the reason: a DOMException for the timeout (code 23), a
    // TypeError whose cause holds ECONNREFUSED, ENOTFOUND... Give a readable code.
    const error = new Error(err.message, { cause: err });
    error.code =
      err.name === 'TimeoutError' ? 'ETIMEDOUT' : (err.cause?.code ?? err.code ?? err.name);
    throw error;
  }
  if (raw.byteLength > MAX_BODY_BYTES) {
    throw new Error('Response too large');
  }
  return {
    status: response.status,
    headers: Object.fromEntries(response.headers),
    body: Buffer.from(raw).toString('utf8'),
  };
}
