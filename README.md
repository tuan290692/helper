# Exam Helper Stealth

Extension Chrome hỗ trợ tra cứu nhanh câu hỏi trắc nghiệm theo 2 chế độ: **Offline** (từ kho dữ liệu có sẵn) và **Online** (gọi Gemini API khi gặp câu mới), kèm cơ chế mã hóa và xoay vòng nhiều API Key dự phòng.

---

## Cấu trúc thư mục

- `manifest.json` — Cấu hình Chrome Extension (Manifest V3)
- `data.js` — Kho câu hỏi Offline (`QUESTION_BANK`)
- `content.js` — Giao diện tìm kiếm nổi trên trang web và xử lý chế độ Offline / Online
- `background.js` — Service Worker gọi Gemini API (`gemini-3.5-flash-lite`), giải mã và xoay vòng API key
- `encrypt-key.js` — Công cụ dòng lệnh (Node.js) để mã hóa AES-256-GCM và nhúng nhiều API key vào `background.js`

---

## 1. Cài đặt vào Chrome

1. Tải (hoặc `git clone`) thư mục dự án về máy.
2. Mở Chrome, truy cập `chrome://extensions`.
3. Bật **Developer mode** (Chế độ dành cho nhà phát triển) ở góc trên bên phải.
4. Bấm **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục chứa `manifest.json`.

---

## 2. Nhúng API Key (để dùng chế độ Online trên mọi máy)

> Yêu cầu máy cấu hình ban đầu có cài **Node.js**. Sau khi nhúng xong, copy thư mục (hoặc đẩy lên Private GitHub) sang máy khác là dùng được luôn mà không cần Node.js hay nhập lại key.

Mở PowerShell / CMD tại thư mục dự án và chạy:

```powershell
# Thêm 1 hoặc nhiều Gemini API Key (tự mã hóa AES-256-GCM và chống trùng)
node encrypt-key.js "AIza_KEY_1" "AIza_KEY_2" "AIza_KEY_3"

# Xem danh sách key đang nhúng (đã che ký tự giữa)
node encrypt-key.js --list

# Thay thế toàn bộ danh sách key cũ bằng danh sách mới
node encrypt-key.js --replace "AIza_KEY_MOI_1" "AIza_KEY_MOI_2"

# Xóa toàn bộ key nhúng trong background.js
node encrypt-key.js --clear
```

Sau khi chạy lệnh thay đổi key, vào `chrome://extensions` và bấm **Reload (↻)** extension.

### Cơ chế xoay vòng API Key khi gặp lỗi / delay
- Extension dùng cố định key đang hoạt động (ví dụ: câu 1 → Key #1, câu 2 → Key #1...).
- Nếu key hiện tại phản hồi chậm quá **6 giây** (delay), hết quota (`429`), lỗi mạng hoặc lỗi key (`401`/`403`/`500`/`503`), hệ thống tự động chuyển sang key kế tiếp và giữ key mới cho các câu sau.

---

## 3. Cách sử dụng

- **Bật / Ẩn bảng tra cứu:** Nhấn `Alt + X` (nhấn `Esc` hoặc `Alt + X` lần nữa để ẩn; phiên làm việc và kết quả vẫn được giữ nguyên).
- **Di chuyển bảng:** Kéo thả ở thanh tiêu đề.
- **Chỉnh độ trong suốt:** Kéo thanh trượt `👻` ở góc trên bên phải.
- **Chuyển chế độ:** Bấm nút công tắc **`OFFLINE`** / **`ONLINE (AI)`** trên thanh tiêu đề:
  - **OFFLINE:** Bôi đen câu hỏi trên trang (hoặc gõ từ khóa vào ô tìm kiếm) → khớp ngay trong `data.js`. Click vào ô đáp án để copy.
  - **ONLINE (AI):** Bôi đen toàn bộ câu hỏi và 4 đáp án (hoặc dán vào ô nhập rồi nhấn `Enter` / bấm **`Hỏi AI`**) → Gemini trả về đáp án đúng. Click vào ô đáp án để copy.

---

## 4. Lưu ý bảo mật khi đưa lên GitHub

- Nếu bạn đã nhúng API key vào `background.js`, hãy **đặt repository GitHub ở chế độ `Private`** (riêng tư), không để Public.
