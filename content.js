// =================================================================
// LOGIC XỬ LÝ V19 - 3 CHẾ ĐỘ: LOCAL (data.js) + GEMINI + GROQ
// =================================================================

// 1. Nạp dữ liệu gốc từ data.js
var DATA = [];
if (typeof QUESTION_BANK !== 'undefined' && Array.isArray(QUESTION_BANK)) {
    DATA = QUESTION_BANK;
    console.log("ExamHelper: Loaded " + DATA.length + " questions.");
} else {
    DATA = [{ "q": "Lỗi", "a": "Chưa nạp file data.js!" }];
}

// Chuẩn hóa chuỗi văn bản
function normalize(str) {
    return String(str)
        .normalize('NFC')
        .toLowerCase()
        .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
        .replace(/[“”„‟]/g, '"')
        .replace(/[‘’‚‛]/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

// Bỏ mọi ký tự không phải chữ/số (giữ nguyên chữ có dấu tiếng Việt)
function compact(str) {
    return str.replace(/[^\p{L}\p{N}]/gu, '');
}

function tokens(str) {
    return str.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
}

// Tính trước chỉ mục tìm kiếm Offline
const INDEX = DATA.map(item => {
    const n = normalize(item.q);
    return { item, n, c: compact(n), words: new Set(tokens(n)) };
});

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

function highlightCode(text) {
    const str = String(text);
    if (!str.includes('{') && !str.includes(';') && !str.includes('(')) {
        return escapeHtml(str);
    }
    let code = escapeHtml(str);
    const kw = /\b(int|float|double|char|void|bool|return|if|else|while|for|cout|cin|endl|main|def|import|from|class|try|except|lambda)\b/g;
    return code
        .replace(/(".*?")/g, '<span style="color:#ce9178">$1</span>')
        .replace(kw, '<span style="color:#569cd6; font-weight:bold">$1</span>')
        .replace(/(?<!#|&)\b(\d+)\b/g, '<span style="color:#b5cea8">$1</span>')
        .replace(/(\/\/.*)/g, '<span style="color:#6a9955">$1</span>');
}

try {
    const oldCmd = document.getElementById('gemini-cmd-v14');
    if (oldCmd) oldCmd.remove();

    // --- TRẠNG THÁI ---
    const MODE_ORDER = ['local', 'gemini', 'groq', 'openrouter'];
    const MODE_CONFIG = {
        local: {
            label: 'LOCAL',
            dot: '#94a3b8',
            bg: '#333',
            color: '#cbd5e1',
            border: '#555',
            arrow: '#0f0',
            placeholder: 'Đang chờ bôi đen...'
        },
        gemini: {
            label: 'GEMINI',
            dot: '#4ade80',
            bg: '#173823',
            color: '#86efac',
            border: '#2e7d47',
            arrow: '#4ade80',
            placeholder: 'Bôi đen toàn bộ câu hỏi + 4 đáp án (hoặc dán rồi nhấn Enter)...',
            msgType: 'ASK_GEMINI',
            accent: '#4ade80',
            ansBg: 'rgba(23, 56, 35, 0.45)',
            ansHover: 'rgba(46, 125, 71, 0.65)',
            btnBg: '#1e7e34'
        },
        groq: {
            label: 'GROQ',
            dot: '#fb923c',
            bg: '#3b2110',
            color: '#fdba74',
            border: '#9a4d1c',
            arrow: '#fb923c',
            placeholder: 'Bôi đen toàn bộ câu hỏi + 4 đáp án (hoặc dán rồi nhấn Enter)...',
            msgType: 'ASK_GROQ',
            accent: '#fb923c',
            ansBg: 'rgba(59, 33, 16, 0.45)',
            ansHover: 'rgba(154, 77, 28, 0.65)',
            btnBg: '#c2591b'
        },
        openrouter: {
            label: 'OPENROUTER',
            dot: '#c084fc',
            bg: '#2e1640',
            color: '#d8b4fe',
            border: '#7e3cb0',
            arrow: '#c084fc',
            placeholder: 'Bôi đen toàn bộ câu hỏi + 4 đáp án (hoặc dán rồi nhấn Enter)...',
            msgType: 'ASK_OPENROUTER',
            accent: '#c084fc',
            ansBg: 'rgba(46, 22, 64, 0.48)',
            ansHover: 'rgba(126, 60, 176, 0.65)',
            btnBg: '#7e3cb0'
        }
    };

    let mode = 'local'; // 'local' | 'gemini' | 'groq'
    let lastAiQuery = '';
    let lastAiMode = '';
    let activeReqId = 0;

    // --- GIAO DIỆN CHÍNH ---
    const cmd = document.createElement('div');
    cmd.id = 'gemini-cmd-v14';
    cmd.style.cssText = `
        position: fixed; top: 50px; right: 50px; width: 620px; max-width: 92%;
        background: rgba(30, 30, 30, 0.96); color: #d4d4d4; font-family: 'Consolas', monospace;
        border: 1px solid #444; box-shadow: 0 20px 50px rgba(0,0,0,0.55);
        border-radius: 8px; z-index: 2147483647; display: none; overflow: hidden;
    `;

    // --- HEADER ---
    const header = document.createElement('div');
    header.style.cssText = `background: #2b2b2b; padding: 8px 10px; cursor: move; display: flex; justify-content: space-between; align-items: center; gap: 8px; border-bottom: 1px solid #444; user-select: none;`;

    const title = document.createElement('span');
    title.innerText = `::: HELPER (${DATA.length} Qs) :::`;
    title.style.cssText = "font-size: 12px; font-weight: bold; color: #999; white-space: nowrap;";

    const controls = document.createElement('div');
    controls.style.cssText = "display: flex; align-items: center; gap: 8px;";

    // Công tắc 4 chế độ: Local / Gemini / Groq / OpenRouter
    const modeBtn = document.createElement('button');
    modeBtn.type = 'button';
    modeBtn.title = 'Chuyển chế độ: Local (data.js) → Gemini → Groq → OpenRouter';
    modeBtn.style.cssText = `
        display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px;
        border-radius: 999px; border: 1px solid #555; cursor: pointer;
        font-family: 'Consolas', monospace; font-size: 11px; font-weight: bold;
        transition: all 0.15s ease;
    `;

    // CSS nhỏ cho thanh kéo độ mờ (chấm tròn xanh, rãnh mảnh/ẩn khi trong suốt)
    const styleId = 'eh-stealth-style';
    if (!document.getElementById(styleId)) {
        const st = document.createElement('style');
        st.id = styleId;
        st.textContent = `
            #eh-opacity-range {
                -webkit-appearance: none !important;
                appearance: none !important;
                width: 64px !important;
                min-width: 64px !important;
                max-width: 64px !important;
                height: 14px !important;
                min-height: 14px !important;
                padding: 0 !important;
                margin: 0 !important;
                border: none !important;
                border-radius: 0 !important;
                box-shadow: none !important;
                background: transparent !important;
                box-sizing: border-box !important;
                cursor: pointer !important;
                outline: none !important;
                vertical-align: middle !important;
                flex-shrink: 0 !important;
            }
            #eh-opacity-range::-webkit-slider-runnable-track {
                height: 3px !important;
                border: none !important;
                border-radius: 999px !important;
                background: rgba(255, 255, 255, var(--eh-track-alpha, 0.25)) !important;
            }
            #eh-opacity-range::-webkit-slider-thumb {
                -webkit-appearance: none !important;
                appearance: none !important;
                width: 11px !important;
                height: 11px !important;
                border-radius: 50% !important;
                background: #22c55e !important;
                margin-top: -4px !important;
                padding: 0 !important;
                border: none !important;
                box-shadow: 0 0 4px rgba(34, 197, 94, 0.5) !important;
            }
        `;
        (document.head || document.documentElement).appendChild(st);
    }

    // Opacity slider
    const opacityContainer = document.createElement('div');
    opacityContainer.style.cssText = "display:flex; align-items:center; gap: 4px;";
    const ghostIcon = document.createElement('span');
    ghostIcon.textContent = '👻';
    ghostIcon.style.fontSize = '10px';
    const range = document.createElement('input');
    range.id = 'eh-opacity-range';
    range.type = "range"; range.min = "0"; range.max = "1"; range.step = "0.05"; range.value = "0.95";

    function applyStealthOpacity(val) {
        const v = Math.max(0, Math.min(1, parseFloat(val) || 0));
        cmd.style.background = `rgba(30, 30, 30, ${(0.96 * v).toFixed(3)})`;
        cmd.style.borderColor = `rgba(68, 68, 68, ${v.toFixed(3)})`;
        cmd.style.boxShadow = v === 0 ? 'none' : `0 20px 50px rgba(0, 0, 0, ${(0.55 * v).toFixed(3)})`;

        header.style.background = `rgba(43, 43, 43, ${v.toFixed(3)})`;
        header.style.borderBottomColor = `rgba(68, 68, 68, ${v.toFixed(3)})`;

        title.style.opacity = v;
        modeBtn.style.opacity = v;
        ghostIcon.style.opacity = v;
        inputContainer.style.opacity = v;
        output.style.opacity = v;

        // Khi kéo về 0: toàn bộ UI biến mất, chỉ giữ lại chấm tròn xanh mờ mờ để kéo lại
        range.style.setProperty('--eh-track-alpha', (0.25 * v).toFixed(3));
        range.style.opacity = String(Math.max(v, 0.22));
    }

    range.oninput = (e) => applyStealthOpacity(e.target.value);
    opacityContainer.appendChild(ghostIcon);
    opacityContainer.appendChild(range);

    controls.appendChild(modeBtn);
    controls.appendChild(opacityContainer);

    header.appendChild(title);
    header.appendChild(controls);
    cmd.appendChild(header);

    // --- Ô NHẬP / QUÉT ---
    const inputContainer = document.createElement('div');
    inputContainer.style.cssText = "display:flex; align-items:flex-start; gap:8px; padding:10px; background:rgba(37, 37, 38, 0.85); border-bottom:1px solid #333;";

    const promptArrow = document.createElement('span');
    promptArrow.innerText = '➜';
    promptArrow.style.cssText = "color:#0f0; font-weight:bold; margin-top:3px;";

    const input = document.createElement('textarea');
    input.rows = 1;
    input.placeholder = 'Đang chờ bôi đen...';
    input.style.cssText = `
        flex: 1; background: transparent; border: none; outline: none; color: #fff;
        font-size: 14px; font-weight: bold; font-family: 'Consolas', monospace;
        resize: vertical; max-height: 120px; line-height: 1.4;
    `;

    const askBtn = document.createElement('button');
    askBtn.type = 'button';
    askBtn.innerText = 'Hỏi AI';
    askBtn.style.cssText = `
        display: none; background: #1e7e34; color: #fff; border: none; border-radius: 4px;
        padding: 5px 10px; cursor: pointer; font-family: 'Consolas', monospace;
        font-size: 12px; font-weight: bold; white-space: nowrap;
    `;

    inputContainer.appendChild(promptArrow);
    inputContainer.appendChild(input);
    inputContainer.appendChild(askBtn);
    cmd.appendChild(inputContainer);

    // --- KHU VỰC HIỂN THỊ KẾT QUẢ ---
    const output = document.createElement('div');
    output.style.cssText = `max-height: 430px; overflow-y: auto; padding: 15px;`;
    cmd.appendChild(output);
    document.body.appendChild(cmd);

    function updateModeUI() {
        const cfg = MODE_CONFIG[mode] || MODE_CONFIG.local;
        modeBtn.innerHTML = `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${cfg.dot};"></span> ${cfg.label}`;
        modeBtn.style.background = cfg.bg;
        modeBtn.style.color = cfg.color;
        modeBtn.style.borderColor = cfg.border;
        promptArrow.style.color = cfg.arrow;
        input.placeholder = cfg.placeholder;

        if (mode === 'local') {
            input.rows = 1;
            askBtn.style.display = 'none';
        } else {
            input.rows = 2;
            askBtn.style.display = 'inline-block';
            askBtn.style.background = cfg.btnBg;
        }
    }

    function runCurrentModeSearch(text, force = false) {
        if (mode === 'local') {
            doOfflineSearch(text);
        } else {
            doAiSearch(text, mode, force);
        }
    }

    // --- KHỞI TẠO CHẾ ĐỘ TỪ CHROME STORAGE ---
    if (chrome?.storage?.local) {
        chrome.storage.local.get(['helperMode'], (res) => {
            if (res.helperMode === 'offline') mode = 'local';
            else if (res.helperMode === 'online') mode = 'gemini';
            else if (MODE_ORDER.includes(res.helperMode)) mode = res.helperMode;
            updateModeUI();
        });
    } else {
        updateModeUI();
    }

    // --- CÔNG TẮC LOCAL / GEMINI / GROQ ---
    modeBtn.addEventListener('click', () => {
        const nextIdx = (MODE_ORDER.indexOf(mode) + 1) % MODE_ORDER.length;
        mode = MODE_ORDER[nextIdx];
        lastAiQuery = '';
        lastAiMode = '';
        if (chrome?.storage?.local) {
            chrome.storage.local.set({ helperMode: mode });
        }
        updateModeUI();
        const val = input.value.trim();
        if (val) {
            runCurrentModeSearch(val);
        } else {
            output.innerHTML = '';
        }
    });

    // --- LOGIC TÌM KIẾM OFFLINE ---
    function doOfflineSearch(keyword) {
        output.innerHTML = '';
        if (!keyword) return;

        const n = normalize(keyword);
        const c = compact(n);
        const words = tokens(n);
        if (c.length < 2) return;

        let results = [];
        let fuzzy = false;

        // 1. KHỚP CHÍNH XÁC ĐOẠN VĂN
        let hits = [];
        for (const e of INDEX) {
            let found;
            if (words.length === 1 && c.length < 6) {
                found = e.words.has(words[0]);
            } else {
                found = e.n.includes(n) || (c.length >= 6 && e.c.includes(c));
            }
            if (found) hits.push({ item: e.item, score: c.length / Math.max(e.c.length, 1) });
        }

        if (hits.length > 0) {
            hits.sort((a, b) => b.score - a.score);
            if (hits[0].score >= 0.85) {
                results = hits.filter(h => h.score >= hits[0].score - 0.05).slice(0, 2);
            } else {
                results = hits.slice(0, 8);
            }
        } else if (words.length >= 3) {
            // 2. DỰ PHÒNG: gần giống
            let cand = [];
            for (const e of INDEX) {
                let m = 0;
                for (const w of words) if (e.words.has(w)) m++;
                const cov = m / words.length;
                if (cov < 0.85) continue;
                const prec = m / Math.max(e.words.size, 1);
                cand.push({ item: e.item, score: cov * 0.7 + Math.min(prec * 2, 1) * 0.3 });
            }
            if (cand.length) {
                cand.sort((a, b) => b.score - a.score);
                const top = cand[0].score;
                results = cand.filter(x => x.score >= top - 0.1).slice(0, 5);
                fuzzy = true;
            }
        }

        if (results.length === 0) {
            output.innerHTML = '<div style="color:#666; font-style:italic;">// Không tìm thấy trong data.js (bấm công tắc chuyển sang GEMINI hoặc GROQ)...</div>';
            return;
        }

        if (fuzzy) {
            const note = document.createElement('div');
            note.style.cssText = 'color:#d7ba7d; font-size:12px; margin-bottom:10px;';
            note.textContent = '// Không có khớp chính xác - các câu gần giống nhất:';
            output.appendChild(note);
        }

        results.forEach(r => {
            const item = r.item;
            const div = document.createElement('div');
            div.style.cssText = `margin-bottom: 20px; padding-bottom: 15px; border-bottom: 1px dashed #444; font-size: 14px; line-height: 1.5;`;
            div.innerHTML = `
                <div style="color: #9cdcfe; margin-bottom: 8px; white-space: pre-wrap;">Q: ${escapeHtml(item.q)}</div>
                <div style="color: #d4d4d4; background: rgba(0,0,0,0.3); padding: 10px; border-left: 3px solid #007acc; white-space: pre-wrap; font-family: 'Consolas', monospace; cursor:pointer;" title="Click để copy">${highlightCode(item.a)}</div>
            `;
            div.querySelector('div:last-child').onclick = function () {
                navigator.clipboard.writeText(item.a);
                this.style.background = "#2a2d2e";
                setTimeout(() => this.style.background = "rgba(0,0,0,0.3)", 200);
            };
            output.appendChild(div);
        });
    }

    // --- LOGIC TÌM KIẾM ONLINE (GEMINI / GROQ API) ---
    function doAiSearch(rawText, provider, force = false) {
        const text = String(rawText || '').trim();
        if (!text || text.length < 3) return;
        if (!force && text === lastAiQuery && provider === lastAiMode) return;

        const cfg = MODE_CONFIG[provider] || MODE_CONFIG.gemini;
        lastAiQuery = text;
        lastAiMode = provider;
        const reqId = ++activeReqId;

        output.innerHTML = `<div style="color:${cfg.color}; font-size:13px;">⏳ Đang gửi câu hỏi lên ${cfg.label}...</div>`;

        if (!chrome?.runtime?.sendMessage) {
            output.innerHTML = `<div style="color:#f87171;">Lỗi: Không kết nối được background worker của extension. Hãy reload lại extension.</div>`;
            return;
        }

        chrome.runtime.sendMessage({ type: cfg.msgType, text }, (response) => {
            if (reqId !== activeReqId) return;

            if (chrome.runtime.lastError) {
                output.innerHTML = `<div style="color:#f87171;">Lỗi extension: ${escapeHtml(chrome.runtime.lastError.message)}</div>`;
                return;
            }

            if (!response || !response.ok) {
                const errMsg = response?.error || `Không nhận được phản hồi từ ${cfg.label}.`;
                output.innerHTML = `<div style="color:#f87171;">⚠ ${escapeHtml(errMsg)}</div>`;
                return;
            }

            const { q, a, choice, model, keySlot } = response.data;
            const choicePrefix = choice ? `<span style="color:${cfg.accent}; font-weight:bold; margin-right:6px;">[${escapeHtml(choice)}]</span>` : '';
            const slotLabel = keySlot ? ` · Key #${escapeHtml(keySlot)}` : '';

            output.innerHTML = `
                <div style="margin-bottom:10px; font-size:11px; color:#888;">
                    ${cfg.label} · ${escapeHtml(model || provider)}${slotLabel}
                </div>
                <div style="color: #9cdcfe; margin-bottom: 10px; font-size: 14px; line-height: 1.5; white-space: pre-wrap;">Q: ${escapeHtml(q)}</div>
                <div id="eh-online-ans" style="color: #fff; background: ${cfg.ansBg}; padding: 12px; border-left: 3px solid ${cfg.accent}; white-space: pre-wrap; font-family: 'Consolas', monospace; font-size: 14px; line-height: 1.5; cursor:pointer;" title="Click để copy đáp án">${choicePrefix}${highlightCode(a)}</div>
            `;

            const ansBox = output.querySelector('#eh-online-ans');
            if (ansBox) {
                ansBox.onclick = function () {
                    navigator.clipboard.writeText(a);
                    this.style.background = cfg.ansHover;
                    setTimeout(() => this.style.background = cfg.ansBg, 200);
                };
            }
        });
    }

    // --- SỰ KIỆN INPUT ---
    input.addEventListener('input', (e) => {
        if (mode === 'local') {
            doOfflineSearch(e.target.value);
        }
    });

    input.addEventListener('keydown', (e) => {
        if (mode !== 'local' && e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            doAiSearch(input.value, mode, true);
        }
    });

    askBtn.addEventListener('click', () => {
        if (mode !== 'local') {
            doAiSearch(input.value, mode, true);
        }
    });

    // --- TỰ ĐỘNG BẮT CHỮ KHI THẢ CHUỘT ---
    document.addEventListener('mouseup', (e) => {
        if (cmd.style.display !== 'none') {
            if (cmd.contains(e.target)) return;
            setTimeout(() => {
                const text = window.getSelection().toString().trim();
                if (text && text.length > 1) {
                    input.value = text;
                    runCurrentModeSearch(text);
                }
            }, 50);
        }
    });

    // --- PHÍM TẮT (Alt + X) & (Escape) ---
    document.addEventListener('keydown', (e) => {
        if (e.altKey && e.code === 'KeyX') {
            e.preventDefault();
            if (cmd.style.display === 'none') {
                cmd.style.display = 'block';
                input.focus();
                const text = window.getSelection().toString().trim();
                if (text) {
                    input.value = text;
                    runCurrentModeSearch(text);
                }
            } else {
                cmd.style.display = 'none';
            }
        }
        if (e.code === 'Escape' && cmd.style.display === 'block') {
            cmd.style.display = 'none';
        }
    });

    // --- KÉO THẢ BẢNG ---
    let isDragging = false, offsetX, offsetY;
    header.addEventListener('mousedown', (e) => {
        if (e.target.closest('button') || e.target === range) return;
        isDragging = true;
        offsetX = e.clientX - cmd.offsetLeft;
        offsetY = e.clientY - cmd.offsetTop;
        header.style.cursor = 'grabbing';
    });

    document.addEventListener('mousemove', (e) => {
        if (isDragging) {
            let newTop = e.clientY - offsetY;
            if (newTop < 0) newTop = 0;
            cmd.style.left = (e.clientX - offsetX) + 'px';
            cmd.style.top = newTop + 'px';
        }
    });
    document.addEventListener('mouseup', () => { isDragging = false; header.style.cursor = 'move'; });

} catch (e) { console.error(e); }
