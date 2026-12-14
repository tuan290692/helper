// =================================================================
// BACKGROUND SERVICE WORKER - GEMINI & GROQ + MULTI-KEY (AES-256-GCM)
// =================================================================

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
const KEY_PEPPER = 'ExamHelperStealth::AES256GCM::Portable::v1';
const KEY_TIMEOUT_MS = 6000; // Nếu 1 key phản hồi chậm quá 6 giây (delay) -> tự chuyển sang key kế tiếp

// Danh sách API Key đã mã hóa AES-256-GCM (chạy `node encrypt-key.js "KEY1" "KEY2" ...` để thêm vào đây)
// Chuyển thư mục sang máy khác là dùng được luôn, tự động chuyển key dự phòng khi hết quota/lỗi!
const EMBEDDED_API_KEYS_ENC = [
  {
    "v": 1,
    "salt": "SUrbKbwhTTGCwwmFCkl9kg==",
    "iv": "rLIg3Vsbi17q/Gh2",
    "ct": "8FtwbnAUlQWpCY+jQuTsY+5Sack1nZMHFi9nmpqUr4xt0QlGAYts1Msv8M854RC+NwCC+fVJqyXxF/Hu3+COSgIbC30k"
  },
  {
    "v": 1,
    "salt": "3uGMX1dKIW5ntQvowMdAkA==",
    "iv": "TDJnVMclHtYlaThJ",
    "ct": "U2yOwJrXspQgFJzg7rNm0XmDPCJOv2HC+fKGtoQh5KAsQ5zMPO2tkYYPiY/bG5r0nHrWK36rXKIynLzOf5Kig/oKiOh6"
  },
  {
    "v": 1,
    "salt": "npxrFHdasruPKXdQsHAVqA==",
    "iv": "czedcxp1veL6g+nX",
    "ct": "ipsNWaPK5GOW0vZapANUJR/lfEgZdGO3R8+u77p77jfCi3J04sWsGDRrWyBaRPIymbePFdKkcsb8uEoRq9MCalYHI8uE"
  },
  {
    "v": 1,
    "salt": "0OMqJ8/rTZ19BtoEVXn9tw==",
    "iv": "wCEWNgWrAgDIzgI2",
    "ct": "3+7xt/1sIZhq4QvHTvPIXGILdjKUCdTj8dzdBfYDKpxUKXTD6SyxSLB/Y+Tag6kRwkBchQ9V9mjp5WhsMG1eHHgdZNwo"
  },
  {
    "v": 1,
    "salt": "cxTmTesFvXa7psEq9OoehQ==",
    "iv": "SOG7/xYmXa13b9W1",
    "ct": "TzcbdhSiCCfkbNeEl/4xZkm5vSEOci5ITKnr7h9Qt9odlS3Fqwh4F9puiIjIfPYJ8GrMudTarCeK16ymEX7ljTzdTXXR"
  }
];

const EMBEDDED_GROQ_KEYS_ENC = [
  {
    "v": 1,
    "salt": "Igrp/RVpbcQJoCuWMysdVA==",
    "iv": "+fal69IX1qH8mx2A",
    "ct": "pdGlNIJ2PZzd7Gj26OUpnXQ2+ErlsYMeEuOArbLZNP0ZyERrHck7Py9psLD7FCFyVQm7xIYcDEQVe0uStieo11NvhYI3I/ZY"
  },
  {
    "v": 1,
    "salt": "YEwDCSUMEvpKHl8vBXzG5Q==",
    "iv": "rJudggPCyFOCWbQY",
    "ct": "9ELUBy0xCEqlyS3mny7fKHJd1S3FvwdWXGiJ7VJv3N/iuumYVwuDAQ9SnKgNLzAOELM7V6Y4owJuX04VKH5LOrFhQl9Gqs2u"
  },
  {
    "v": 1,
    "salt": "t5sPhmcvD/LZ3hSg7kNjpQ==",
    "iv": "Zw6rW8rJCIKTHGrw",
    "ct": "cAhJ4O1nSdwOJtFPbikwkvgLF2G8UqaCBxl9rrh86EVvF5ueNnAAZ2yyenU33O3Y4LoswY/NMHeT/GvMt0AjV5MMLqq7Jq+M"
  },
  {
    "v": 1,
    "salt": "ovd71bkUdq63vFwn1n1fKw==",
    "iv": "eP7Hg7F/jpXc2gue",
    "ct": "ftx8XVOL2xIiUF4jeDJNEVl+AKsVEHFqaTNm4Db+VB3YxfXLKTLb/ZZDYTDKfPxIaTG8azF+pAFt5T7ebSLxVV/dBb9IfJMZ"
  },
  {
    "v": 1,
    "salt": "JvknsW2pGJ7yq+CN96WEGg==",
    "iv": "4xWM9GPuf1Ynoa2f",
    "ct": "KqZeSdYq6ZW5Wx5eL0DoIdIJoOz7ZQhbGlg7mB7SZMf27zvV5elWHpdKM7Ehzvx80Qx94BGlnGsUWSZP1ymRbK5NUrZ1idQ7"
  }
];

