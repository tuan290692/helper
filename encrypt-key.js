// =================================================================
// CÔNG CỤ MÃ HÓA NHIỀU API KEY (GEMINI & GROQ - AES-256-GCM)
//
// Cách dùng:
//   Gemini (mặc định):
//     node encrypt-key.js "AIza_1" "AIza_2"
//     node encrypt-key.js --replace "AIza_1" "AIza_2"
//     node encrypt-key.js --clear
//
//   Groq (thêm cờ --groq):
//     node encrypt-key.js --groq "gsk_1" "gsk_2" "gsk_3"
//     node encrypt-key.js --groq --replace "gsk_1" "gsk_2"
//     node encrypt-key.js --groq --clear
//
//   Xem danh sách cả Gemini và Groq (đã che):
//     node encrypt-key.js --list
// =================================================================

const fs = require('fs');
const path = require('path');
const { webcrypto } = require('crypto');
const crypto = webcrypto;

const KEY_PEPPER = 'ExamHelperStealth::AES256GCM::Portable::v1';
const BG_PATH = path.join(__dirname, 'background.js');

const PROVIDERS = {
    gemini: {
        label: 'Gemini',
        varName: 'EMBEDDED_API_KEYS_ENC',
        regex: /const EMBEDDED_API_KEYS_ENC = \[[\s\S]*?\];/
    },
    groq: {
        label: 'Groq',
        varName: 'EMBEDDED_GROQ_KEYS_ENC',
        regex: /const EMBEDDED_GROQ_KEYS_ENC = \[[\s\S]*?\];/
    },
    openrouter: {
        label: 'OpenRouter',
        varName: 'EMBEDDED_OPENROUTER_KEYS_ENC',
        regex: /const EMBEDDED_OPENROUTER_KEYS_ENC = \[[\s\S]*?\];/
    }
};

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
        { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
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
        salt: Buffer.from(salt).toString('base64'),
        iv: Buffer.from(iv).toString('base64'),
        ct: Buffer.from(cipherBuf).toString('base64')
    };
}

async function decryptApiKey(encObj) {
    const salt = Buffer.from(encObj.salt, 'base64');
    const iv = Buffer.from(encObj.iv, 'base64');
    const ct = Buffer.from(encObj.ct, 'base64');
    const aesKey = await deriveAesKey(salt);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ct);
    return new TextDecoder().decode(plainBuf);
}

function maskKey(key) {
    if (!key) return '';
    if (key.length <= 8) return '••••••••';
    return key.slice(0, 4) + '••••' + key.slice(-4);
}

function readEmbeddedList(bgContent, provider) {
    const { varName, regex } = PROVIDERS[provider];
    const match = bgContent.match(regex);
    if (!match) {
        throw new Error(`Không tìm thấy \`const ${varName} = [...];\` trong background.js`);
    }
    const jsonStr = match[0].replace(new RegExp(`^const ${varName} =\\s*`), '').replace(/;$/, '');
    return JSON.parse(jsonStr);
}

function writeEmbeddedList(bgContent, provider, list) {
    const { varName, regex } = PROVIDERS[provider];
    const formatted = JSON.stringify(list, null, 2);
    const replacement = `const ${varName} = ${formatted};`;
    const updated = bgContent.replace(regex, replacement);
    fs.writeFileSync(BG_PATH, updated, 'utf8');
    return updated;
}

async function listKeys(bgContent, provider) {
    const list = readEmbeddedList(bgContent, provider);
    console.log(`[${PROVIDERS[provider].label}] Đang có ${list.length} API key mã hóa trong background.js:`);
    for (let i = 0; i < list.length; i++) {
        const plain = await decryptApiKey(list[i]);
        console.log(`  #${i + 1}: ${maskKey(plain)}`);
    }
}

async function main() {
    const rawArgs = process.argv.slice(2).map(a => a.trim()).filter(Boolean);
    if (rawArgs.length === 0) {
        console.log('Cách dùng:');
        console.log('  node encrypt-key.js "AIza_1" "AIza_2"                  (thêm key Gemini)');
        console.log('  node encrypt-key.js --groq "gsk_1" "gsk_2"             (thêm key Groq)');
        console.log('  node encrypt-key.js --openrouter "sk-or-1" "sk-or-2"   (thêm key OpenRouter)');
        console.log('  node encrypt-key.js --openrouter --replace "sk-or-1"   (thay toàn bộ key OpenRouter)');
        console.log('  node encrypt-key.js --list                             (xem danh sách key)');
        console.log('  node encrypt-key.js --clear / --groq --clear / --openrouter --clear');
        process.exit(1);
    }

    let provider = 'gemini';
    let hasExplicitProvider = false;
    let replace = false;
    let action = 'add';
    const newKeys = [];

    for (const arg of rawArgs) {
        if (arg === '--groq') {
            provider = 'groq';
            hasExplicitProvider = true;
        } else if (arg === '--openrouter') {
            provider = 'openrouter';
            hasExplicitProvider = true;
        } else if (arg === '--gemini') {
            provider = 'gemini';
            hasExplicitProvider = true;
        } else if (arg === '--replace') {
            replace = true;
        } else if (arg === '--clear') {
            action = 'clear';
        } else if (arg === '--list') {
            action = 'list';
        } else {
            newKeys.push(arg);
        }
    }

    const bgContent = fs.readFileSync(BG_PATH, 'utf8');

    if (action === 'list') {
        if (hasExplicitProvider) {
            await listKeys(bgContent, provider);
        } else {
            await listKeys(bgContent, 'gemini');
            await listKeys(bgContent, 'groq');
            await listKeys(bgContent, 'openrouter');
        }
        return;
    }

    if (action === 'clear') {
        writeEmbeddedList(bgContent, provider, []);
        console.log(`✓ Đã xóa toàn bộ key ${PROVIDERS[provider].label} trong background.js.`);
        return;
    }

    if (newKeys.length === 0) {
        console.error('Chưa nhập API key nào.');
        process.exit(1);
    }

    let currentList = replace ? [] : readEmbeddedList(bgContent, provider);
    const existingPlain = new Set();
    for (const item of currentList) {
        try {
            existingPlain.add((await decryptApiKey(item)).trim());
        } catch {}
    }

    let added = 0;
    let skipped = 0;
    for (const k of newKeys) {
        if (existingPlain.has(k)) {
            skipped++;
            continue;
        }
        currentList.push(await encryptApiKey(k));
        existingPlain.add(k);
        added++;
    }

    writeEmbeddedList(bgContent, provider, currentList);
    const { label, varName } = PROVIDERS[provider];
    console.log(`✓ [${label}] ${replace ? 'Đã thay thế' : 'Đã cập nhật'} ${varName} trong background.js!`);
    console.log(`  Thêm mới: ${added} | Trùng bỏ qua: ${skipped} | Tổng key ${label}: ${currentList.length}`);
}

main().catch(err => {
    console.error('Lỗi:', err.message || err);
    process.exit(1);
});
