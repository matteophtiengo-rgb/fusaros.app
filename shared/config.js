// Configurazione dell'archivio centrale (Supabase).
// Si trovano in Supabase → Project Settings → API.
// La chiave "anon public" può stare qui: i dati sono protetti dal login
// e dalle regole del database. La chiave "service_role" NON va mai messa qui.
export const CONFIG = {
  supabaseUrl: '',        // es. 'https://abcdefgh.supabase.co'
  supabaseAnonKey: '',    // chiave "anon public"
  // Mostra "Crea account" nella pagina di accesso. Lasciarlo attivo solo
  // finché non è registrato l'amministratore, poi metterlo a false e
  // disattivare anche le iscrizioni in Supabase → Authentication → Sign In / Providers.
  permettiRegistrazione: true,
  nomeSito: 'App Fusaro Impianti',
};
