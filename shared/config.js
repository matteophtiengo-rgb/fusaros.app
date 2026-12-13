// Configurazione dell'archivio centrale (Supabase). File normale (non modulo): lo leggono
// sia la pagina iniziale sia il ponte delle app.
// I valori si trovano in Supabase → Project Settings → API.
// La chiave "anon public" può stare qui: i dati sono protetti dal login e dalle regole
// del database. La chiave "service_role" NON va mai messa qui.
window.FZ_CONFIG = {
  supabaseUrl: 'https://sxhvoarzlfkbyxcwdrel.supabase.co',
  supabaseAnonKey: 'sb_publishable_6Zsci9QxHKbJ4sI45Ruv3g_AGX4CDAY',   // chiave pubblica ("publishable")
  // Mostra "Crea account" nella pagina di accesso. Lasciarlo attivo solo finché non è
  // registrato l'amministratore, poi metterlo a false e disattivare anche le iscrizioni
  // in Supabase → Authentication → Sign In / Providers.
  permettiRegistrazione: false,
  nomeSito: 'App Fusaro Impianti',
};
