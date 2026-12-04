function reachableHttpsOrigin(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const loopback = /^(?:localhost|.*\.localhost|127(?:\.\d{1,3}){3}|\[::1\]|0\.0\.0\.0)$/i;
    if (url.protocol !== 'https:' || loopback.test(url.hostname) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function qrApprovalOrigin(currentOrigin: string, configuredOrigin?: string) {
  return reachableHttpsOrigin(configuredOrigin) || reachableHttpsOrigin(currentOrigin);
}