const SYSTEM_PROMPT = `Bạn là trợ lý giải câu hỏi trắc nghiệm chính xác, ngắn gọn.
Người dùng sẽ gửi đoạn văn bản quét từ màn hình gồm 1 câu hỏi và các phương án trả lời (thường là 4 đáp án A, B, C, D).

Hãy phân tích và trả về DUY NHẤT một JSON object hợp lệ với đúng 3 trường sau (KHÔNG giải thích):
{
  "q": "Chỉ nội dung câu hỏi (loại bỏ số thứ tự câu như 'Câu 1:' và loại bỏ 4 phương án trả lời)",
  "a": "Nội dung chính xác của đáp án đúng nhất (loại bỏ ký tự đầu dòng như 'A.', 'B.', 'C.', 'D.' nếu có)",
  "choice": "Ký tự đáp án nếu có trong đề (ví dụ 'A', 'B', 'C', 'D'), nếu không rõ thì để chuỗi rỗng ''"
}

Lưu ý:
- Trường "a" phải giữ nguyên văn nội dung đáp án đúng từ đề bài để lưu vào ngân hàng câu hỏi.
- Không thêm giải thích, không thêm markdown code fence hay văn bản ngoài JSON.`;

let activeKeyIndex = 0;
let activeGroqKeyIndex = 0;

// --- MÃ HÓA / GIẢI MÃ AES-256-GCM (PORTABLE GIỮA CÁC MÁY) ---
function bytesToBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
}

function base64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

async function deriveAesKey(saltBytes) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey(
        'raw',
        enc.encode(KEY_PEPPER),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
    );
    return crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt: saltBytes,
            iterations: 100000,
            hash: 'SHA-256'
        },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

async function encryptApiKey(plainKey) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aesKey = await deriveAesKey(salt);
    const cipherBuf = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        aesKey,
        new TextEncoder().encode(plainKey)
    );
    return {
        v: 1,
        salt: bytesToBase64(salt),
        iv: bytesToBase64(iv),
        ct: bytesToBase64(new Uint8Array(cipherBuf))
    };
}

async function decryptApiKey(encObj) {
    if (!encObj || !encObj.salt || !encObj.iv || !encObj.ct) return '';
    const salt = base64ToBytes(encObj.salt);
    const iv = base64ToBytes(encObj.iv);
    const ct = base64ToBytes(encObj.ct);
    const aesKey = await deriveAesKey(salt);
    const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        aesKey,
        ct
    );
    return new TextDecoder().decode(plainBuf);
}

function maskKey(key) {
    if (!key) return '';
    if (key.length <= 8) return '••••••••';
    return key.slice(0, 4) + '••••' + key.slice(-4);
}

// Giải mã toàn bộ danh sách key: [storage keys] + [embedded keys], loại trùng
async function resolveAllApiKeys() {
    const stored = await chrome.storage.local.get(['geminiApiKeysEnc', 'geminiApiKeyEnc', 'geminiApiKey']);
    const seen = new Set();
    const result = [];
    let storageCount = 0;
    let embeddedCount = 0;

    // 1. Key trong storage (hỗ trợ cả dạng mảng mới và key đơn bản cũ)
    const storageEncList = [];
    if (Array.isArray(stored.geminiApiKeysEnc)) {
        storageEncList.push(...stored.geminiApiKeysEnc);
    }
    if (stored.geminiApiKeyEnc) {
        storageEncList.push(stored.geminiApiKeyEnc);
    }

    for (const encObj of storageEncList) {
        try {
            const plain = (await decryptApiKey(encObj)).trim();
            if (plain && !seen.has(plain)) {
                seen.add(plain);
                result.push({ key: plain, source: 'storage' });
                storageCount++;
            }
        } catch {
            // Bỏ qua key hỏng/khác pepper
        }
    }

    // Tự động chuyển key chữ thường cũ (nếu còn) sang mã hóa
    if (stored.geminiApiKey && String(stored.geminiApiKey).trim()) {
        const plain = String(stored.geminiApiKey).trim();
        if (!seen.has(plain)) {
            const enc = await encryptApiKey(plain);
            const updated = [...storageEncList, enc];
            await chrome.storage.local.set({ geminiApiKeysEnc: updated });
            seen.add(plain);
            result.push({ key: plain, source: 'storage' });
            storageCount++;
        }
        await chrome.storage.local.remove(['geminiApiKey', 'geminiApiKeyEnc', 'geminiApiKeyMask']);
    }

    // 2. Key mã hóa sẵn trong code (EMBEDDED_API_KEYS_ENC)
    if (Array.isArray(EMBEDDED_API_KEYS_ENC)) {
        for (const encObj of EMBEDDED_API_KEYS_ENC) {
            try {
                const plain = (await decryptApiKey(encObj)).trim();
                if (plain && !seen.has(plain)) {
                    seen.add(plain);
                    result.push({ key: plain, source: 'embedded' });
                    embeddedCount++;
                }
            } catch {
                // Bỏ qua key lỗi
            }
        }
    }

    return { keys: result, storageCount, embeddedCount };
}

