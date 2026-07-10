// wwwroot/interop.js
window.placesInterop = window.placesInterop || {};
(function (ns) {
    // ---------------- Utils ----------------
    const norm = (s) => (s || "").toString().trim();

    function uniqByText(arr) {
        const seen = new Set(), out = [];
        for (const r of arr) {
            const key = norm(r.text).toLowerCase();
            if (!key || seen.has(key)) continue;
            seen.add(key); out.push(r);
        }
        return out;
    }

    // ---------------- SearchText ----------------
    ns.textSearch = async function (apiKey, textQuery, fieldMask, regionCode, languageCode, locationBias) {
        const body = { textQuery, languageCode, regionCode };
        if (locationBias) body.locationBias = locationBias;
        const url = "https://places.googleapis.com/v1/places:searchText";
        const res = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": fieldMask,
                "Cache-Control": "no-cache",
                "Pragma": "no-cache" },
            body: JSON.stringify(body)
        });
        const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { }
        return { ok: res.ok, status: res.status, statusText: res.statusText, requestPreview: { url, body }, responseRaw: text, responseJson: json };
    };

    // ---------------- Place Details (NEW) ----------------
    ns.getPlaceDetails = async function (apiKey, placeId, fieldMask, languageCode, regionCode) {
        const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=${encodeURIComponent(languageCode)}&regionCode=${encodeURIComponent(regionCode)}`;
        const res = await fetch(url, {
            method: "GET", headers: {
                "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": fieldMask,
                "Cache-Control": "no-cache",
                "Pragma": "no-cache" } });
        const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { }
        return { ok: res.ok, status: res.status, statusText: res.statusText, responseRaw: text, responseJson: json };
    };

    // Somente os 5 do NEW (para UI e/ou juntar com legacy)
    ns.getNewReviewsTop5 = async function (apiKey, placeId, languageCode, regionCode) {
        const fieldMask = [
            "reviews",
            "reviews.rating",
            "reviews.text",
            "reviews.originalText",
            "reviews.authorAttribution"
        ].join(",");
        const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=${encodeURIComponent(languageCode)}&regionCode=${encodeURIComponent(regionCode)}`;
        const res = await fetch(url, {
            method: "GET", headers: {
                "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": fieldMask,
                "Cache-Control": "no-cache",
                "Pragma": "no-cache" } });
        const json = await res.json().catch(() => ({}));
        const reviews = Array.isArray(json.reviews) ? json.reviews : [];
        // forma padronizada: {rating, text}
        return reviews.slice(0, 5).map(r => ({
            rating: typeof r.rating === "number" ? r.rating : null,
            text: norm(r.originalText?.text || r.text?.text)
        })).filter(r => r.text);
    };

    // ---------------- Storage ----------------
    ns.saveLastSearch = async function (payload) {
        try {
            await chrome.storage.local.set({ "placesSorter:last": payload });
        } catch (e) {
            console.error("[placesInterop.saveLastSearch]", e);
        }
    };
    ns.loadLastSearch = async function () {
        if (chrome?.storage?.local?.get) {
            return new Promise((resolve) => chrome.storage.local.get("placesSorter:last", (d) => resolve(d["placesSorter:last"] || null)));
        }
        const raw = localStorage.getItem("placesSorter:last");
        return raw ? JSON.parse(raw) : null;
    };
   

    // ---------------- Abrir painel (sem reload) ----------------
    ns.askOpenPanel = async function () {
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (tab?.id) {
                await chrome.tabs.sendMessage(tab.id, { type: "OPEN_PLACES_PANEL" });
            }
        } catch (e) {
            console.error("[placesInterop.askOpenPanel]", e);
        }
    };

    // ---------------- Centro do Maps ----------------
    ns.getMapCenterFromActiveTab = function () {
        return new Promise((resolve) => {
            if (!chrome?.tabs?.query) return resolve(null);
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                const tab = tabs && tabs[0];
                const url = tab && tab.url;
                if (!url) return resolve(null);

                let m = url.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)z/);
                if (m) return resolve({ lat: parseFloat(m[1]), lng: parseFloat(m[2]) });
                m = url.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
                if (m) return resolve({ lat: parseFloat(m[1]), lng: parseFloat(m[2]) });
                m = url.match(/[?&]ll=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
                if (m) return resolve({ lat: parseFloat(m[1]), lng: parseFloat(m[2]) });

                chrome.tabs.sendMessage(tab.id, { type: "GET_MAP_CENTER" }, (resp) => {
                    if (resp && resp.ok && resp.center) resolve(resp.center);
                    else resolve(null);
                });
            });
        });
    };

    // ---------------- TextSearch “até 60” ----------------
    ns.textSearchPaged = async function (apiKey, { textQuery, regionCode, languageCode, locationBias, maxResults = 20 }) {
        const url = "https://places.googleapis.com/v1/places:searchText";
        const fieldMask = [
            "places.id", "places.displayName", "places.formattedAddress", "places.location",
            "places.rating", "places.userRatingCount", "places.viewport", "places.priceLevel",
            "nextPageToken"
        ].join(",");

        const all = []; let pageToken = null;
        while (all.length < maxResults) {
            const body = { textQuery, languageCode, regionCode, pageSize: Math.min(20, maxResults - all.length) };
            if (locationBias) body.locationBias = locationBias;
            if (pageToken) body.pageToken = pageToken;

            const res = await fetch(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": fieldMask,
                    "Cache-Control": "no-cache",
                    "Pragma": "no-cache" },
                body: JSON.stringify(body)
            });

            const raw = await res.text(); let json = null; try { json = JSON.parse(raw); } catch { }
            const arr = json?.places || []; for (const p of arr) all.push(p);
            pageToken = json?.nextPageToken || null;
            if (!res.ok || !pageToken || arr.length === 0) {
                return { ok: res.ok, status: res.status, statusText: res.statusText, responseRaw: raw, responseJson: { total: all.length, places: all } };
            }
            await new Promise((r) => setTimeout(r, 2000));
        }
        return { ok: true, status: 200, statusText: "OK", responseRaw: JSON.stringify({ total: all.length }), responseJson: { total: all.length, places: all } };
    };

    // ---------------- Sua API de sentimento (modo "api") ----------------
    // ---------------- Sua API de sentimento (modo "api") ----------------
    ns.fetchSentimentScore = async function (baseUrl, tipo, qtdReviews, placeId) { // Adicionado placeId
        const t0 = performance.now();
        const ts = Date.now(); // cache buster
        let finalScore = null; // Inicializa com null
        let apiDetails = { // Objeto para armazenar os detalhes da API
            NotaFinal: null,
            Tempo_Scraping_ms: null,
            Tempo_Analise_Sentimento_ms: null,
            Num_Reviews_Coletados: null,
            Falha_Scraping_Flag: false
        };
        let rawResponseText = ""; // Para armazenar o texto bruto da resposta

        try {
            const url = (baseUrl || "").replace(/\/$/, "") + `/score/final?cb=${ts}`;
            const mapsUrl = `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}&hl=pt-BR`; // Usar placeId aqui

            const res = await fetch(url, {
                method: "POST",
                cache: "no-store", // ⬅️ evita cache no cliente
                headers: {
                    "Content-Type": "application/json",
                    "Cache-Control": "no-cache",
                    "Pragma": "no-cache",
                    "X-Bypass-Cache": "1"            // ⬅️ sinal para a API ignorar IMemoryCache
                },
                body: JSON.stringify({
                    url: mapsUrl,
                    tipo,
                    qtdReviews,
                    nonce: ts                        // ⬅️ corpo único (o servidor pode ignorar; é só p/ não colidir)
                })
            });

            rawResponseText = await res.text();
            console.log("[ownAPI] Raw response text:", rawResponseText); // <--- ADICIONE ESTA LINHA
            let json = null;
            try {
                json = JSON.parse(rawResponseText);
            } catch (e) {
                console.warn("[ownAPI] Falha ao parsear JSON:", e, "Raw:", rawResponseText);
                apiDetails.Falha_Scraping_Flag = true;
            }

            console.info("[ownAPI] POST chamada enviada para a Url", { mapsUrl });

            if (json && typeof json.notaFinal === "number") { // <--- MUDANÇA AQUI
                finalScore = json.notaFinal; // <--- E AQUI
                apiDetails = {
                    NotaFinal: json.notaFinal, // <--- E AQUI (mantendo o nome para o .NET, mas lendo o JSON correto)
                    Tempo_Scraping_ms: json.tempo_Scraping_ms ?? null, // <--- AJUSTAR OUTROS TAMBÉM
                    Tempo_Analise_Sentimento_ms: json.tempo_Analise_Sentimento_ms ?? null, // <--- AJUSTAR OUTROS TAMBÉM
                    Num_Reviews_Coletados: json.num_Reviews_Coletados ?? null, // <--- AJUSTAR OUTROS TAMBÉM
                    Falha_Scraping_Flag: !!json.falha_Scraping_Flag // <--- AJUSTAR OUTROS TAMBÉM
                };
            } else {
                // Se a NotaFinal não vier, ou não for numérica, assume falha ou valor padrão
                console.warn("[ownAPI] NotaFinal não encontrada ou não é numérica na resposta da API.", { json });
                apiDetails.Falha_Scraping_Flag = true;
                // Opcional: definir um score padrão em caso de falha da API
                finalScore = 2.5; // Exemplo: valor neutro como no seu C#
            }

            const dt = Math.round(performance.now() - t0);
            console.info("[ownAPI] POST /score/final", { status: res.status, ms: dt, score: finalScore });

            return {
                ok: res.ok,
                status: res.status,
                score: finalScore,
                ms: dt,
                api: apiDetails,
                raw: rawResponseText
            };

        } catch (e) {
            const dt = Math.round(performance.now() - t0);
            console.error("[ownAPI] fetch failed:", e, "ms=", dt);
            apiDetails.Falha_Scraping_Flag = true;
            return {
                ok: false, status: 0, score: null, raw: String(e), ms: dt,
                api: apiDetails // Retorna os detalhes da API com a flag de falha
            };
        }
    };

   
    // ---------------- Reviews (NEW e LEGACY) ----------------
    // LEGACY corrigido: 'reviews_sort' (não 'review_sort')
    ns.getLegacyReviews = async function (apiKey, placeId, language, sortNewest) {
        const ts = Date.now();
        const params = new URLSearchParams({
            place_id: placeId,
            language: language || "pt-BR",
            key: apiKey,
            reviews_no_translations: "true",
            reviews_sort: sortNewest ? "newest" : "most_relevant",
            "_": String(ts) // cache buster
        });
        const url = `https://maps.googleapis.com/maps/api/place/details/json?${params.toString()}`;
        const res = await fetch(url, {
            cache: "no-store",
            headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" }
        });
        const json = await res.json().catch(() => ({}));
        const arr = json?.result?.reviews || [];
        return arr.map(r => ({
            rating: typeof r.rating === "number" ? r.rating : null,
            text: norm(r.text),
            source: sortNewest ? "legacy_newest" : "legacy_relevant",
            lang: language
        })).filter(r => r.text);
    };

    // Coleta simplificada: 5 NEW + 5 LEGACY newest + 5 LEGACY most_relevant = até 15
    ns.collectLocalReviews15 = async function (apiKey, placeId, languageCode, regionCode) {
        const out = [];

        // 5 do NEW
        try {
            const top5 = await ns.getNewReviewsTop5(apiKey, placeId, languageCode, regionCode);
            top5.forEach(x => out.push({ ...x, source: "new", lang: languageCode }));
        } catch (e) { console.warn("[collect15][new]", e); }

        // 5 LEGACY newest
        try {
            const legN = await ns.getLegacyReviews(apiKey, placeId, languageCode, true);
            legN.slice(0, 5).forEach(x => out.push(x));
        } catch (e) { console.warn("[collect15][legacy-newest]", e); }

        // 5 LEGACY most_relevant
        try {
            const legR = await ns.getLegacyReviews(apiKey, placeId, languageCode, false);
            legR.slice(0, 5).forEach(x => out.push(x));
        } catch (e) { console.warn("[collect15][legacy-rel]", e); }

        return uniqByText(out).slice(0, 15);
    };

    // ---------------- Azure Opinion Mining (REST) ----------------
    // 1) helper principal: tenta rota antiga, cai para nova se 404
    // Tenta a rota clássica (TA 3.2). Se 404, cai para a Language 2023-04-01.
    async function azureAnalyzeBatch(endpoint, key, docs /* strings */) {
        const base = endpoint.replace(/\/+$/, "");
        const url = `${base}/language/:analyze-text?api-version=2023-04-01`;

        const documents = sanitizeDocs(docs);
        if (documents.length === 0) {
            return { flavor: "lang2023", json: { results: { documents: [] } } };
        }

        // payload na forma correta (opinionMining dentro de parameters)
        const body = {
            kind: "SentimentAnalysis",
            parameters: {
                opinionMining: true,
                modelVersion: "latest"
            },
            analysisInput: { documents }
        };

        // alguns recursos aceitam 'api-key', outros 'Ocp-Apim-Subscription-Key' — mandamos ambos
        const res = await fetch(url, {
            method: "POST",
            headers: {
                "api-key": key,
                "Ocp-Apim-Subscription-Key": key,
                "Content-Type": "application/json",
                "Accept": "application/json",
                "Cache-Control": "no-cache",
                "Pragma": "no-cache"
            },
            body: JSON.stringify(body)
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
            console.error("[Azure Lang 2023] HTTP", res.status, json);
            throw new Error(`Azure Lang ${res.status}`);
        }
        return { flavor: "lang2023", json };
    }


    function to01(pos, neg) { return Math.max(0, Math.min(1, (pos - neg + 1) / 2)); }

    // dicionário e pesos (mesmo que você já tinha) — mantidos
    const AspectSynonyms = new Map([
        // PREÇO
        ["preço", "PRECO"], ["preco", "PRECO"], ["valor", "PRECO"],
        ["caro", "PRECO"], ["caríssimo", "PRECO"], ["carissima", "PRECO"],
        ["barato", "PRECO"], ["baratíssimo", "PRECO"], ["baratissima", "PRECO"],
        ["custo", "PRECO"], ["custo beneficio", "PRECO"], ["custo-benefício", "PRECO"],
        ["cobrança", "PRECO"], ["cobranca", "PRECO"], ["taxa", "PRECO"],

        // ATENDIMENTO / SERVIÇO
        ["atendimento", "ATENDIMENTO"], ["serviço", "ATENDIMENTO"], ["servico", "ATENDIMENTO"],
        ["garçom", "ATENDIMENTO"], ["garcom", "ATENDIMENTO"], ["equipe", "ATENDIMENTO"],
        ["staff", "ATENDIMENTO"], ["recepção", "ATENDIMENTO"], ["recepcao", "ATENDIMENTO"],
        ["educação", "ATENDIMENTO"], ["educacao", "ATENDIMENTO"], ["simpatia", "ATENDIMENTO"],
        ["cortesia", "ATENDIMENTO"], ["tratamento", "ATENDIMENTO"],
        ["orientação", "ATENDIMENTO"], ["orientacao", "ATENDIMENTO"],
        ["farmacêutico", "ATENDIMENTO"], ["farmaceutico", "ATENDIMENTO"],

        // QUALIDADE
        ["qualidade", "QUALIDADE"], ["experiência", "QUALIDADE"], ["experiencia", "QUALIDADE"],
        ["excelente", "QUALIDADE"], ["horrível", "QUALIDADE"], ["horrivel", "QUALIDADE"],
        ["péssimo", "QUALIDADE"], ["péssima", "QUALIDADE"], ["pessimo", "QUALIDADE"], ["pessima", "QUALIDADE"],
        ["sabor", "QUALIDADE"], ["gostoso", "QUALIDADE"], ["delicioso", "QUALIDADE"], ["ruim", "QUALIDADE"],
        ["fresco", "QUALIDADE"], ["velho", "QUALIDADE"], ["estragado", "QUALIDADE"],

        // COMIDA
        ["comida", "COMIDA"], ["prato", "COMIDA"], ["pratos", "COMIDA"],
        ["cardápio", "COMIDA"], ["cardapio", "COMIDA"], ["pizza", "COMIDA"],
        ["massa", "COMIDA"], ["carne", "COMIDA"], ["peixe", "COMIDA"],

        // PORÇÃO
        ["porção", "PORCAO"], ["porcao", "PORCAO"], ["quantidade", "PORCAO"], ["tamanho", "PORCAO"],

        // TEMPERATURA / APRESENTAÇÃO
        ["temperatura", "TEMPERATURA"], ["frio", "TEMPERATURA"], ["morno", "TEMPERATURA"], ["gelado", "TEMPERATURA"],
        ["apresentação", "APRESENTACAO"], ["apresentacao", "APRESENTACAO"], ["empratamento", "APRESENTACAO"],

        // BEBIDA
        ["bebida", "BEBIDA"], ["drink", "BEBIDA"], ["drinks", "BEBIDA"],
        ["chopp", "BEBIDA"], ["cerveja", "BEBIDA"], ["vinho", "BEBIDA"], ["coquetel", "BEBIDA"],

        // TEMPO
        ["demora", "TEMPO"], ["fila", "TEMPO"], ["entrada", "TEMPO"], ["rápido", "TEMPO"], ["rapido", "TEMPO"],
        ["lento", "TEMPO"], ["espera", "TEMPO"], ["demorou", "TEMPO"], ["entrega", "TEMPO"],
        ["agilidade", "TEMPO"], ["rapidez", "TEMPO"],

        // LIMPEZA
        ["limpeza", "LIMPEZA"], ["higiene", "LIMPEZA"], ["sujo", "LIMPEZA"], ["suja", "LIMPEZA"],
        ["limpo", "LIMPEZA"], ["limpa", "LIMPEZA"], ["cheiro", "LIMPEZA"], ["odor", "LIMPEZA"],

        // AMBIENTE / CONFORTO
        ["ambiente", "AMBIENTE"], ["barulho", "AMBIENTE"],
        ["acústica", "AMBIENTE"], ["acustica", "AMBIENTE"],
        ["climatização", "AMBIENTE"], ["climatizacao", "AMBIENTE"],
        ["decoração", "AMBIENTE"], ["decoracao", "AMBIENTE"],
        ["iluminação", "AMBIENTE"], ["iluminacao", "AMBIENTE"],
        ["lotado", "AMBIENTE"], ["lotação", "AMBIENTE"], ["lotacao", "AMBIENTE"],
        ["conforto", "CONFORTO"], ["cadeira", "CONFORTO"], ["mesa", "CONFORTO"], ["banheiro", "CONFORTO"],

        // LOCALIZAÇÃO / SEGURANÇA / ACESSO
        ["localização", "LOCALIZACAO"], ["localizacao", "LOCALIZACAO"], ["acesso", "LOCALIZACAO"],
        ["estacionamento", "ESTACIONAMENTO"], ["vaga", "ESTACIONAMENTO"], ["valet", "ESTACIONAMENTO"],
        ["segurança", "SEGURANCA"], ["seguranca", "SEGURANCA"], ["revista", "SEGURANCA"], ["portaria", "SEGURANCA"],
        ["acessibilidade", "ACESSIBILIDADE"], ["rampa", "ACESSIBILIDADE"], ["cadeirante", "ACESSIBILIDADE"],

        // SUPERMERCADO
        ["variedade", "VARIEDADE"], ["opções", "VARIEDADE"], ["opcoes", "VARIEDADE"],
        ["estoque", "ESTOQUE"], ["faltando", "ESTOQUE"], ["ruptura", "ESTOQUE"],
        ["vencido", "FRESCOR"], ["validade", "FRESCOR"], ["frescor", "FRESCOR"],

        // BOATE
        ["música", "MUSICA"], ["musica", "MUSICA"], ["som", "MUSICA"], ["dj", "MUSICA"],
        ["playlist", "MUSICA"], ["setlist", "MUSICA"], ["banda", "MUSICA"],
        ["palco", "MUSICA"], ["pista", "MUSICA"], ["dança", "MUSICA"], ["danca", "MUSICA"],

        // SHOPPING
        ["lojas", "LOJAS"], ["loja", "LOJAS"], ["mix de lojas", "LOJAS"],
        ["praça de alimentação", "ALIMENTACAO"], ["praca de alimentacao", "ALIMENTACAO"],
        ["alimentação", "ALIMENTACAO"], ["alimentacao", "ALIMENTACAO"],

        // FARMÁCIA
        ["remédio", "ESTOQUE"], ["remedio", "ESTOQUE"], ["medicamento", "ESTOQUE"],
        ["genérico", "VARIEDADE"], ["generico", "VARIEDADE"], ["marca", "VARIEDADE"],
        ["manipulado", "VARIEDADE"], ["manipulação", "VARIEDADE"], ["manipulacao", "VARIEDADE"],
        ["receita", "ATENDIMENTO"], ["receituário", "ATENDIMENTO"], ["receituario", "ATENDIMENTO"]
    ]);


    const WeightsByType = {
        Restaurante: { COMIDA: .34, QUALIDADE: .10, ATENDIMENTO: .18, TEMPO: .06, AMBIENTE: .07, LIMPEZA: .06, PRECO: .08, PORCAO: .06, TEMPERATURA: .03, APRESENTACAO: .02 },
        Bar: { BEBIDA: .26, COMIDA: .16, ATENDIMENTO: .18, AMBIENTE: .16, PRECO: .08, TEMPO: .06, LIMPEZA: .05, SEGURANCA: .05 },
        Boate: { MUSICA: .30, AMBIENTE: .18, BEBIDA: .12, ATENDIMENTO: .10, SEGURANCA: .12, PRECO: .06, TEMPO: .07, LIMPEZA: .05 },
        Farmacia: { ESTOQUE: .28, PRECO: .18, ATENDIMENTO: .16, TEMPO: .12, VARIEDADE: .10, QUALIDADE: .06, ACESSIBILIDADE: .05, LIMPEZA: .05 },
        Hospital: { QUALIDADE: .30, ATENDIMENTO: .22, TEMPO: .18, LIMPEZA: .12, ACESSIBILIDADE: .06, CONFORTO: .06, SEGURANCA: .04, PRECO: .02 },
        Hotel: { CONFORTO: .24, LIMPEZA: .18, ATENDIMENTO: .16, AMBIENTE: .10, LOCALIZACAO: .10, PRECO: .08, ACESSIBILIDADE: .06, SEGURANCA: .04, QUALIDADE: .04 },
        Supermercado: { VARIEDADE: .24, ESTOQUE: .18, FRESCOR: .16, PRECO: .14, TEMPO: .10, ATENDIMENTO: .08, LIMPEZA: .06, LOCALIZACAO: .04 },
        Shopping: { LOJAS: .28, ALIMENTACAO: .14, AMBIENTE: .12, ESTACIONAMENTO: .12, SEGURANCA: .12, LIMPEZA: .08, ACESSIBILIDADE: .08, TEMPO: .06 },
        Generico: { QUALIDADE: .28, ATENDIMENTO: .20, PRECO: .14, TEMPO: .12, LIMPEZA: .10, AMBIENTE: .08, LOCALIZACAO: .04, SEGURANCA: .04 }
    };

    function mapAspect(raw) {
        if (!raw) return null;
        const k = raw.trim();
        if (AspectSynonyms.has(k)) return AspectSynonyms.get(k);
        for (const [key, val] of AspectSynonyms.entries()) {
            if (k.toLowerCase().includes(key.toLowerCase())) return val;
        }
        return null;
    }

    // Entrada: { texts:string[], langs:string[], tipo, endpoint, key }
    ns.azureOpinionMiningScore = async function (cfg) {
        const { texts, langs, tipo, endpoint, key } = cfg;
        const clean = (texts || []).map(norm).filter(Boolean);
        if (!clean.length || !endpoint || !key) return { score: null, aspects: [], perReviewStars: [] };

        const AzureBatchSize = 10;
        let perReviewStars = [];
        let results = [];

        // roda só nos idiomas passados (no seu caso: [languageCode])
        for (const lang of (langs && langs.length ? langs : ["pt-BR"])) {
            results = []; perReviewStars = [];
            try {
                for (let i = 0; i < clean.length; i += AzureBatchSize) {
                    const batch = clean.slice(i, i + AzureBatchSize);
                    const resp = await azureAnalyzeBatch(endpoint, key, batch, lang);
                    const docs = extractDocs(resp);

                    //const docs = json.documents || [];

                    for (const d of docs) {
                        // nota por documento (0..1) → estrelas
                        if (d.confidenceScores) {
                            const pos = d.confidenceScores.positive ?? 0;
                            const neu = d.confidenceScores.neutral ?? 0;
                            const doc01 = Math.max(0, Math.min(1, pos + 0.5 * neu));
                            perReviewStars.push(Math.round((1 + 4 * doc01) * 10) / 10);
                        } else perReviewStars.push(3.0);

                        if (Array.isArray(d.sentences)) {
                            for (const s of d.sentences) {
                                for (const op of (s.opinions || [])) {
                                    let canonical = mapAspect(op.target?.text);
                                    if (!canonical) {
                                        for (const a of (op.assessments || [])) { canonical = mapAspect(a.text); if (canonical) break; }
                                    }
                                    if (!canonical) continue;
                                    const t01 = to01(op.target?.confidenceScores?.positive ?? 0, op.target?.confidenceScores?.negative ?? 0);
                                    let a01 = t01;
                                    if (op.assessments?.length) {
                                        const arr = op.assessments.map(a => to01(a.confidenceScores?.positive ?? 0, a.confidenceScores?.negative ?? 0));
                                        a01 = 0.70 * t01 + 0.30 * (arr.reduce((x, y) => x + y, 0) / arr.length);
                                    }
                                    results.push({ aspect: canonical, score01: a01 });
                                }
                            }
                        }
                    }
                }
                break; // conseguiu neste idioma
            } catch (e) {
                // tenta próximo idioma; se todos falharem, devolvemos score:null
                results = []; perReviewStars = [];
            }
        }

        if (!perReviewStars.length) return { score: null, aspects: [], perReviewStars: [] };

        // agrega por aspecto
        const groups = new Map();
        for (const r of results) {
            const g = groups.get(r.aspect) || { sum: 0, n: 0 };
            g.sum += r.score01; g.n += 1; groups.set(r.aspect, g);
        }
        const aspects = Array.from(groups.entries()).map(([aspect, g]) => ({ aspect, avg01: g.sum / g.n, count: g.n }));

        const weights = WeightsByType[tipo] || WeightsByType.Generico;
        let num = 0, den = 0;
        for (const a of aspects) { const w = weights[a.aspect]; if (w > 0) { num += w * a.avg01; den += w; } }
        const aspect01 = den > 0 ? (num / den) : 0;

        const docAvg = perReviewStars.reduce((x, y) => x + y, 0) / perReviewStars.length; // 1..5
        const doc01 = Math.max(0, Math.min(1, (docAvg - 1) / 4)); // 0..1

        const WEIGHT_ASPECTS = 0.60, WEIGHT_DOC = 0.40;

        let combined01;
        if (den <= 0 && !(doc01 > 0)) {
            combined01 = 0.0;                 // nada para combinar
        } else if (den <= 0) {
            combined01 = doc01;               // 100% documento (como no C#)
        } else if (!(doc01 > 0)) {
            combined01 = aspect01;            // 100% aspectos (como no C#)
        } else {
            combined01 = WEIGHT_ASPECTS * aspect01 + WEIGHT_DOC * doc01;
        }

        const final = Math.round((1 + 4 * Math.max(0, Math.min(1, combined01))) * 100) / 100;
        return { score: final, aspects, perReviewStars };
        
    };
    ns.ensureContentScript = async function () {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab && tab.url && tab.url.startsWith('https://www.google.com/maps/')) {
            try {
                // Tenta injetar interop.js e contentScript.js
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    files: ['interop.js', 'contentScript.js']
                });
                console.log("Content scripts injected successfully.");
                return true;
            } catch (e) {
                console.error("Failed to inject content scripts:", e);
                return false;
            }
        }
        console.warn("Current tab is not a Google Maps page, cannot inject content scripts.");
        return false;
    };
    function sanitizeDocs(docs) {
        const MAX_CHARS = 5100; // margem de segurança
        const out = [];
        let idx = 1;
        for (const t of docs || []) {
            if (!t) continue;
            const s = String(t).trim();
            if (s.length < 2) continue;
            out.push({ id: String(idx++), language: "pt-BR", text: s.slice(0, MAX_CHARS) });
        }
        return out;
    }
    function extractDocs(resp) {
        // shape esperado: { results: { documents: [...] } }
        return resp?.json?.results?.documents || [];
    }
})(window.placesInterop);



