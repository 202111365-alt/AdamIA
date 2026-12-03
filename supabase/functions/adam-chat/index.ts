import { handleAdamChat } from './handler.ts';

Deno.serve(request => handleAdamChat(request));