async function getKeyStatusSummary() {
    const { keys, storageCount, embeddedCount } = await resolveAllApiKeys();
    return {
        hasKey: keys.length > 0,
        totalCount: keys.length,
        storageCount,
        embeddedCount,
        maskedList: keys.map(k => maskKey(k.key))
    };
}

// --- LẮNG NGHE MESSAGE TỪ CONTENT SCRIPT ---
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'SAVE_API_KEYS') {
        (async () => {
            const rawInput = String(message.apiKeysText || '');
            const clearStorage = Boolean(message.clearStorage);

            if (clearStorage) {
                await chrome.storage.local.remove(['geminiApiKeysEnc', 'geminiApiKeyEnc', 'geminiApiKeyMask', 'geminiApiKey']);
                activeKeyIndex = 0;
                return await getKeyStatusSummary();
            }

            const newKeys = rawInput
                .split(/[\r\n,;\s]+/)
                .map(s => s.trim())
                .filter(Boolean);

            if (newKeys.length === 0) {
                return await getKeyStatusSummary();
            }

            const stored = await chrome.storage.local.get(['geminiApiKeysEnc']);
            const existingEnc = Array.isArray(stored.geminiApiKeysEnc) ? stored.geminiApiKeysEnc.slice() : [];
            const existingPlain = new Set();

            for (const encObj of existingEnc) {
                try {
                    const p = (await decryptApiKey(encObj)).trim();
                    if (p) existingPlain.add(p);
                } catch {}
            }

            for (const k of newKeys) {
                if (!existingPlain.has(k)) {
                    existingEnc.push(await encryptApiKey(k));
                    existingPlain.add(k);
                }
            }

            await chrome.storage.local.set({ geminiApiKeysEnc: existingEnc });
            await chrome.storage.local.remove(['geminiApiKeyEnc', 'geminiApiKeyMask', 'geminiApiKey']);
            return await getKeyStatusSummary();
        })()
            .then(data => sendResponse({ ok: true, data }))
            .catch(err => sendResponse({ ok: false, error: err.message || String(err) }));
        return true;
    }

    if (message?.type === 'GET_KEY_STATUS') {
        getKeyStatusSummary()
            .then(data => sendResponse({ ok: true, data }))
            .catch(() => sendResponse({
                ok: true,
                data: { hasKey: false, totalCount: 0, storageCount: 0, embeddedCount: 0, maskedList: [] }
            }));
        return true;
    }

    if (message?.type === 'ASK_GEMINI') {
        handleAskGemini(message.text)
            .then(result => sendResponse({ ok: true, data: result }))
            .catch(err => sendResponse({ ok: false, error: err.message || String(err) }));
        return true;
    }

    if (message?.type === 'ASK_GROQ') {
        handleAskGroq(message.text)
            .then(result => sendResponse({ ok: true, data: result }))
            .catch(err => sendResponse({ ok: false, error: err.message || String(err) }));
        return true;
    }

    return false;
});

async function resolveEmbeddedKeys(encList) {
    const seen = new Set();
    const keys = [];
    if (!Array.isArray(encList)) return keys;
    for (const encObj of encList) {
        try {
            const plain = (await decryptApiKey(encObj)).trim();
            if (plain && !seen.has(plain)) {
                seen.add(plain);
                keys.push({ key: plain, source: 'embedded' });
            }
        } catch {
            // Bỏ qua key lỗi
        }
    }
    return keys;
}

function shouldFailover(err) {
    if (!err) return false;
    if (err.isTimeout || err.isNetwork) return true;
    const status = err.status;
    if (status === 429 || status === 401 || status === 403 || status === 500 || status === 503) return true;
    const lower = String(err.message || '').toLowerCase();
    return (
        lower.includes('quota') ||
        lower.includes('rate limit') ||
        lower.includes('resource_exhausted') ||
        lower.includes('api key not valid') ||
        lower.includes('api_key_invalid') ||
        lower.includes('invalid api key') ||
        lower.includes('expired') ||
        lower.includes('permission') ||
        lower.includes('overloaded')
    );
}

