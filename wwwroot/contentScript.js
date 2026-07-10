// contentScript.js
(() => {
    // Garante DOM pronto
    const ready = (fn) => {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn, { once: true });
        } else {
            fn();
        }
    };

    ready(() => {
        // Evita duplicar
        if (document.querySelector('#places-sorter-toggle')) return;

        // Utilitários "seguros"
        const d = document;
        const create = d.createElement.bind(d);
        const root = d.documentElement || d.body || d;

        // Botão
        const btn = create('button');
        btn.id = 'places-sorter-toggle';
        btn.textContent = 'Places Sorter';

        // Se algum site bagunçou o prototype, cai no onclick
        if (typeof btn.addEventListener === 'function') {
            btn.addEventListener('click', togglePanel);
        } else {
            btn.onclick = togglePanel;
        }
        root.appendChild(btn);

        // Iframe do painel
        const frame = create('iframe');
        frame.id = 'places-sorter-iframe';
        frame.src = chrome.runtime.getURL('index.html');
        root.appendChild(frame);

        function togglePanel() {
            frame.style.display = (frame.style.display === 'none' || !frame.style.display) ? 'block' : 'none';
            // Quando o painel é aberto, ele deve carregar a última busca por si mesmo
            // Mas não disparar um compute, a menos que seja instruído (e o popup já fez isso)
            //chrome.runtime.sendMessage({ type: 'PANEL_OPENED' });
        }

        // Abrir via mensagem (enviada pelo popup)
        chrome.runtime.onMessage.addListener((msg) => {
            if (msg && msg.type === 'OPEN_PLACES_PANEL') {
                frame.style.display = 'block';
            }
        });
        
        // Também responde com o centro atual do Maps (parse da URL @lat,lng,zoom)
        chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
            if (msg && msg.type === 'GET_MAP_CENTER') {
                try {
                    const href = window.location.href;
                    // Padrão comum: .../@-19.9999,-43.9999,15z ...
                    const m = href.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)z/);
                    if (m) {
                        const lat = parseFloat(m[1]);
                        const lng = parseFloat(m[2]);
                        sendResponse({ ok: true, center: { lat, lng } });
                    } else {
                        sendResponse({ ok: false, error: 'No @lat,lng in URL' });
                    }
                } catch (e) {
                    sendResponse({ ok: false, error: String(e) });
                }
                return true; // mantém o canal aberto
            }
            // *** NOVO: Mensagem para o iframe iniciar uma busca ou atualizar progresso ***
            if (msg && msg.type === 'TRIGGER_SEARCH_IN_IFRAME') {
                //console.log("[ContentScript] Received 'TRIGGER_SEARCH_IN_IFRAME' message. Posting to iframe.");
                const iframeWindow = frame.contentWindow;

                if (iframeWindow) {
                    iframeWindow.postMessage({ type: 'TRIGGER_SEARCH_FROM_PARENT', payload: msg.payload }, chrome.runtime.getURL(''));
                } else {
                    //console.error("[ContentScript] iframeWindow is not available for TRIGGER_SEARCH_IN_IFRAME.");
                }
                // Não precisamos de sendResponse aqui, então podemos retornar false ou nada.
                // Retornar false ou nada indica que a resposta não será enviada de forma assíncrona.
                return false;
            }
            if (msg && msg.type === 'RUNNER_PROGRESS_IN_IFRAME') {
                //console.log("[ContentScript] Received 'RUNNER_PROGRESS_IN_IFRAME' message. Posting to iframe.");
                const iframeWindow = frame.contentWindow;
                if (iframeWindow) {
                    iframeWindow.postMessage({ type: 'UPDATE_RUNNER_PROGRESS_FROM_PARENT', payload: msg.payload }, chrome.runtime.getURL(''));
                } else {
                    console.error("[ContentScript] iframeWindow is not available for RUNNER_PROGRESS_IN_IFRAME.");
                }
                // Idem, não precisamos de sendResponse aqui.
                return false;
            }
            // NOVO: Handler para exportar os resultados do experimento
            if (msg && msg.type === 'EXPORT_EXPERIMENT_RESULTS') {
                //console.log("[ContentScript] Received 'EXPORT_EXPERIMENT_RESULTS' message. Posting to iframe.");
                const iframeWindow = frame.contentWindow;
                if (iframeWindow) {
                    // Notifica o iframe (Index.razor) para exportar os resultados
                    iframeWindow.postMessage({ type: 'EXPORT_EXPERIMENT_RESULTS_FROM_PARENT' }, chrome.runtime.getURL(''));
                } else {
                    console.error("[ContentScript] iframeWindow is not available for EXPORT_EXPERIMENT_RESULTS.");
                }
                return false; // Não há resposta assíncrona imediata para este
            }
            // Se nenhuma das condições acima for atendida, não há resposta assíncrona.
            //console.log("[ContentScript] Received unknown message type:", msg?.type);
            return false;
        });
        


    });
})();
