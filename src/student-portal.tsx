import type { User } from '@supabase/supabase-js';
import App from './App';
import { AppearanceProvider } from './appearance';
import { DataProvider } from './store';

export default function StudentPortal({ user }: { user: User }) {
  return <DataProvider key={user.id} user={user}><AppearanceProvider><App/></AppearanceProvider></DataProvider>;
}