async function fetchJsonWithTimeout(url, payload, extraHeaders = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), KEY_TIMEOUT_MS);

    let res;
    try {
        res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...extraHeaders },
            body: JSON.stringify(payload),
            signal: controller.signal
        });
    } catch (e) {
        clearTimeout(timer);
        if (e.name === 'AbortError') {
            const err = new Error(`Phản hồi chậm quá ${KEY_TIMEOUT_MS / 1000}s (delay)`);
            err.isTimeout = true;
            throw err;
        }
        const err = new Error(e.message || 'Lỗi mạng');
        err.isNetwork = true;
        throw err;
    } finally {
        clearTimeout(timer);
    }

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
        const msg = json?.error?.message || `HTTP ${res.status}`;
        const err = new Error(msg);
        err.status = res.status;
        throw err;
    }
    return json;
}

function parseAiResponse(text, rawText, model) {
    const cleaned = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    try {
        const parsed = JSON.parse(cleaned);
        return {
            q: String(parsed.q || rawText).trim(),
            a: String(parsed.a || '').trim(),
            choice: String(parsed.choice || '').trim(),
            model
        };
    } catch {
        return {
            q: rawText.trim(),
            a: cleaned,
            choice: '',
            model
        };
    }
}

async function callGeminiWithKey(apiKey, model, rawText) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = {
        systemInstruction: {
            parts: [{ text: SYSTEM_PROMPT }]
        },
        contents: [
            {
                role: 'user',
                parts: [{ text: rawText }]
            }
        ],
        generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json'
        }
    };

    const json = await fetchJsonWithTimeout(url, payload);
    const text = json?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
    if (!text) {
        const err = new Error('Gemini không trả về nội dung.');
        err.status = 500;
        throw err;
    }
    return parseAiResponse(text, rawText, model);
}

async function callGroqWithKey(apiKey, model, rawText) {
    const url = 'https://api.groq.com/openai/v1/chat/completions';
    const payload = {
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: rawText }
        ]
    };

    const json = await fetchJsonWithTimeout(url, payload, {
        Authorization: `Bearer ${apiKey}`
    });
    const text = json?.choices?.[0]?.message?.content?.trim();
    if (!text) {
        const err = new Error('Groq không trả về nội dung.');
        err.status = 500;
        throw err;
    }
    return parseAiResponse(text, rawText, model);
}

async function runWithKeyFailover(providerLabel, keys, getStartIndex, setActiveIndex, callFn) {
    const total = keys.length;
    const startIdx = getStartIndex() % total;
    let lastError = null;
    let triedAll = false;

    for (let attempt = 0; attempt < total; attempt++) {
        const idx = (startIdx + attempt) % total;
        const { key } = keys[idx];
        try {
            const result = await callFn(key);
            setActiveIndex(idx);
            return {
                ...result,
                keySlot: `${idx + 1}/${total}`
            };
        } catch (err) {
            lastError = err;
            if (attempt < total - 1 && shouldFailover(err)) {
                console.warn(`ExamHelper (${providerLabel}): Key #${idx + 1}/${total} lỗi/delay (${err.status || ''} ${err.message}), chuyển sang Key #${((idx + 1) % total) + 1}/${total}...`);
                continue;
            }
            if (attempt === total - 1 && shouldFailover(err)) {
                triedAll = true;
            }
            break;
        }
    }

    if (triedAll && total > 1) {
        throw new Error(`Tất cả ${total} ${providerLabel} API key đều lỗi/delay. Lỗi cuối: ${lastError?.message || 'Unknown'}`);
    }
    throw new Error(`${providerLabel} API lỗi: ${lastError?.message || 'Unknown'}`);
}

async function handleAskGemini(rawText) {
    const { keys } = await resolveAllApiKeys();
    if (keys.length === 0) {
        throw new Error('Chưa cấu hình Gemini API Key. Hãy chạy encrypt-key.js.');
    }
    return runWithKeyFailover(
        'Gemini',
        keys,
        () => activeKeyIndex,
        (idx) => { activeKeyIndex = idx; },
        (key) => callGeminiWithKey(key, DEFAULT_MODEL, rawText)
    );
}

async function handleAskGroq(rawText) {
    const keys = await resolveEmbeddedKeys(EMBEDDED_GROQ_KEYS_ENC);
    if (keys.length === 0) {
        throw new Error('Chưa cấu hình Groq API Key. Hãy chạy: node encrypt-key.js --groq "gsk_..."');
    }
    return runWithKeyFailover(
        'Groq',
        keys,
        () => activeGroqKeyIndex,
        (idx) => { activeGroqKeyIndex = idx; },
        (key) => callGroqWithKey(key, DEFAULT_GROQ_MODEL, rawText)
    );
}
