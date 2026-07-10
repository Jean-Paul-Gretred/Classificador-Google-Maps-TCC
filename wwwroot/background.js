// background.js (MV3 service worker)

async function findMapsTab() {
    const tabs = await chrome.tabs.query({ url: "https://www.google.com/maps/*" });
    // prioriza a aba ativa; se não houver, pega a primeira
    const active = tabs.find(t => t.active) || tabs[0];
    return active?.id || null;
}

function waitForRunComplete(runId, timeoutMs = 20 * 60 * 1000) {
    return new Promise((resolve, reject) => {
        let done = false;
        const timer = setTimeout(() => {
            if (!done) {
                cleanup();
                reject(new Error("Timeout aguardando conclusão do runId " + runId));
            }
        }, timeoutMs);

        const onChanged = (changes, area) => {
            if (area !== "local") return;
            const ch = changes["runner:lastComplete"];
            if (!ch) return;
            const v = ch.newValue;
            if (v === runId) {
                cleanup();
                resolve();
            }
        };

        function cleanup() {
            done = true;
            clearTimeout(timer);
            chrome.storage.onChanged.removeListener(onChanged);
        }

        chrome.storage.onChanged.addListener(onChanged);
    });
}

// Mensagens vindas do popup/interop com a ordem de iniciar o runner
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type === "RUNNER_START") {
        (async () => {
            try {
                const { iterations, delayMs, payload } = msg;
                const tabId = await findMapsTab();
                if (!tabId) throw new Error("Nenhuma aba do Google Maps encontrada.");

                // Abre/mostra o painel no Maps (iframe index.html)
                await chrome.tabs.sendMessage(tabId, { type: "OPEN_PLACES_PANEL" });

                // Notifica progresso inicial no iframe
                await chrome.tabs.sendMessage(tabId, {
                    type: "RUNNER_PROGRESS_IN_IFRAME",
                    payload: { current: 0, total: iterations, isRunning: true }
                });

                for (let i = 1; i <= iterations; i++) {
                    const runId = `${Date.now()}-${i}`;

                    // Prepara um payload NOVO a cada iteração, usando os parâmetros informados agora
                    const iterPayload = {
                        ...payload,
                        isRunnerContext: true,
                        __run: i, // Adiciona o número da iteração
                        __runId: runId,
                        __runnerTotalIterations: iterations // Adiciona o total de iterações
                    };

                    // Dispara a busca no iframe
                    await chrome.tabs.sendMessage(tabId, {
                        type: "TRIGGER_SEARCH_IN_IFRAME",
                        payload: iterPayload
                    });

                    // Aguarda o Index.razor sinalizar término da iteração atual
                    await waitForRunComplete(runId);

                    // Atualiza barra de progresso no iframe
                    await chrome.tabs.sendMessage(tabId, {
                        type: "RUNNER_PROGRESS_IN_IFRAME",
                        payload: { current: i, total: iterations, isRunning: i < iterations }
                    });

                    if (delayMs > 0 && i < iterations) {
                        await new Promise(r => setTimeout(r, delayMs));
                    }
                }

                // *** AQUI É ONDE O DOWNLOAD DEVE SER ACIONADO! ***
                //console.log("[background.js] Todas as iterações do runner concluídas. Acionando exportação de resultados.");
                await chrome.tabs.sendMessage(tabId, { type: "EXPORT_EXPERIMENT_RESULTS" });


                sendResponse({ ok: true });
            } catch (e) {
                console.error("[background runner] erro:", e);
                sendResponse({ ok: false, error: String(e) });
            }
        })();

        // Resposta será async
        return true;
    }
});
