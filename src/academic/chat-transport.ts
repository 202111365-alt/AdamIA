export const localChatEndpoint = 'http://127.0.0.1:54323/functions/v1/adam-chat';
export const devChatProxyEndpoint = '/__adam-ai-chat';

export function localChatFetch(supabaseUrl: string, send: typeof fetch = fetch): typeof fetch {
  const remoteChat = new URL('/functions/v1/adam-chat', supabaseUrl).href;
  return (input, options) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== remoteChat) return send(input, options);
    const redirected = input instanceof Request ? new Request(localChatEndpoint, input) : localChatEndpoint;
    return send(redirected, { ...options, redirect: 'error', cache: 'no-store' });
  };
}

export function devChatProxyFetch(supabaseUrl: string, send: typeof fetch = fetch): typeof fetch {
  const remoteChat = new URL('/functions/v1/adam-chat', supabaseUrl).href;
  return (input, options) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== remoteChat) return send(input, options);
    const endpoint = new URL(devChatProxyEndpoint, window.location.origin).href;
    const redirected = input instanceof Request ? new Request(endpoint, input) : endpoint;
    return send(redirected, { ...options, redirect: 'error', cache: 'no-store' });
  };
}
