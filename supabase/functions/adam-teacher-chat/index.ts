import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { handleTeacherChat } from './handler.ts';

Deno.serve(request => handleTeacherChat(request, { env: name => Deno.env.get(name), makeClient: createClient }));
