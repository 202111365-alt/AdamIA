export const localChatEndpoint = 'http://127.0.0.1:54323/functions/v1/adam-chat';
export const hostedDevChatEndpoint = '/__adam_chat';
export const hostedDevTeacherChatEndpoint = '/__adam_teacher_chat';

export function localChatFetch(supabaseUrl: string, send: typeof fetch = fetch): typeof fetch {
  const remoteChat = new URL('/functions/v1/adam-chat', supabaseUrl).href;
  return (input, options) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== remoteChat) return send(input, options);
    const redirected = input instanceof Request ? new Request(localChatEndpoint, input) : localChatEndpoint;
    return send(redirected, { ...options, redirect: 'error', cache: 'no-store' });
  };
}

export function hostedDevChatFetch(supabaseUrl: string, send: typeof fetch = fetch): typeof fetch {
  const endpoints = new Map([
    [new URL('/functions/v1/adam-chat', supabaseUrl).href, hostedDevChatEndpoint],
    [new URL('/functions/v1/adam-teacher-chat', supabaseUrl).href, hostedDevTeacherChatEndpoint],
  ]);
  return (input, options) => {
    const url = input instanceof Request ? input.url : String(input);
    const proxyPath = endpoints.get(url);
    if (!proxyPath) return send(input, options);
    const endpoint = new URL(proxyPath, globalThis.location.origin).href;
    const redirected = input instanceof Request ? new Request(endpoint, input) : endpoint;
    return send(redirected, { ...options, redirect: 'error', cache: 'no-store' });
  };
}
