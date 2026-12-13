// =================================================================
// CÔNG CỤ MÃ HÓA NHIỀU GEMINI API KEY (AES-256-GCM) VÀ NHÚNG VÀO background.js
//
// Cách dùng:
//   Thêm 1 hoặc nhiều key (tự loại trùng):
//     node encrypt-key.js "KEY_1" "KEY_2" "KEY_3"
//   Thay thế toàn bộ danh sách key cũ:
//     node encrypt-key.js --replace "KEY_1" "KEY_2"
//   Xem số lượng key đang nhúng (đã che):
//     node encrypt-key.js --list
//   Xóa hết key nhúng trong background.js:
//     node encrypt-key.js --clear
// =================================================================

const fs = require('fs');
const path = require('path');
const { webcrypto } = require('crypto');
const crypto = webcrypto;

const KEY_PEPPER = 'ExamHelperStealth::AES256GCM::Portable::v1';
const BG_PATH = path.join(__dirname, 'background.js');
const ARRAY_REGEX = /const EMBEDDED_API_KEYS_ENC = \[[\s\S]*?\];/;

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

function readEmbeddedList(bgContent) {
    const match = bgContent.match(ARRAY_REGEX);
    if (!match) {
        throw new Error('Không tìm thấy `const EMBEDDED_API_KEYS_ENC = [...];` trong background.js');
    }
    const jsonStr = match[0].replace(/^const EMBEDDED_API_KEYS_ENC =\s*/, '').replace(/;$/, '');
    return JSON.parse(jsonStr);
}

function writeEmbeddedList(bgContent, list) {
    const formatted = JSON.stringify(list, null, 2);
    const replacement = `const EMBEDDED_API_KEYS_ENC = ${formatted};`;
    fs.writeFileSync(BG_PATH, bgContent.replace(ARRAY_REGEX, replacement), 'utf8');
}

async function main() {
    const args = process.argv.slice(2).map(a => a.trim()).filter(Boolean);
    if (args.length === 0) {
        console.log('Cách dùng:');
        console.log('  node encrypt-key.js "KEY_1" "KEY_2" ...        (thêm key backup)');
        console.log('  node encrypt-key.js --replace "KEY_1" "KEY_2"  (thay toàn bộ)');
        console.log('  node encrypt-key.js --list                     (xem danh sách đã che)');
        console.log('  node encrypt-key.js --clear                    (xóa hết key nhúng)');
        process.exit(1);
    }

    const bgContent = fs.readFileSync(BG_PATH, 'utf8');
    let currentList = readEmbeddedList(bgContent);

    if (args[0] === '--clear') {
        writeEmbeddedList(bgContent, []);
        console.log('✓ Đã xóa toàn bộ key nhúng trong background.js.');
        return;
    }

    if (args[0] === '--list') {
        console.log(`Đang có ${currentList.length} API key mã hóa trong background.js:`);
        for (let i = 0; i < currentList.length; i++) {
            const plain = await decryptApiKey(currentList[i]);
            console.log(`  #${i + 1}: ${maskKey(plain)}`);
        }
        return;
    }

    let replace = false;
    let newKeys = args;
    if (args[0] === '--replace') {
        replace = true;
        newKeys = args.slice(1);
        currentList = [];
    }

    if (newKeys.length === 0) {
        console.error('Chưa nhập API key nào.');
        process.exit(1);
    }

    // Giải mã các key hiện có để chống trùng lặp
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

    writeEmbeddedList(bgContent, currentList);
    console.log(`✓ ${replace ? 'Đã thay thế' : 'Đã cập nhật'} EMBEDDED_API_KEYS_ENC trong background.js!`);
    console.log(`  Thêm mới: ${added} | Trùng bỏ qua: ${skipped} | Tổng key dự phòng: ${currentList.length}`);
}

main().catch(err => {
    console.error('Lỗi:', err.message || err);
    process.exit(1);
});
