// Calcolo impianto TV: salvataggio nell'archivio centrale (app 'cavi', raccolta 'team/tv') e collegamento ai lavori.
// Senza archivio collegato (anteprima) i disegni restano su questo dispositivo.
const APP = 'cavi', PERC = 'team/tv', LOC = 'fusaro-tv-archivio';
const pulito = v => String(v ?? '').trim();
const ok = ({ data, error }) => { if (error) throw new Error(/row-level|permission/i.test(error.message) ? 'non hai il permesso di modificare Quadri e cavi' : error.message); return data; };

export function archivio(sb) {
  const T = () => sb.from('documenti_app');
  if (!sb) {
    const leggi = () => { try { return JSON.parse(localStorage.getItem(LOC)) || {}; } catch { return {}; } };
    const scrivi = o => localStorage.setItem(LOC, JSON.stringify(o));
    return {
      elenco: async () => Object.entries(leggi()).map(([id, r]) => ({ id, ...r })),
      versione: async id => leggi()[id]?.aggiornato || null,
      salva: async (id, dati) => { const o = leggi(); o[id] = { dati, aggiornato: new Date().toISOString() }; scrivi(o); },
      elimina: async id => { const o = leggi(); delete o[id]; scrivi(o); },
      lavori: async () => [], impresa: async () => null,
    };
  }
  return {
    elenco: async () => ok(await T().select('id,dati,aggiornato').eq('app', APP).eq('percorso', PERC)),
    versione: async id => ok(await T().select('aggiornato').eq('app', APP).eq('percorso', PERC).eq('id', id).maybeSingle())?.aggiornato || null,
    salva: async (id, dati) => { ok(await T().upsert({ app: APP, percorso: PERC, id, dati })); },
    elimina: async id => { ok(await T().delete().match({ app: APP, percorso: PERC, id })); },
    lavori: () => caricaLavori(T),
    impresa: async () => ok(await T().select('dati').eq('app', 'archivio').eq('percorso', 'impresa').eq('id', 'impresa').maybeSingle())?.dati || null,
  };
}

// Lavori dell'archivio comune, più i numeri di lavoro usati nei documenti di Commesse che non hanno ancora una scheda.
async function caricaLavori(T) {
  const tutti = async (app, perc, campi) => {
    const r = [];
    for (let da = 0; ; da += 1000) {
      const { data, error } = await T().select(campi).eq('app', app).eq('percorso', perc).range(da, da + 999);
      if (error) return r;
      r.push(...data); if (data.length < 1000) return r;
    }
  };
  const doc = n => tutti('commesse', 'team/archivio/' + n, 'id,commessa:dati->>commessa,cliente:dati->>cliente,titolo:dati->>titolo');
  const [lav, cli, ind, com, man, cab, dic] = await Promise.all([
    tutti('archivio', 'lavori', 'id,dati'), tutti('archivio', 'clienti', 'id,dati'), tutti('archivio', 'indirizzi', 'id,dati'),
    doc('computi'), doc('manuali'), doc('cabine'),
    tutti('commesse', 'team/archivio/dico', 'id,commessa:dati->values->>job,cliente:dati->values->>com_txt,titolo:dati->values->>imp_descr'),
  ]);
  const C = new Map(cli.map(r => [r.id, r.dati || {}])), F = new Map();
  const nome = c => pulito(c.nome) || pulito(c.ragSoc) || [c.cognome, c.nomeP].map(pulito).filter(Boolean).join(' ');
  const via = a => [[a.via, a.civ].map(pulito).filter(Boolean).join(' '), [pulito(a.comune), pulito(a.prov) && `(${pulito(a.prov)})`].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  for (const { id, dati: l } of lav) {
    const job = pulito(l?.job) || id, c = C.get(l?.clienteId);
    const a = c && (ind.map(r => r.dati || {}).filter(x => x.clienteId === l.clienteId).sort((x, y) => (x.ord ?? 1e9) - (y.ord ?? 1e9))[0] || c);
    F.set(job.toUpperCase(), { job, descr: pulito(l?.descr), cliente: c ? nome(c) : '', indirizzo: a ? via(a) : '' });
  }
  for (const r of [...com, ...dic, ...man, ...cab]) {
    const job = pulito(r.commessa); if (!job) continue;
    const k = job.toUpperCase(), x = F.get(k) || { job, descr: '', cliente: '', indirizzo: '' };
    x.descr ||= pulito(r.titolo); x.cliente ||= pulito(r.cliente).split(',')[0]; F.set(k, x);
  }
  return [...F.values()].sort((a, b) => b.job.localeCompare(a.job, 'it', { numeric: true }));
}
