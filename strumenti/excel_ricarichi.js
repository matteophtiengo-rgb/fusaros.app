  /* Voci con analisi classica (materiali, noli, manodopera): nell'Excel M, R e S puntano a $M$9, $R$9 e $S$9 come tutte le altre.
     Se il collegamento non ridà lo stesso prezzo del portale (es. qualifiche con costo orario diverso) il chiamante lascia il valore. */
  function legaRS(cl, v, cs, M, Mv, Km, gR, gS, m, a) {
    const z6 = (x) => Math.round(x * 1e6) / 1e6, H = cl.cm + cl.cn, rn = (pn(cs.rnol) || 0) / 100; const g = z6((1 + (pn(cs.sg) || 0) / 100) * (1 + (pn(cs.ut) || 0) / 100));
    const nm = (v.an.mat || []).length, nn = (v.an.nol || []).length; let R = '$R$9', vR = gR, S = '$S$9', vS = gS;
    if (cl.cn && Math.abs(rn - gR) > 1e-9) { R = nm ? `IF(H${m}=0,$R$9,(SUM(H${a}:H${a + nm - 1})*$R$9+SUM(H${a + nm}:H${a + nm + nn - 1})*${z6(rn)})/H${m})` : String(z6(rn)); vR = (cl.cm * gR + cl.cn * rn) / H; }
    if (Math.abs(g - 1) > 1e-9) { R = `(1+${R})*${g}-1`; S = `(1+$S$9)*${g}-1`; vR = (1 + vR) * g - 1; vS = (1 + vS) * g - 1; }
    const N9 = r2(Km * M / 60), lM = Math.abs(N9 - cl.cmo) < 0.005, N = lM ? N9 : r2(Km * Mv / 60); const Z = { z: '0.00####%' };
    const ok = Math.abs(r2(H * (1 + (R === '$R$9' ? vR : z6(vR))) + N * (1 + (S === '$S$9' ? vS : z6(vS)))) - cl.prezzo) < 0.005;
    return { M: lM, R: ok ? R : null, S, vR, vS, zR: R === '$R$9' ? undefined : Z, zS: S === '$S$9' ? undefined : Z };
  }