// ===== Runner SEQUENCIAL (espera terminar) =====
(function (ns) {
    let _indexDotNetRef = null;
    ns.setIndexDotNetRef = function (dotNetRef) {
        _indexDotNetRef = dotNetRef;
        console.log("[Interop.js - iframe] _indexDotNetRef set:", !!_indexDotNetRef);
    };
    // Aguarda até que o Blazor sinalize conclusão da iteração (ou estoura timeout)
    ns.waitForRunComplete = function (runId, timeoutMs = 10 * 60 * 2000) { // 10 min default
        return new Promise((resolve, reject) => {
            let done = false;
            const cleanup = () => {
                done = true;
                chrome.storage.onChanged.removeListener(onChanged);
                clearTimeout(timer);
            };
            const onChanged = (changes, area) => {
                if (area !== "local") return;
                const ch = changes["runner:lastComplete"];
                if (!ch) return;
                const v = ch.newValue;
                if (v === runId) { cleanup(); resolve(); }
            };
            const timer = setTimeout(() => {
                if (!done) { cleanup(); reject(new Error("Timeout aguardando conclusão do runId " + runId)); }
            }, timeoutMs);

            chrome.storage.onChanged.addListener(onChanged);
        });
    };

    // Blazor chama isto quando terminar uma iteração
    ns.markRunComplete = async function (runId) {
        await chrome.storage.local.set({ "runner:lastComplete": runId });
    };

    
    ns.triggerSearchInIframe = async function (payload) {
        try {
            const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (activeTab?.id) {
                console.log("[Interop.js - popup/ext] Sending 'TRIGGER_SEARCH_IN_IFRAME' to content script in tab:", activeTab.id);
                await chrome.tabs.sendMessage(activeTab.id, { type: "TRIGGER_SEARCH_IN_IFRAME", payload: payload });
            } else {
                console.warn("[placesInterop.triggerSearchInIframe] No active tab found to send message.");
            }
        } catch (e) {
            console.error("[placesInterop.triggerSearchInIframe] Error:", e);
        }
    };
    
    if (window.self !== window.top) { // Checa se estamos em um iframe
        console.log("[Interop.js - iframe] Running inside an iframe. Attaching message listener.");
        window.addEventListener('message', async (event) => {
            const msg = event.data;
            if (msg && msg.type === 'TRIGGER_SEARCH_FROM_PARENT') {
                if (_indexDotNetRef) {
                    await _indexDotNetRef.invokeMethodAsync("TriggerSearchFromInterop", msg.payload);
                } else {
                    console.warn("[Interop.js - iframe] _indexDotNetRef not set. Cannot trigger search.");
                }
            } else if (msg && msg.type === 'UPDATE_RUNNER_PROGRESS_FROM_PARENT') {
                if (_indexDotNetRef) {
                    await _indexDotNetRef.invokeMethodAsync("UpdateRunnerProgressFromInterop", msg.payload);
                } else {
                    console.warn("[Interop.js - iframe] _indexDotNetRef not set. Cannot update runner progress.");
                }
            } else if (msg && msg.type === 'EXPORT_EXPERIMENT_RESULTS_FROM_PARENT') { // NOVO HANDLER
                if (_indexDotNetRef) {
                    //console.log("[Interop.js - iframe] Invoking ExportAndClearExperimentResults on Blazor component.");
                    await _indexDotNetRef.invokeMethodAsync("ExportAndClearExperimentResults");
                } else {
                    console.warn("[Interop.js - iframe] _indexDotNetRef not set. Cannot export experiment results.");
                }
            }
        });
    }
    
    
        ns.startBackgroundRunner = async function (payload, iterations = 30, delayMs = 2000) {
            return new Promise((resolve) => {
                chrome.runtime.sendMessage(
                    { type: "RUNNER_START", iterations, delayMs, payload },
                    (resp) => resolve(resp || { ok: false, error: "No response" })
                );
            });
    };
    ns.downloadFile = function (filename, base64Data, contentType) {
        const link = document.createElement('a');
        link.href = `data:${contentType};base64,${base64Data}`;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };
    // NOVO: Método para Blazor chamar e exportar os resultados
    ns.exportExperimentResults = async function (filename, csvContent) {
        // Reutiliza a função de download existente
        ns.downloadFile(filename, btoa(unescape(encodeURIComponent(csvContent))), "text/csv");
        console.log(`[Interop.js] Pedido de download para ${filename} enviado.`);
    };
    
})(window.placesInterop = window.placesInterop || {});
