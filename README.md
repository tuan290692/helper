# Exam Helper Stealth

Extension Chrome hỗ trợ tra cứu nhanh câu hỏi trắc nghiệm theo 3 chế độ: **LOCAL** (từ kho dữ liệu có sẵn), **GEMINI** và **GROQ** (gọi API AI khi gặp câu mới), kèm cơ chế mã hóa AES-256-GCM và xoay vòng nhiều API Key dự phòng.

---

## Cấu trúc thư mục

- `manifest.json` — Cấu hình Chrome Extension (Manifest V3)
- `data.js` — Kho câu hỏi Offline (`QUESTION_BANK`)
- `content.js` — Giao diện tìm kiếm nổi trên trang web và công tắc 3 chế độ `LOCAL` / `GEMINI` / `GROQ`
- `background.js` — Service Worker gọi Gemini (`gemini-3.5-flash-lite`) & Groq (`llama-3.3-70b-versatile`), giải mã và xoay vòng API key
- `encrypt-key.js` — Công cụ dòng lệnh (Node.js) để mã hóa AES-256-GCM và nhúng nhiều API key Gemini / Groq vào `background.js`

---

## 1. Cài đặt vào Chrome

1. Tải (hoặc `git clone`) thư mục dự án về máy.
2. Mở Chrome, truy cập `chrome://extensions`.
3. Bật **Developer mode** (Chế độ dành cho nhà phát triển) ở góc trên bên phải.
4. Bấm **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục chứa `manifest.json`.

---

## 2. Nhúng API Key (Gemini & Groq)

> Yêu cầu máy cấu hình ban đầu có cài **Node.js**. Sau khi nhúng xong, copy thư mục (hoặc đẩy lên GitHub) sang máy khác là dùng được luôn mà không cần Node.js hay nhập lại key.

Mở PowerShell / CMD tại thư mục dự án và chạy:

```powershell
# Thêm 1 hoặc nhiều Gemini API Key (tự mã hóa AES-256-GCM và chống trùng)
node encrypt-key.js "AIza_KEY_1" "AIza_KEY_2"

# Thêm 1 hoặc nhiều Groq API Key (lấy tại https://console.groq.com/keys)
node encrypt-key.js --groq "gsk_KEY_1" "gsk_KEY_2" "gsk_KEY_3"

# Xem danh sách key đang nhúng của cả Gemini và Groq (đã che ký tự giữa)
node encrypt-key.js --list

# Thay thế toàn bộ danh sách key cũ
node encrypt-key.js --replace "AIza_MOI_1"
node encrypt-key.js --groq --replace "gsk_MOI_1" "gsk_MOI_2"

# Xóa toàn bộ key nhúng
node encrypt-key.js --clear
node encrypt-key.js --groq --clear
```

Sau khi chạy lệnh thay đổi key, vào `chrome://extensions` và bấm **Reload (↻)** extension.

### Cơ chế xoay vòng API Key khi gặp lỗi / delay
- Mỗi AI (Gemini / Groq) dùng cố định key đang hoạt động (ví dụ: câu 1 → Key #1, câu 2 → Key #1...).
- Nếu key hiện tại phản hồi chậm quá **6 giây** (delay), hết quota (`429`), lỗi mạng hoặc lỗi key (`401`/`403`/`500`/`503`), hệ thống tự động chuyển sang key kế tiếp của AI đó và giữ key mới cho các câu sau.

---

## 3. Cách sử dụng

- **Bật / Ẩn bảng tra cứu:** Nhấn `Alt + X` (nhấn `Esc` hoặc `Alt + X` lần nữa để ẩn; phiên làm việc và kết quả vẫn được giữ nguyên).
- **Di chuyển bảng:** Kéo thả ở thanh tiêu đề.
- **Chỉnh độ trong suốt:** Kéo thanh trượt `👻` ở góc trên bên phải.
- **Chuyển 3 chế độ:** Bấm nút công tắc trên thanh tiêu đề để xoay vòng **`LOCAL`** → **`GEMINI`** → **`GROQ`**:
  - **LOCAL:** Bôi đen câu hỏi trên trang (hoặc gõ từ khóa vào ô tìm kiếm) → khớp ngay trong `data.js`. Click vào ô đáp án để copy.
  - **GEMINI / GROQ:** Bôi đen toàn bộ câu hỏi và 4 đáp án (hoặc dán vào ô nhập rồi nhấn `Enter` / bấm **`Hỏi AI`**) → AI trả về đáp án đúng. Click vào ô đáp án để copy.
