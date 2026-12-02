// Function names in other languages, and the translation of a formula between them.
// A formula is always STORED in English (so files open anywhere); what you type and read in the
// formula bar is in your language: translate(text, "it", "en") on the way in, ("en", "it") on the way out.
(function (root) {
  "use strict";
  const E = root.HyadeCalcEngine = root.HyadeCalcEngine || {};

  const IT = {
    SUM: "SOMMA", AVERAGE: "MEDIA", COUNT: "CONTA.NUMERI", COUNTA: "CONTA.VALORI", COUNTBLANK: "CONTA.VUOTE", IF: "SE", IFERROR: "SE.ERRORE", IFNA: "SE.NON.DISP", IFS: "PIÙ.SE",
    AND: "E", OR: "O", NOT: "NON", CHOOSE: "SCEGLI", TRUE: "VERO", FALSE: "FALSO", ABS: "ASS", ROUND: "ARROTONDA", ROUNDUP: "ARROTONDA.PER.ECC", ROUNDDOWN: "ARROTONDA.PER.DIF",
    TRUNC: "TRONCA", MOD: "RESTO", POWER: "POTENZA", SQRT: "RADQ", PI: "PI.GRECO", SIGN: "SEGNO", CEILING: "ARROTONDA.ECCESSO", FLOOR: "ARROTONDA.DIFETTO", MROUND: "ARROTONDA.MULTIPLO",
    FACT: "FATTORIALE", GCD: "MCD", LCM: "MCM", EVEN: "PARI", ODD: "DISPARI", COMBIN: "COMBINAZIONE", QUOTIENT: "QUOZIENTE", SIN: "SEN", ASIN: "ARCSEN", ACOS: "ARCCOS", ATAN: "ARCTAN",
    ATAN2: "ARCTAN.2", SINH: "SENH", DEGREES: "GRADI", RADIANS: "RADIANTI", PRODUCT: "PRODOTTO", SUMSQ: "SOMMA.Q", SUMPRODUCT: "MATR.SOMMA.PRODOTTO", RAND: "CASUALE", RANDBETWEEN: "CASUALE.TRA",
    SUMIF: "SOMMA.SE", SUMIFS: "SOMMA.PIÙ.SE", COUNTIF: "CONTA.SE", COUNTIFS: "CONTA.PIÙ.SE", AVERAGEIF: "MEDIA.SE", AVERAGEIFS: "MEDIA.PIÙ.SE", MAXIFS: "MAX.PIÙ.SE", MINIFS: "MIN.PIÙ.SE",
    MEDIAN: "MEDIANA", MODE: "MODA", "MODE.SNGL": "MODA.SNGL", LARGE: "GRANDE", SMALL: "PICCOLO", RANK: "RANGO", "RANK.EQ": "RANGO.UG", VAR: "VAR.CAMP", "VAR.S": "VAR.CAMP", "VAR.P": "VAR.POP", VARP: "VAR.POP",
    STDEV: "DEV.ST", "STDEV.S": "DEV.ST.C", "STDEV.P": "DEV.ST.P", STDEVP: "DEV.ST.POP", CORREL: "CORRELAZIONE",
    LEFT: "SINISTRA", RIGHT: "DESTRA", MID: "STRINGA.ESTRAI", UPPER: "MAIUSC", LOWER: "MINUSC", PROPER: "MAIUSC.INIZ", TRIM: "ANNULLA.SPAZI", CLEAN: "LIBERA", EXACT: "IDENTICO", REPT: "RIPETI",
    CHAR: "CODICE.CARATT", CODE: "CODICE", VALUE: "VALORE", SUBSTITUTE: "SOSTITUISCI", REPLACE: "RIMPIAZZA", FIND: "TROVA", SEARCH: "RICERCA", CONCATENATE: "CONCATENA", TEXT: "TESTO", TEXTJOIN: "TESTO.UNISCI", LEN: "LUNGHEZZA",
    VLOOKUP: "CERCA.VERT", HLOOKUP: "CERCA.ORIZZ", XLOOKUP: "CERCA.X", MATCH: "CONFRONTA", XMATCH: "CONFRONTA.X", INDEX: "INDICE", OFFSET: "SCARTO", INDIRECT: "INDIRETTO", ROW: "RIF.RIGA", COLUMN: "RIF.COLONNA",
    ROWS: "RIGHE", COLUMNS: "COLONNE", TRANSPOSE: "MATR.TRASPOSTA", LOOKUP: "CERCA", TODAY: "OGGI", NOW: "ADESSO", DATE: "DATA", YEAR: "ANNO", MONTH: "MESE", DAY: "GIORNO", WEEKDAY: "GIORNO.SETTIMANA",
    EDATE: "DATA.MESE", EOMONTH: "FINE.MESE", DATEDIF: "DATA.DIFF", DAYS: "GIORNI", NETWORKDAYS: "GIORNI.LAVORATIVI.TOT", TIME: "ORARIO", HOUR: "ORA", MINUTE: "MINUTO", SECOND: "SECONDO", DATEVALUE: "DATA.VALORE",
    ISNUMBER: "VAL.NUMERO", ISTEXT: "VAL.TESTO", ISBLANK: "VAL.VUOTO", ISERROR: "VAL.ERRORE", ISERR: "VAL.ERR", ISNA: "VAL.NON.DISP", ISLOGICAL: "VAL.LOGICO", ISEVEN: "VAL.PARI", ISODD: "VAL.DISPARI",
    PMT: "RATA", FV: "VAL.FUT", PV: "VA", NPER: "NUM.RATE", RATE: "TASSO", IPMT: "INTERESSI", PPMT: "P.RATA", NPV: "VAN", IRR: "TIR.COST", XNPV: "VAN.X", XIRR: "TIR.X", EFFECT: "EFFETTIVO", NOMINAL: "NOMINALE", SLN: "AMMORT.COST", CUMIPMT: "INT.CUMUL", CUMPRINC: "CAPITALE.CUM",
    SLOPE: "PENDENZA", INTERCEPT: "INTERCETTA", RSQ: "RQ", FORECAST: "PREVISIONE", "FORECAST.LINEAR": "PREVISIONE.LINEARE", STEYX: "ERR.STD.YX", "COVARIANCE.S": "COVARIANZA.C", "COVARIANCE.P": "COVARIANZA.P", GEOMEAN: "MEDIA.GEOMETRICA", HARMEAN: "MEDIA.ARMONICA", AVEDEV: "MEDIA.DEV", DEVSQ: "DEV.Q", SKEW: "ASIMMETRIA",
    "NORM.DIST": "DISTRIB.NORM.N", "NORM.S.DIST": "DISTRIB.NORM.ST.N", "NORM.INV": "INV.NORM.N", "NORM.S.INV": "INV.NORM.S", "CONFIDENCE.NORM": "CONFIDENZA.NORM", PERCENTRANK: "RANGO.PERCENTILE", FREQUENCY: "FREQUENZA", MMULT: "MATR.PRODOTTO", MDETERM: "MATR.DETERM", MINVERSE: "MATR.INVERSA",
    UNICHAR: "CARATT.UNI", FIXED: "FISSO", DOLLAR: "VALUTA", ROMAN: "ROMANO", ARABIC: "ARABO", DECIMAL: "DECIMALE", DEC2BIN: "DEC.BINARIO", DEC2HEX: "DEC.HEX", DEC2OCT: "DEC.OCT", BIN2DEC: "BINARIO.DEC", HEX2DEC: "HEX.DEC", OCT2DEC: "OCT.DEC",
    WORKDAY: "GIORNO.LAVORATIVO", "NETWORKDAYS.INTL": "GIORNI.LAVORATIVI.TOT.INTL", YEARFRAC: "FRAZIONE.ANNO", WEEKNUM: "NUM.SETTIMANA", ISOWEEKNUM: "NUM.SETTIMANA.ISO", AGGREGATE: "AGGREGA", TEXTSPLIT: "DIVIDI.TESTO", TEXTBEFORE: "TESTO.PRIMA", TEXTAFTER: "TESTO.DOPO",
    SEQUENCE: "SEQUENZA", FILTER: "FILTRO", SORT: "DATI.ORDINA", SORTBY: "ORDINA.PER", UNIQUE: "UNICI", RANDARRAY: "MATR.CASUALE", TAKE: "PRENDI", DROP: "SCARTA.RIGHE", VSTACK: "STACK.VERT", HSTACK: "STACK.ORIZ", CHOOSECOLS: "SCEGLI.COL", CHOOSEROWS: "SCEGLI.RIGHE", TOCOL: "IN.COLONNA", TOROW: "IN.RIGA", EXPAND: "ESPANDI",
    REDUCE: "RIDUCI", BYROW: "PER.RIGA", BYCOL: "PER.COL", MAKEARRAY: "CREA.MATRICE",
    ISNONTEXT: "VAL.NON.TESTO", SUBTOTAL: "SUBTOTALE", ISREF: "VAL.RIF", NA: "NON.DISP", TYPE: "TIPO"
  };
  // names that are the same in both languages (MIN, MAX, LN, LOG, EXP, COS, TAN, N...) need no entry
  const tables = { it: { toLocal: IT, toEnglish: {} } };
  for (const [en, it] of Object.entries(IT)) tables.it.toEnglish[it.toUpperCase()] = en;       // VAR.CAMP -> VAR.S wins below
  tables.it.toEnglish["VAR.CAMP"] = "VAR.S"; tables.it.toEnglish["VAR.POP"] = "VAR.P";

  E.locales = ["en", "it"];
  const localName = (en, lang) => lang === "en" || !tables[lang] ? en : (tables[lang].toLocal[en] || en);
  const englishName = (name, lang) => { const up = name.toUpperCase(); return lang === "en" || !tables[lang] ? up : (tables[lang].toEnglish[up] || up); };

  // translate a formula (without the "=") between two languages; null if it can't be read
  function translate(text, from, to) {
    if (from === to) return text;
    let toks;
    try { toks = E.lex(text, from === "en" ? undefined : { locale: from }); } catch (e) { return null; }
    const decimal = lang => lang === "it" ? "," : ".";
    let out = "", pos = 0, depth = 0;
    for (const t of toks) {
      if (t.type === "end") break;
      out += text.slice(pos, t.pos);
      let piece = text.slice(t.pos, t.end);
      switch (t.type) {
        case "fn": piece = localName(englishName(piece, from), to); break;
        case "bool": piece = t.value ? localName("TRUE", to) : localName("FALSE", to); break;
        case "num": piece = piece.replace(decimal(from), decimal(to)); break;
        case "{": depth++; break;
        case "}": depth = Math.max(0, depth - 1); break;
        case ",": piece = to === "it" ? (depth > 0 ? "\\" : ";") : ","; break;     // from English: arguments and columns
        case ";": piece = depth > 0 ? ";" : to === "it" ? ";" : ","; break;         // rows stay; arguments follow the language
      }
      out += piece; pos = t.end;
    }
    return out + text.slice(pos);
  }
  // the functions of a language, for suggestions: [{ en, local }]
  const functionNames = lang => Object.keys(E.functions).sort().map(en => ({ en, local: localName(en, lang) }));
  Object.assign(E, { translate, localName, englishName, functionNames });
  if (typeof module === "object" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);
